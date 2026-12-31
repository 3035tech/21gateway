import { z } from 'zod'
import { list } from '../../lib/admin'
import type { ListParams, Page } from '../../lib/admin'
import { api } from '../../lib/api'

export const scheduleStates = [
  'queued',
  'claimed',
  'dispatching',
  'done',
  'failed',
  'unknown',
  'cancelled',
] as const

export const scheduleSchema = z.object({
  id: z.number(),
  attemptId: z.number(),
  companyId: z.number().nullable(),
  companyName: z.string(),
  credentialId: z.number(),
  username: z.string(),
  destination: z.string(),
  correlationId: z.string(),
  scheduledAt: z.string(),
  dispatchedAt: z.string().nullable(),
  state: z.enum(scheduleStates),
  submissionState: z.enum(['pending', 'accepted', 'rejected', 'unknown']),
  createdAt: z.string(),
})

export const scheduleGroupSchema = z.object({
  dueDate: z.string(),
  companyId: z.number().nullable(),
  companyName: z.string(),
  total: z.number(),
  queuedCount: z.number(),
  failedCount: z.number(),
  canCancel: z.boolean(),
  firstCreatedAt: z.string(),
})

export type Schedule = z.infer<typeof scheduleSchema>
export type ScheduleGroup = z.infer<typeof scheduleGroupSchema>

export type ScheduleListParams = ListParams & {
  credentialId?: number
  dueFrom?: string
  dueTo?: string
}

export type ScheduleGroupListParams = {
  page?: number
  pageSize?: number
  companyId?: number
}

export const listSchedules = (
  params: ScheduleListParams,
  signal?: AbortSignal,
) => list('schedules', scheduleSchema, params, signal)

export const listScheduleGroups = (
  params: ScheduleGroupListParams,
  signal?: AbortSignal,
): Promise<Page<ScheduleGroup>> =>
  list('schedules/groups', scheduleGroupSchema, params as ListParams, signal)

export const cancelScheduleGroup = (companyId: number, dueDate: string) =>
  api
    .post<{ cancelled: number }>('/admin/schedules/groups/cancel', {
      companyId,
      dueDate,
    })
    .then((r) => r.data)
