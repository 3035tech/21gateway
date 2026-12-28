package repositories

import (
	"context"
	"gorm.io/gorm"
	"time"
)

const sendLimitTimeout = 2 * time.Second

// DefaultMaxProviderMessagesPerSecond is the out-of-the-box worker-side cap.
// Override with SEND_MESSAGES_PER_SECOND for high-volume deployments.
const DefaultMaxProviderMessagesPerSecond = 1000

type sendBudgetScope string

const (
	sendBudgetAPI      sendBudgetScope = "api"
	sendBudgetDispatch sendBudgetScope = "dispatch"
	sendBudgetBoth     sendBudgetScope = "both"
)

type DispatchSendLimits struct{ limits *SendLimits }

func NewDispatchSendLimits(db *gorm.DB, maxPerSecond int) *DispatchSendLimits {
	return &DispatchSendLimits{limits: NewSendLimits(db, maxPerSecond)}
}
func (r *DispatchSendLimits) Allow(ctx context.Context, credentialID uint64, messages int) (bool, error) {
	return r.limits.allow(ctx, credentialID, messages, true)
}

// Shared rolling one-second window. Counts messages, not only HTTP requests.
// Used only in sync (non-SQS) mode for the API path; the worker always uses it.
type SendLimits struct {
	db           *gorm.DB
	maxPerSecond int
}

func NewSendLimits(db *gorm.DB, maxPerSecond int) *SendLimits {
	return &SendLimits{db: db, maxPerSecond: maxPerSecond}
}
func (r *SendLimits) Allow(ctx context.Context, credentialID uint64, messages int) (bool, error) {
	return r.allow(ctx, credentialID, messages, false)
}
func (r *SendLimits) allow(ctx context.Context, credentialID uint64, messages int, dispatchOnly bool) (bool, error) {
	_, allowed, err := r.reserve(ctx, credentialID, messages, dispatchOnly, false)
	return allowed, err
}
func (r *DispatchSendLimits) ReserveUpTo(ctx context.Context, credentialID uint64, messages int) (int, error) {
	granted, _, err := r.limits.reserve(ctx, credentialID, messages, true, true)
	return granted, err
}
func (r *SendLimits) reserve(ctx context.Context, credentialID uint64, messages int, dispatchOnly, partial bool) (int, bool, error) {
	ctx, cancel := context.WithTimeout(ctx, sendLimitTimeout)
	defer cancel()
	allowed := false
	granted := 0
	if messages < 0 || messages > r.maxPerSecond || (dispatchOnly && messages == 0) {
		return 0, false, nil
	}
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Per-credential lock: different clients never contend with each other.
		// The global message budget below is a soft cap; a small over-shoot between
		// two concurrent credentials is acceptable and far cheaper than a global lock.
		if err := tx.Exec("SELECT pg_advisory_xact_lock(?)", credentialID).Error; err != nil {
			return err
		}
		var now time.Time
		if err := tx.Raw("SELECT clock_timestamp()").Scan(&now).Error; err != nil {
			return err
		}
		if err := tx.Exec("DELETE FROM send_reservations WHERE created_at < ?", now.Add(-time.Minute)).Error; err != nil {
			return err
		}
		var used struct {
			Messages   int
			Requests   int
			Dispatches int
		}
		if err := tx.Raw("SELECT COALESCE(SUM(messages),0) AS messages, COUNT(*) FILTER (WHERE credential_id=? AND scope IN (?,?)) AS requests, COUNT(*) FILTER (WHERE credential_id=? AND scope IN (?,?)) AS dispatches FROM send_reservations WHERE created_at > ?", credentialID, sendBudgetAPI, sendBudgetBoth, credentialID, sendBudgetDispatch, sendBudgetBoth, now.Add(-time.Second)).Scan(&used).Error; err != nil {
			return err
		}
		if (!dispatchOnly && used.Requests > 0) || (messages > 0 && used.Dispatches > 0) {
			return nil
		}
		if used.Messages+messages > r.maxPerSecond {
			if !partial {
				return nil
			}
			messages = r.maxPerSecond - used.Messages
			if messages <= 0 {
				return nil
			}
		}
		scope := sendBudgetBoth
		if dispatchOnly {
			scope = sendBudgetDispatch
		} else if messages == 0 {
			scope = sendBudgetAPI
		}
		if err := tx.Exec("INSERT INTO send_reservations(credential_id,messages,created_at,scope) VALUES (?,?,?,?)", credentialID, messages, now, scope).Error; err != nil {
			return err
		}
		granted = messages
		allowed = true
		return nil
	})
	return granted, allowed, err
}
