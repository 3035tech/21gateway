import { z } from 'zod'
import { api, apiGet, apiPost } from '../../lib/api'
import { list } from '../../lib/admin'
import type { ListParams } from '../../lib/admin'
import {
  CHANNEL_RCS,
  CHANNEL_SMS,
  CHANNEL_WHATSAPP,
  PROVIDER_GOOGLE,
  SMS_PROVIDER_ZENVIA,
  availableSMSProviders,
  SMS_PROVIDER_ZOUG,
  ROUTE_ACTIVE,
  ROUTE_PLANNED,
} from './providers'
export const providerRouteSchema = z.object({
  channel: z.enum([CHANNEL_SMS, CHANNEL_RCS, CHANNEL_WHATSAPP]),
  provider: z.string(),
  status: z.enum([ROUTE_ACTIVE, ROUTE_PLANNED]),
})
export const plannedRouteSchema = z.object({
  channel: z.enum([CHANNEL_RCS, CHANNEL_WHATSAPP]),
  provider: z.enum([PROVIDER_GOOGLE, SMS_PROVIDER_ZENVIA]),
})
export type PlannedRoute = z.infer<typeof plannedRouteSchema>
export const companySchema = z.object({
  providerTokenConfigured: z.boolean(),
  providerTokenMask: z.string().optional(),
  legacyProviderTokenFallback: z.boolean(),
  smsProvider: z.string().min(1).default(SMS_PROVIDER_ZOUG),
  providerRoutes: z.array(providerRouteSchema).default([]),
  id: z.number(),
  publicRef: z.uuid(),
  name: z.string(),
  reference: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
})
export type Company = z.infer<typeof companySchema>
export const companyFormSchema = z.object({
  smsProvider: z.enum(availableSMSProviders).optional(),
  plannedRoutes: z.array(plannedRouteSchema).optional(),
  providerToken: z
    .string()
    .max(4096)
    .refine((value) => !/[\r\n]/.test(value), 'validation.invalidToken'),
  clearProviderToken: z.boolean(),
  name: z.string().trim().min(1, 'validation.name').max(160),
  reference: z.string().trim().max(64),
  active: z.boolean(),
})
export type CompanyBody = z.infer<typeof companyFormSchema>
export const listCompanies = (params: ListParams, signal?: AbortSignal) =>
  list('companies', companySchema, params, signal)
export async function getCompany(id: number, signal?: AbortSignal) {
  return apiGet(`/admin/companies/${id}`, companySchema, { signal })
}
export async function getCompanyByPublicRef(
  publicRef: string,
  signal?: AbortSignal,
) {
  return apiGet(`/admin/companies/by-ref/${publicRef}`, companySchema, {
    signal,
  })
}
const companyHealthSchema = z.object({
  activeCredentials: z.number(),
  dlrConfigured: z.number(),
  moConfigured: z.number(),
  expiringSoon: z.number(),
  unknownSends: z.number(),
  pendingCallbacks: z.number(),
  failedCallbacks: z.number(),
  lastSendAt: z.string().nullable(),
  lastProviderAt: z.string().nullable(),
  lastClientDlrAt: z.string().nullable(),
  lastClientMoAt: z.string().nullable(),
})
export type CompanyHealth = z.infer<typeof companyHealthSchema>
export async function getCompanyHealth(
  publicRef: string,
  signal?: AbortSignal,
) {
  return apiGet(
    `/admin/companies/by-ref/${publicRef}/health`,
    companyHealthSchema,
    { signal },
  )
}
export async function saveCompany(id: number | undefined, body: CompanyBody) {
  const payload = {
    name: body.name,
    reference: body.reference,
    active: body.active,
    smsProvider: body.smsProvider ?? SMS_PROVIDER_ZOUG,
    ...(body.plannedRoutes !== undefined
      ? { plannedRoutes: body.plannedRoutes }
      : {}),
    ...(body.providerToken ? { providerToken: body.providerToken } : {}),
    ...(body.clearProviderToken ? { clearProviderToken: true } : {}),
  }
  if (id) await api.put(`/admin/companies/${id}`, payload)
  else await api.post('/admin/companies', payload)
}
const providerTokenCheckSchema = z.object({
  status: z.enum(['valid', 'invalid', 'unconfirmed']),
})
export type ProviderTokenCheck = z.infer<typeof providerTokenCheckSchema>
export async function checkCompanyProviderToken(id: number, token: string) {
  return apiPost(
    `/admin/companies/${id}/provider-token/check`,
    providerTokenCheckSchema,
    { token },
    { timeout: 15_000 },
  )
}
export async function archiveCompany(id: number) {
  await api.delete(`/admin/companies/${id}`)
}

const companyTestSendSchema = z.object({
  providerCode: z.string().optional(),
  destination: z.string(),
  correlationId: z.string(),
  providerMessageId: z.string().nullable(),
  state: z.enum(['accepted', 'rejected', 'unknown']),
  failureCode: z.string(),
  createdAt: z.string(),
})
export async function getCompanyTestSends(
  publicRef: string,
  signal?: AbortSignal,
) {
  return apiGet(
    `/admin/companies/by-ref/${publicRef}/test-sends`,
    z.array(companyTestSendSchema),
    { signal },
  )
}

const zougDiagnosticSchema = z.object({
  runId: z.string(),
  results: z.array(
    z.object({
      caseId: z.string(),
      requestMethod: z.string(),
      requestPath: z.string(),
      requestBody: z.string(),
      contentType: z.string(),
      auth: z.string(),
      httpStatus: z.number(),
      responseBody: z.string(),
      responseHeaders: z.record(z.string(), z.array(z.string())).optional(),
      durationMs: z.number(),
      errorCode: z.string().optional(),
    }),
  ),
})
export async function runZougDiagnostic(
  publicRef: string,
  destination: string,
) {
  return apiPost(
    `/admin/companies/by-ref/${publicRef}/zoug-diagnostic`,
    zougDiagnosticSchema,
    { destination },
    { timeout: 28_000 },
  )
}
