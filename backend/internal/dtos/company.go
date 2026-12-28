package dtos

import (
	"github.com/21mobile/sms-gateway/internal/models"
	"time"
)

type CompanyView struct {
	ProviderTokenConfigured     bool                `json:"providerTokenConfigured"`
	ProviderTokenMask           string              `json:"providerTokenMask,omitempty"`
	LegacyProviderTokenFallback bool                `json:"legacyProviderTokenFallback"`
	SMSProvider                 models.Provider     `json:"smsProvider"`
	ProviderRoutes              []ProviderRouteView `json:"providerRoutes"`
	ID                          uint64              `json:"id"`
	PublicRef                   string              `json:"publicRef" format:"uuid"`
	Name                        string              `json:"name"`
	Reference                   string              `json:"reference"`
	Active                      bool                `json:"active"`
	CreatedAt                   time.Time           `json:"createdAt"`
}
type ProviderRouteView struct {
	Channel  models.Channel             `json:"channel"`
	Provider models.Provider            `json:"provider"`
	Status   models.ProviderRouteStatus `json:"status"`
}
type PlannedProviderRoute struct {
	Channel  models.Channel  `json:"channel"`
	Provider models.Provider `json:"provider"`
}
type CompanyBody struct {
	ProviderToken      *string                 `json:"providerToken,omitempty" maxLength:"4096" writeOnly:"true"`
	ClearProviderToken bool                    `json:"clearProviderToken,omitempty"`
	SMSProvider        models.Provider         `json:"smsProvider"`
	PlannedRoutes      *[]PlannedProviderRoute `json:"plannedRoutes,omitempty"`
	Name               string                  `json:"name" minLength:"1" maxLength:"160"`
	Reference          string                  `json:"reference" maxLength:"64"`
	Active             bool                    `json:"active"`
}
type ProviderTokenCheckBody struct {
	Token string `json:"token" maxLength:"4096" writeOnly:"true"`
}
type ProviderTokenCheckInput struct {
	IDInput
	Body ProviderTokenCheckBody
}
type ProviderTokenCheckResult struct {
	Status string `json:"status" enum:"valid,invalid,unconfirmed"`
}
type ProviderTokenCheckOutput struct{ Body ProviderTokenCheckResult }
type CreateCompanyInput struct{ Body CompanyBody }
type UpdateCompanyInput struct {
	IDInput
	Body CompanyBody
}
type CompanyOutput struct{ Body CompanyView }
type CompaniesOutput struct{ Body Page[CompanyView] }

type CompanyHealth struct {
	ActiveCredentials int64      `json:"activeCredentials"`
	DLRConfigured     int64      `json:"dlrConfigured"`
	MOConfigured      int64      `json:"moConfigured"`
	ExpiringSoon      int64      `json:"expiringSoon"`
	UnknownSends      int64      `json:"unknownSends"`
	PendingCallbacks  int64      `json:"pendingCallbacks"`
	FailedCallbacks   int64      `json:"failedCallbacks"`
	LastSendAt        *time.Time `json:"lastSendAt"`
	LastProviderAt    *time.Time `json:"lastProviderAt"`
	LastClientDLRAt   *time.Time `json:"lastClientDlrAt"`
	LastClientMOAt    *time.Time `json:"lastClientMoAt"`
}
type CompanyHealthOutput struct{ Body CompanyHealth }

func CompanyDTO(value models.Company) CompanyView {
	routes := make([]ProviderRouteView, 0, len(value.ProviderRoutes))
	for _, route := range value.ProviderRoutes {
		routes = append(routes, ProviderRouteView{Channel: route.Channel, Provider: route.ProviderCode, Status: route.Status})
	}
	return CompanyView{ProviderTokenConfigured: value.ProviderTokenEncrypted != "", LegacyProviderTokenFallback: value.ProviderTokenLegacyFallback, SMSProvider: value.SMSProvider, ProviderRoutes: routes, ID: value.ID, PublicRef: value.PublicRef, Name: value.Name, Reference: value.Reference, Active: value.Active, CreatedAt: value.CreatedAt}
}
