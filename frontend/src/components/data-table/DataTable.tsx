import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  SortingState,
} from '@tanstack/react-table'
import { PAGE_SIZE_OPTIONS } from './constants'
import { useTranslation } from 'react-i18next'
import { AppSelect } from '../admin/AppSelect'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Search,
  LoaderCircle,
  SearchX,
  Inbox,
  CloudOff,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react'

function buildPageRange(
  current: number,
  total: number,
): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  const delta = 2
  const left = current - delta
  const right = current + delta
  const range: (number | 'ellipsis')[] = [1]
  if (left > 2) range.push('ellipsis')
  for (let i = Math.max(2, left); i <= Math.min(total - 1, right); i++) {
    range.push(i)
  }
  if (right < total - 1) range.push('ellipsis')
  range.push(total)
  return range
}

type DataTableProps<T> = {
  columns: ColumnDef<T>[]
  data: T[]
  total: number
  getRowId: (row: T) => string
  pagination: PaginationState
  onPaginationChange: OnChangeFn<PaginationState>
  sorting: SortingState
  onSortingChange: OnChangeFn<SortingState>
  search: string
  onSearchChange: (value: string) => void
  caption?: string
  searchPlaceholder?: string
  wide?: boolean
  stickyActions?: boolean
  filters?: ReactNode
  isLoading?: boolean
  error?: string
  hasActiveFilters?: boolean
  onClearFilters?: () => void
  emptyAction?: ReactNode
}

