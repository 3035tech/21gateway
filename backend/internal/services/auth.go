package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"sync"
	"time"

	"gorm.io/gorm"

	apperrors "github.com/21mobile/sms-gateway/internal/errors"
	"github.com/21mobile/sms-gateway/internal/models"
	"github.com/21mobile/sms-gateway/internal/security"
)

// credentialCacheTTL is how long a successfully verified credential is reused
// without re-running Argon2id. At 10 s, revoked or expired credentials stay
// valid for at most one additional window, while throughput is uncapped.
const credentialCacheTTL = 10 * time.Second

type credentialCacheEntry struct {
	credential models.APICredential
	expiresAt  time.Time
}

type credentialCache struct {
	mu    sync.Mutex
	items map[string]credentialCacheEntry
}

func (c *credentialCache) get(key string) (models.APICredential, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	entry, ok := c.items[key]
	if !ok || time.Now().After(entry.expiresAt) {
		delete(c.items, key)
		return models.APICredential{}, false
	}
	return entry.credential, true
}

func (c *credentialCache) set(key string, credential models.APICredential) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.items == nil {
		c.items = make(map[string]credentialCacheEntry)
	}
	c.items[key] = credentialCacheEntry{credential: credential, expiresAt: time.Now().Add(credentialCacheTTL)}
}

// authCacheKey returns a stable lookup key for a username+password pair.
// SHA-256 is cheap, deterministic, and avoids keeping plaintext in memory.
func authCacheKey(username, password string) string {
	h := sha256.New()
	h.Write([]byte(username))
	h.Write([]byte{0})
	h.Write([]byte(password))
	return hex.EncodeToString(h.Sum(nil))
}

type CredentialReader interface {
	FindByUsername(context.Context, string) (models.APICredential, error)
}
type AuthenticationProtection interface {
	Reserve(context.Context, string, int) (bool, error)
	Blocked(context.Context, string, int) (bool, error)
	Failure(context.Context, string, int) error
}
type credentialContextKey struct{}

type AuthService struct {
	repository CredentialReader
	protection AuthenticationProtection
	ipLimit    int
	dummyHash  string
	checks     chan struct{}
	cache      credentialCache
}

func NewAuthService(repository CredentialReader) (*AuthService, error) {
	dummy, err := security.HashPassword("dummy-credential-not-an-account")
	if err != nil {
		return nil, apperrors.Wrap(apperrors.CodeInternal, err)
	}
	return &AuthService{repository: repository, dummyHash: dummy, checks: make(chan struct{}, security.MaxConcurrentPasswordChecks)}, nil
}

// Runtime uses shared PostgreSQL protection; the base constructor permits isolated tests.
func NewAuthServiceWithProtection(repository CredentialReader, protection AuthenticationProtection, ipLimit int) (*AuthService, error) {
	if protection == nil || ipLimit < 1 || ipLimit > security.MaximumAuthenticationIPLimit {
		return nil, apperrors.Wrap(apperrors.CodeConfigurationInvalid, nil)
	}
	service, err := NewAuthService(repository)
	if err != nil {
		return nil, err
	}
	service.protection = protection
	service.ipLimit = ipLimit
	return service, nil
}
func (s *AuthService) AuthenticateRequest(ctx context.Context, authorization, remote string) (models.APICredential, error) {
	if s.protection != nil {
		allowed, err := s.protection.Reserve(ctx, security.AuthenticationKey("api-ip", security.AuthenticationPeer(remote)), s.ipLimit)
		if err != nil {
			return models.APICredential{}, apperrors.Wrap(apperrors.CodeServiceUnavailable, err)
		}
		if !allowed {
			return models.APICredential{}, apperrors.Wrap(apperrors.CodeRateLimited, nil)
		}
	}
	return s.Authenticate(ctx, authorization)
}
func (s *AuthService) Authenticate(ctx context.Context, authorization string) (models.APICredential, error) {
	var empty models.APICredential
	request := &http.Request{Header: http.Header{"Authorization": []string{authorization}}}
	username, password, ok := request.BasicAuth()
	if !ok || username == "" || len(username) > security.MaximumUsernameLength || len(password) > security.MaximumPasswordLength {
		return empty, apperrors.Wrap(apperrors.CodeUnauthorized, nil)
	}
	accountKey := security.AuthenticationKey("api-account", username)
	if s.protection != nil {
		blocked, err := s.protection.Blocked(ctx, accountKey, security.AuthenticationFailureLimit)
		if err != nil {
			return empty, apperrors.Wrap(apperrors.CodeServiceUnavailable, err)
		}
		if blocked {
			return empty, apperrors.Wrap(apperrors.CodeRateLimited, nil)
		}
	}
	// Short-lived cache: skip Argon2id when the same credential was verified
	// recently. We still check validity and company status from the cached record
	// so that an expiry or block takes effect within the TTL window.
	key := authCacheKey(username, password)
	if cached, ok := s.cache.get(key); ok {
		if cached.ValidAt(time.Now()) && (cached.CompanyID == nil || (cached.CompanyActive != nil && *cached.CompanyActive)) {
			return cached, nil
		}
		// Cached entry no longer valid; fall through to full re-verification.
	}
	// Wait briefly for a slot before giving up. Argon2id takes ~50-100ms;
	// 250ms covers transient bursts without meaningfully helping a slowloris attacker.
	t := time.NewTimer(250 * time.Millisecond)
	defer t.Stop()
	select {
	case s.checks <- struct{}{}:
		t.Stop()
		defer func() { <-s.checks }()
	case <-t.C:
		return empty, apperrors.Wrap(apperrors.CodeServiceUnavailable, nil)
	}
	credential, err := s.repository.FindByUsername(ctx, username)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return empty, apperrors.Wrap(apperrors.CodeServiceUnavailable, err)
	}
	found := err == nil
	hash := s.dummyHash
	if found {
		hash = credential.PasswordHash
	}
	match, err := security.VerifyPassword(password, hash)
	if err != nil {
		return empty, apperrors.Wrap(apperrors.CodeServiceUnavailable, err)
	}
	if !found || !match || !credential.ValidAt(time.Now()) || (credential.CompanyID != nil && (credential.CompanyActive == nil || !*credential.CompanyActive)) {
		if s.protection != nil {
			if err := s.protection.Failure(ctx, accountKey, security.AuthenticationFailureLimit); err != nil {
				return empty, apperrors.Wrap(apperrors.CodeServiceUnavailable, err)
			}
		}
		return empty, apperrors.Wrap(apperrors.CodeUnauthorized, nil)
	}
	// The password hash is not needed downstream and must not enter request logs.
	credential.PasswordHash = ""
	s.cache.set(key, credential)
	return credential, nil
}

func WithCredential(ctx context.Context, credential models.APICredential) context.Context {
	return context.WithValue(ctx, credentialContextKey{}, credential)
}
func CredentialFromContext(ctx context.Context) (models.APICredential, bool) {
	credential, ok := ctx.Value(credentialContextKey{}).(models.APICredential)
	return credential, ok
}

func (s *AuthService) AuthorizeIP(credential models.APICredential, remoteAddr string) error {
	if credential.WhitelistEnabled && !security.IPAllowed(remoteAddr, credential.AllowedIPs) {
		return apperrors.Wrap(apperrors.CodeForbidden, nil)
	}
	return nil
}
