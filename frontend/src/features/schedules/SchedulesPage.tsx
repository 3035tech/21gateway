import { useState } from 'react'
import { isAxiosError } from 'axios'
import { useCompanyView } from '../companies/CompanyViewContext'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '../../components/data-table/DataTable'
import { useListState } from '../../components/data-table/useListState'
import { DateCell } from '../../components/admin/DateCell'
import { TableIconButton } from '../../components/admin/TableIconAction'
import { Eye, RotateCcw, Layers, List, Trash2 } from 'lucide-react'
import { StatusBadge } from '../../components/admin/StatusBadge'
import { errorMessage } from '../../lib/admin'
import { useFeedback } from '../../components/admin/feedbackContext'
import { Confirmation } from '../../components/admin/Confirmation'
import {
  listSchedules,
  listScheduleGroups,
  cancelScheduleGroup,
  scheduleStates,
} from './api'
import type { Schedule, ScheduleGroup, ScheduleListParams } from './api'
import { useTranslation } from 'react-i18next'
import { RecordDetailsDialog } from '../../components/admin/RecordDetailsDialog'
import { AppSelect } from '../../components/admin/AppSelect'
import { PageTabs, PageTabPanel } from '../../components/admin/PageTabs'
import { useLocation } from 'react-router-dom'
import { fromAppDateTimeInput } from '../../lib/timezone'

function scheduleGroupColumns(
  t: (key: string, opts?: Record<string, unknown>) => string,
  onCancel: (row: ScheduleGroup) => void,
): ColumnDef<ScheduleGroup>[] {
  return [
    {
      accessorKey: 'dueDate',
      header: t('schedules.tableDate'),
      meta: { compact: true },
    },
    {
      accessorKey: 'companyName',
      header: t('common.client'),
      cell: ({ row }) => row.original.companyName || t('common.noCompany'),
    },
    {
      accessorKey: 'total',
      header: t('schedules.tableTotal'),
      meta: { compact: true, centered: true },
    },
    {
      accessorKey: 'queuedCount',
      header: t('schedules.tableQueued'),
      meta: { compact: true, centered: true },
    },
    {
      accessorKey: 'failedCount',
      header: t('schedules.tableFailed'),
      meta: { compact: true, centered: true },
      cell: ({ row }) =>
        row.original.failedCount > 0 ? (
          <span className="font-medium text-red-600">
            {row.original.failedCount}
          </span>
        ) : (
          <span className="text-slate-400">0</span>
        ),
    },
    {
      accessorKey: 'firstCreatedAt',
      header: t('schedules.tableRequestedAt'),
      meta: { compact: true },
      cell: ({ row }) => <DateCell value={row.original.firstCreatedAt} />,
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableSorting: false,
      cell: ({ row }) =>
        row.original.canCancel ? (
          <TableIconButton
            icon={Trash2}
            label={t('schedules.cancelGroup')}
            onClick={() => onCancel(row.original)}
            danger
          />
        ) : null,
    },
  ]
}

function scheduleColumns(
  t: (key: string) => string,
  onView: (row: Schedule) => void,
): ColumnDef<Schedule>[] {
  return [
    {
      accessorKey: 'attemptId',
      header: t('common.id'),
      meta: { compact: true, centered: true },
    },
    {
      accessorKey: 'companyName',
      header: t('common.client'),
      cell: ({ row }) => row.original.companyName || t('common.noCompany'),
    },
    { accessorKey: 'username', header: t('schedules.tableCredential') },
    {
      accessorKey: 'createdAt',
      header: t('schedules.tableRequestedAt'),
      meta: { compact: true },
      cell: ({ row }) => <DateCell value={row.original.createdAt} />,
    },
    {
      accessorKey: 'scheduledAt',
      header: t('schedules.tableScheduledFor'),
      meta: { compact: true },
      cell: ({ row }) => <DateCell value={row.original.scheduledAt} />,
    },
    {
      accessorKey: 'state',
      header: t('schedules.queue'),
      meta: { compact: true },
      cell: ({ row }) => <StatusBadge status={row.original.state} />,
    },
    {
      accessorKey: 'submissionState',
      header: t('common.sending'),
      meta: { compact: true },
      cell: ({ row }) => <StatusBadge status={row.original.submissionState} />,
    },
    {
      accessorKey: 'destination',
      header: t('common.destination'),
      meta: { compact: true },
    },
    { accessorKey: 'correlationId', header: t('common.reference') },
    {
      accessorKey: 'dispatchedAt',
      header: t('schedules.tableDispatchedAt'),
      meta: { compact: true },
      cell: ({ row }) =>
        row.original.dispatchedAt ? (
          <DateCell value={row.original.dispatchedAt} />
        ) : (
          t('schedules.notDispatched')
        ),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <TableIconButton
          icon={Eye}
          label={t('common.view')}
          onClick={() => onView(row.original)}
        />
      ),
    },
  ]
}