export function DataTable<T>({
  columns,
  data,
  total,
  getRowId,
  pagination,
  onPaginationChange,
  sorting,
  onSortingChange,
  search,
  onSearchChange,
  filters,
  caption,
  searchPlaceholder,
  wide = false,
  stickyActions = false,
  isLoading = false,
  error,
  hasActiveFilters = false,
  onClearFilters,
  emptyAction,
}: DataTableProps<T>) {
  const { t } = useTranslation()
  const tableCaption = caption ?? t('table.caption')
  const id = useId()
  const [draft, setDraft] = useState(search)
  const isFiltered = !!search.trim() || hasActiveFilters
  const dense = columns.length >= 7
  // eslint-disable-next-line react-hooks/incompatible-library -- React Compiler is not enabled; this table is not memoized.
  const table = useReactTable({
    columns,
    data,
    getRowId,
    rowCount: error ? 0 : total,
    state: { pagination, sorting },
    onPaginationChange,
    onSortingChange,
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    enableMultiSort: false,
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <section className="space-y-5" aria-busy={isLoading}>
      <form
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
        onSubmit={(event) => {
          event.preventDefault()
          onSearchChange(draft.trim())
        }}
      >
        <div className="flex w-full flex-col gap-1 sm:min-w-48 sm:flex-1">
          <label htmlFor={`${id}-search`} className="text-sm font-semibold">
            {t('common.search')}
          </label>
          <div className="relative">
            <Search
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-3.5 text-slate-400"
            />
            <input
              id={`${id}-search`}
              type="search"
              placeholder={searchPlaceholder ?? t('table.searchPlaceholder')}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="form-control w-full pl-10"
            />
          </div>
        </div>
        {filters}
        <button type="submit" className="button-primary">
          <Search size={17} aria-hidden="true" />
          {t('common.search')}
        </button>
      </form>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 p-4 text-red-800">
          {error}
        </p>
      ) : null}
      <p
        className={`flex items-center gap-2 text-xs text-slate-500 ${wide ? '' : 'sm:hidden'}`}
      >
        <ArrowLeftRight size={15} aria-hidden="true" /> {t('table.scrollHint')}
      </p>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div
          className="overflow-x-auto"
          role="region"
          aria-label={t('table.regionLabel', { caption: tableCaption })}
          tabIndex={0}
        >
          <table className="data-grid w-full min-w-max border-collapse text-left text-sm">
            <caption className="sr-only">{tableCaption}</caption>
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => {
                    const direction = header.column.getIsSorted()
                    const compact =
                      header.column.id === 'actions' ||
                      header.column.columnDef.meta?.compact
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={
                          direction === 'asc'
                            ? 'ascending'
                            : direction === 'desc'
                              ? 'descending'
                              : 'none'
                        }
                        className={`whitespace-nowrap py-3 font-semibold ${dense ? 'px-3' : 'px-5'} ${compact ? 'data-grid-compact' : ''} ${header.column.columnDef.meta?.centered || header.column.id === 'actions' ? 'text-center' : ''} ${header.column.id === 'actions' && stickyActions ? 'data-grid-sticky-action' : ''}`}
                      >
                        {header.isPlaceholder ? null : header.column.getCanSort() ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={`button-sort ${header.column.columnDef.meta?.centered ? 'button-sort-centered' : ''}`}
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                            {direction === 'asc' ? (
                              <ArrowUp
                                size={15}
                                aria-hidden="true"
                                className="text-brand-purple"
                              />
                            ) : direction === 'desc' ? (
                              <ArrowDown
                                size={15}
                                aria-hidden="true"
                                className="text-brand-purple"
                              />
                            ) : (
                              <ArrowUpDown
                                size={15}
                                aria-hidden="true"
                                className="text-slate-400"
                              />
                            )}
                          </button>
                        ) : (
                          flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )
                        )}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {!isLoading && !error
                ? table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-t border-slate-100 hover:bg-slate-50"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className={`py-3.5 align-middle text-slate-700 ${dense ? 'px-3' : 'px-5'} ${cell.column.id === 'actions' || cell.column.columnDef.meta?.compact ? 'data-grid-compact' : ''} ${cell.column.columnDef.meta?.centered ? 'text-center tabular-nums' : ''} ${cell.column.id === 'actions' ? `data-grid-actions text-center ${stickyActions ? 'data-grid-sticky-action' : ''}` : ''}`}
                        >
                          {cell.column.id === 'actions' ? (
                            <div className="flex justify-center">
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </div>
                          ) : (
                            flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                : null}
            </tbody>
          </table>
        </div>
        {isLoading || error || !table.getRowModel().rows.length ? (
          <div
            className="px-6 py-12 text-center text-sm text-slate-500"
            role={isLoading ? 'status' : undefined}
          >
            {isLoading ? (
              <LoaderCircle
                size={24}
                aria-hidden="true"
                className="mx-auto mb-3 animate-spin text-brand-purple"
              />
            ) : error ? (
              <CloudOff
                size={28}
                aria-hidden="true"
                className="mx-auto mb-3 text-slate-400"
              />
            ) : isFiltered ? (
              <SearchX
                size={28}
                aria-hidden="true"
                className="mx-auto mb-3 text-slate-400"
              />
            ) : (
              <Inbox
                size={28}
                aria-hidden="true"
                className="mx-auto mb-3 text-slate-400"
              />
            )}
            <p className="font-semibold text-slate-700">
              {isLoading
                ? t('table.loading')
                : error
                  ? t('table.unavailableHint')
                  : t(
                      isFiltered ? 'table.emptyFiltered' : 'table.emptyInitial',
                    )}
            </p>
            {!isLoading && !error ? (
              isFiltered && onClearFilters ? (
                <button
                  type="button"
                  className="button-secondary mt-4"
                  onClick={() => {
                    setDraft('')
                    onClearFilters()
                  }}
                >
                  {t('table.clearFilters')}
                </button>
              ) : !isFiltered && emptyAction ? (
                <div className="mt-4">{emptyAction}</div>
              ) : null
            ) : null}
          </div>
        ) : null}
      </div>
      {total > 0 && !isLoading && !error
        ? (() => {
            const currentPage = pagination.pageIndex + 1
            const pageCount = Math.max(1, table.getPageCount())
            return (
              <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-sm text-slate-600">
                <label className="flex items-center gap-2 whitespace-nowrap">
                  {t('common.itemsPerPage')}
                  <AppSelect
                    className="min-w-0"
                    value={pagination.pageSize}
                    label={t('common.itemsPerPage')}
                    onValueChange={(value) =>
                      onPaginationChange({
                        pageIndex: 0,
                        pageSize: Number(value),
                      })
                    }
                    disabled={isLoading}
                    options={PAGE_SIZE_OPTIONS.map((size) => ({
                      value: size,
                      label: String(size),
                    }))}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  <span
                    className="mr-2 hidden tabular-nums xl:inline"
                    aria-hidden="true"
                  >
                    {t('common.resultsRange', {
                      from: pagination.pageIndex * pagination.pageSize + 1,
                      to:
                        pagination.pageIndex * pagination.pageSize +
                        data.length,
                      total,
                    })}
                    {' · '}
                  </span>
                  <span aria-live="polite" className="mr-2 tabular-nums">
                    {t('common.page', {
                      page: currentPage,
                      pages: pageCount,
                      count: total,
                    })}
                  </span>
                  <button
                    type="button"
                    disabled={!table.getCanPreviousPage()}
                    onClick={() => table.setPageIndex(0)}
                    aria-label={t('common.goToFirstPage')}
                    className="button-icon-nav"
                  >
                    <ChevronsLeft size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!table.getCanPreviousPage()}
                    onClick={() => table.previousPage()}
                    aria-label={t('common.previous')}
                    className="button-icon-nav"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  {buildPageRange(currentPage, pageCount).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        aria-hidden="true"
                        className="hidden select-none px-1 text-slate-400 sm:inline"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        disabled={item === currentPage}
                        onClick={() =>
                          onPaginationChange({
                            pageIndex: item - 1,
                            pageSize: pagination.pageSize,
                          })
                        }
                        aria-label={t('common.goToPage', { page: item })}
                        aria-current={item === currentPage ? 'page' : undefined}
                        className="button-page-nav"
                      >
                        {item}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    disabled={!table.getCanNextPage()}
                    onClick={() => table.nextPage()}
                    aria-label={t('common.next')}
                    className="button-icon-nav"
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!table.getCanNextPage()}
                    onClick={() => table.setPageIndex(table.getPageCount() - 1)}
                    aria-label={t('common.goToLastPage')}
                    className="button-icon-nav"
                  >
                    <ChevronsRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )
          })()
        : null}
    </section>
  )
}
