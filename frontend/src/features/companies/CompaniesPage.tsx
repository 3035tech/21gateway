import { DateCell } from '../../components/admin/DateCell'
import { useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Listing } from '../../components/admin/Listing'
import { StatusBadge } from '../../components/admin/StatusBadge'
import { Confirmation } from '../../components/admin/Confirmation'
import { useAdminMutation } from '../../components/admin/useAdminMutation'
import { useUser } from '../auth/context'
import { listCompanies, archiveCompany } from './api'
import type { Company } from './api'
import { CompanyForm } from './CompanyForm'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Archive, ArrowUpRight, Eye, Pencil } from 'lucide-react'
import {
  TableIconButton,
  TableIconLink,
} from '../../components/admin/TableIconAction'
import {
  CHANNEL_SMS,
  ROUTE_ACTIVE,
  ROUTE_PLANNED,
  channelLabels,
  providerLabel,
} from './providers'

function CompanyProviders({ company }: { company: Company }) {
  const { t } = useTranslation()
  const companyRoutes = company.providerRoutes.length
    ? company.providerRoutes
    : [
        {
          channel: CHANNEL_SMS,
          provider: company.smsProvider,
          status: ROUTE_ACTIVE,
        },
      ]
  const routes = [
    ...companyRoutes.filter((route) => route.status === ROUTE_ACTIVE),
    ...companyRoutes.filter((route) => route.status !== ROUTE_ACTIVE),
  ]

  return (
    <div className="flex max-w-80 flex-wrap gap-1.5">
      {routes.map((route) => (
        <span
          key={route.channel}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-sm ${route.status === ROUTE_PLANNED ? 'border-dashed border-slate-300 bg-slate-50 text-slate-600' : 'border-slate-200 bg-white text-slate-700'}`}
          title={t(
            route.status === ROUTE_PLANNED
              ? 'companies.routePlanned'
              : 'companies.routeActive',
          )}
        >
          <span
            className={`size-1.5 shrink-0 rounded-full ${route.status === ROUTE_PLANNED ? 'bg-slate-400' : 'bg-brand-purple'}`}
            aria-hidden="true"
          />
          <span className="font-semibold text-slate-900">
            {providerLabel(route.provider)}
          </span>
          <span className="text-slate-500">
            · {channelLabels[route.channel]}
          </span>
          {route.status === ROUTE_PLANNED ? (
            <span className="text-xs">· {t('companies.routePlanned')}</span>
          ) : (
            <span className="sr-only">{t('companies.routeActive')}</span>
          )}
        </span>
      ))}
    </div>
  )
}

export function CompaniesPage() {
  const { t } = useTranslation()
  const user = useUser()
  const writable = user?.role !== 'viewer'
  const canCreate = user?.role === 'admin'
  const [editor, setEditor] = useState<Company | null | undefined>()
  const [archive, setArchive] = useState<Company | null>(null)
  const mutation = useAdminMutation(
    archiveCompany,
    () => setArchive(null),
    'feedback.archived',
  )
  const columns: ColumnDef<Company>[] = [
    {
      accessorKey: 'name',
      header: t('common.company'),
      cell: ({ row }) => (
        <Link
          className="inline-flex items-center gap-1 font-semibold text-brand-purple hover:underline"
          to={`/companies/${row.original.publicRef}`}
        >
          {row.original.name}
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      ),
    },
    { accessorKey: 'reference', header: t('common.reference') },
    {
      id: 'providers',
      header: t('companies.providers'),
      enableSorting: false,
      cell: ({ row }) => <CompanyProviders company={row.original} />,
    },
    {
      accessorKey: 'active',
      header: t('common.status'),
      meta: { compact: true },
      cell: ({ row }) => (
        <StatusBadge status={row.original.active ? 'active' : 'blocked'} />
      ),
    },
    {
      accessorKey: 'createdAt',
      header: t('common.createdAt'),
      meta: { compact: true },
      cell: ({ row }) => <DateCell value={row.original.createdAt} />,
    },
  ]
  columns.push({
    id: 'actions',
    header: t('common.actions'),
    enableSorting: false,
    cell: ({ row }) => (
      <div className="flex w-max items-center gap-1">
        <TableIconLink
          icon={Eye}
          label={t('common.view')}
          to={`/companies/${row.original.publicRef}`}
        />
        {writable ? (
          <>
            <TableIconButton
              icon={Pencil}
              label={t('common.edit')}
              onClick={() => setEditor(row.original)}
            />
            <TableIconButton
              icon={Archive}
              label={t('common.archive')}
              danger
              onClick={() => setArchive(row.original)}
            />
          </>
        ) : null}
      </div>
    ),
  })
  return (
    <>
      <Listing
        title={t('nav.companies')}
        description={t('companies.description')}
        searchPlaceholder={t('companies.searchPlaceholder')}
        queryKey="companies"
        columns={columns}
        load={listCompanies}
        onCreate={canCreate ? () => setEditor(null) : undefined}
        createLabel={t('companies.new')}
        filterName="active"
        filterOptions={[
          ['true', t('companies.activePlural')],
          ['false', t('companies.blockedPlural')],
        ]}
      />
      {editor !== undefined ? (
        <CompanyForm
          company={editor ?? undefined}
          onClose={() => setEditor(undefined)}
        />
      ) : null}
      {archive ? (
        <Confirmation
          title={t('companies.archiveTitle')}
          description={t('companies.archiveDescription', {
            name: archive.name,
          })}
          pending={mutation.isPending}
          error={mutation.error}
          onConfirm={() => mutation.mutate(archive.id)}
          onClose={() => setArchive(null)}
        />
      ) : null}
    </>
  )
}