function utc(value: string) {
  if (!value) return undefined
  return fromAppDateTimeInput(value)?.toISOString()
}

function GroupsTab() {
  const { t } = useTranslation()
  const selectedCompanyId = useCompanyView()
  const feedback = useFeedback()
  const queryClient = useQueryClient()
  const [companyId, setCompanyId] = useState('')
  const [confirmTarget, setConfirmTarget] = useState<ScheduleGroup | null>(null)

  const table = useListState([{ id: 'firstCreatedAt', desc: true }], '')
  const params = {
    page: table.pagination.pageIndex + 1,
    pageSize: table.pagination.pageSize,
    companyId: selectedCompanyId ?? (companyId ? Number(companyId) : undefined),
  }

  const query = useQuery({
    queryKey: ['admin', 'schedules', 'groups', params],
    queryFn: ({ signal }) => listScheduleGroups(params, signal),
  })

  const mutation = useMutation({
    mutationFn: ({
      companyId: cid,
      dueDate,
    }: {
      companyId: number
      dueDate: string
    }) => cancelScheduleGroup(cid, dueDate),
    onSuccess: (data) => {
      setConfirmTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'schedules'] })
      feedback.success(
        t('schedules.cancelGroupSuccess', { count: data.cancelled }),
      )
    },
    onError: (error) => {
      setConfirmTarget(null)
      if (isAxiosError(error)) {
        const code = error.response?.data?.code as string | undefined
        if (code === 'CONFLICT') {
          feedback.error(t('schedules.cancelGroupConflict'))
          return
        }
        if (code === 'NOT_FOUND') {
          feedback.error(t('schedules.cancelGroupNotFound'))
          return
        }
      }
      feedback.error(errorMessage(error))
    },
  })

  const columns = scheduleGroupColumns(t, setConfirmTarget)

  const resetPage = () =>
    table.onPaginationChange({ ...table.pagination, pageIndex: 0 })

  return (
    <>
      <DataTable
        {...table}
        caption={t('schedules.groupsCaption')}
        wide
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        getRowId={(row) => `${String(row.companyId)}-${row.dueDate}`}
        isLoading={query.isPending}
        error={query.isError ? errorMessage(query.error) : undefined}
        filters={
          !selectedCompanyId ? (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('common.companyId')}
              <input
                className="form-control w-28"
                type="number"
                min={1}
                value={companyId}
                onChange={(event) => {
                  setCompanyId(event.target.value)
                  resetPage()
                }}
              />
            </label>
          ) : undefined
        }
      />
      {query.isError ? (
        <button
          className="button-secondary mt-4"
          onClick={() => void query.refetch()}
        >
          <RotateCcw size={17} aria-hidden="true" />
          {t('common.retry')}
        </button>
      ) : null}
      {confirmTarget ? (
        <Confirmation
          title={t('schedules.cancelGroupConfirmTitle')}
          description={t('schedules.cancelGroupConfirmMessage', {
            company:
              confirmTarget.companyName || String(confirmTarget.companyId),
            date: confirmTarget.dueDate,
          })}
          pending={mutation.isPending}
          error={null}
          onConfirm={() =>
            mutation.mutate({
              companyId: confirmTarget.companyId ?? 0,
              dueDate: confirmTarget.dueDate,
            })
          }
          onClose={() => setConfirmTarget(null)}
        />
      ) : null}
    </>
  )
}

function IndividualTab() {
  const { t } = useTranslation()
  const location = useLocation()
  const selectedCompanyId = useCompanyView()
  const [viewing, setViewing] = useState<Schedule | null>(null)
  const columns = scheduleColumns(t, setViewing)
  const table = useListState(
    [{ id: 'scheduledAt', desc: true }],
    new URLSearchParams(location.search).get('search') ?? '',
  )
  const [companyId, setCompanyId] = useState('')
  const [credentialId, setCredentialId] = useState('')
  const [state, setState] = useState('')
  const [dueFrom, setDueFrom] = useState('')
  const [dueTo, setDueTo] = useState('')
  const invalidTime = (!!dueFrom && !utc(dueFrom)) || (!!dueTo && !utc(dueTo))
  const invalidRange = !!dueFrom && !!dueTo && dueFrom > dueTo
  const sort = table.sorting[0]
  const params: ScheduleListParams = {
    page: table.pagination.pageIndex + 1,
    pageSize: table.pagination.pageSize,
    search: table.search,
    sort: sort?.id,
    direction: sort?.desc ? 'desc' : 'asc',
    companyId: selectedCompanyId ?? (companyId ? Number(companyId) : undefined),
    credentialId: credentialId ? Number(credentialId) : undefined,
    state: state || undefined,
    dueFrom: utc(dueFrom),
    dueTo: utc(dueTo),
  }
  const query = useQuery({
    queryKey: ['admin', 'schedules', params],
    queryFn: ({ signal }) => listSchedules(params, signal),
    enabled: !invalidRange && !invalidTime,
  })
  const resetPage = () =>
    table.onPaginationChange({ ...table.pagination, pageIndex: 0 })

  return (
    <>
      {invalidRange ? (
        <p role="alert" className="mb-4 text-sm text-rose-700">
          {t('schedules.invalidRange')}
        </p>
      ) : null}
      {invalidTime ? (
        <p role="alert" className="mb-4 text-sm text-rose-700">
          {t('schedules.invalidTime')}
        </p>
      ) : null}
      <DataTable
        {...table}
        stickyActions
        caption={t('schedules.caption')}
        wide
        searchPlaceholder={t('common.destinationOrReference')}
        columns={columns}
        data={invalidRange ? [] : (query.data?.items ?? [])}
        total={invalidRange ? 0 : (query.data?.total ?? 0)}
        getRowId={(row) => String(row.id)}
        isLoading={!invalidRange && query.isPending}
        error={query.isError ? errorMessage(query.error) : undefined}
        filters={
          <>
            {!selectedCompanyId ? (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('common.companyId')}
                <input
                  className="form-control w-28"
                  type="number"
                  min={1}
                  value={companyId}
                  onChange={(event) => {
                    setCompanyId(event.target.value)
                    resetPage()
                  }}
                />
              </label>
            ) : null}
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('schedules.credentialId')}
              <input
                className="form-control w-28"
                type="number"
                min={1}
                value={credentialId}
                onChange={(event) => {
                  setCredentialId(event.target.value)
                  resetPage()
                }}
              />
            </label>
            <label className="filter-select-field">
              {t('schedules.queueState')}
              <AppSelect
                value={state}
                label={t('schedules.queueState')}
                onValueChange={(value) => {
                  setState(value)
                  resetPage()
                }}
                options={[
                  { value: '', label: t('common.all') },
                  ...scheduleStates.map((value) => ({
                    value,
                    label: t(`status.${value}`),
                  })),
                ]}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('schedules.from')}
              <input
                className="form-control"
                type="datetime-local"
                value={dueFrom}
                onChange={(event) => {
                  setDueFrom(event.target.value)
                  resetPage()
                }}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('schedules.to')}
              <input
                className="form-control"
                type="datetime-local"
                value={dueTo}
                onChange={(event) => {
                  setDueTo(event.target.value)
                  resetPage()
                }}
              />
            </label>
          </>
        }
      />
      {viewing ? (
        <RecordDetailsDialog
          title={t('nav.schedules')}
          onClose={() => setViewing(null)}
          fields={[
            { label: t('common.messageId'), value: viewing.attemptId },
            { label: t('common.company'), value: viewing.companyName },
            { label: t('common.apiUsername'), value: viewing.username },
            { label: t('common.destination'), value: viewing.destination },
            { label: t('common.reference'), value: viewing.correlationId },
            {
              label: t('schedules.requestedAt'),
              value: <DateCell value={viewing.createdAt} />,
            },
            {
              label: t('schedules.scheduledFor'),
              value: <DateCell value={viewing.scheduledAt} />,
            },
            {
              label: t('schedules.queue'),
              value: <StatusBadge status={viewing.state} />,
            },
            {
              label: t('common.sending'),
              value: <StatusBadge status={viewing.submissionState} />,
            },
            {
              label: t('schedules.dispatchedAt'),
              value: viewing.dispatchedAt ? (
                <DateCell value={viewing.dispatchedAt} />
              ) : (
                t('schedules.notDispatched')
              ),
            },
          ]}
        />
      ) : null}
      {query.isError ? (
        <button
          className="button-secondary mt-4"
          onClick={() => void query.refetch()}
        >
          <RotateCcw size={17} aria-hidden="true" />
          {t('common.retry')}
        </button>
      ) : null}
    </>
  )
}

export function SchedulesPage() {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState<'groups' | 'individual'>('groups')

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        {t('nav.schedules')}
      </h1>
      <p className="mb-2 mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        {t('schedules.description')}
      </p>
      <p className="mb-6 text-xs text-slate-500">
        {t('schedules.timezoneHint')}
      </p>

      <PageTabs
        idPrefix="schedules"
        label={t('nav.schedules')}
        tabs={[
          {
            id: 'groups' as const,
            label: t('schedules.tabGroups'),
            icon: Layers,
          },
          {
            id: 'individual' as const,
            label: t('schedules.tabIndividual'),
            icon: List,
          },
        ]}
        active={activeTab}
        onChange={setActiveTab}
      />

      <div className="mt-6">
        <PageTabPanel
          idPrefix="schedules"
          tab="groups"
          active={activeTab === 'groups'}
        >
          <GroupsTab />
        </PageTabPanel>
        <PageTabPanel
          idPrefix="schedules"
          tab="individual"
          active={activeTab === 'individual'}
        >
          <IndividualTab />
        </PageTabPanel>
      </div>
    </>
  )
}
