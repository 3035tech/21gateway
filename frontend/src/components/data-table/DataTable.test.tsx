import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DataTable } from './DataTable'
import { useListState } from './useListState'

function Harness({
  error,
  empty = false,
}: {
  error?: string
  empty?: boolean
}) {
  const state = useListState()
  return (
    <>
      <DataTable
        columns={[{ accessorKey: 'name', header: 'Nome' }]}
        data={empty ? [] : [{ id: 'company-1', name: 'Empresa de teste' }]}
        total={empty ? 0 : 75}
        getRowId={(row) => row.id}
        error={error}
        onClearFilters={() => state.onSearchChange('')}
        {...state}
      />
      <output aria-label="Estado da consulta">
        {JSON.stringify({
          pagination: state.pagination,
          sorting: state.sorting,
          search: state.search,
        })}
      </output>
    </>
  )
}

function queryState() {
  return JSON.parse(
    screen.getByLabelText('Estado da consulta').textContent ?? '{}',
  )
}

describe('DataTable server query controls', () => {
  it('changes page and resets pagination when page size changes', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Próxima' }))
    expect(queryState().pagination).toEqual({ pageIndex: 1, pageSize: 25 })
    await user.click(screen.getByRole('combobox', { name: 'Itens por página' }))
    await user.click(screen.getByRole('option', { name: '50' }))
    expect(queryState().pagination).toEqual({ pageIndex: 0, pageSize: 50 })
  })
  it('changes sort direction by clicking the header and resets page', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Próxima' }))
    await user.click(screen.getByRole('button', { name: 'Nome' }))
    expect(queryState().sorting).toEqual([{ id: 'name', desc: false }])
    expect(queryState().pagination.pageIndex).toBe(0)
    expect(screen.getByRole('columnheader')).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
    await user.click(screen.getByRole('button', { name: 'Nome' }))
    expect(queryState().sorting).toEqual([{ id: 'name', desc: true }])
  })
  it('applies search only on submit and resets page', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Próxima' }))
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar' }),
      '  exemplo  ',
    )
    expect(queryState().search).toBe('')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(queryState().search).toBe('exemplo')
    expect(queryState().pagination.pageIndex).toBe(0)
  })
  it('does not present stale rows as a successful result when the query fails', () => {
    render(<Harness error="Não foi possível carregar os resultados." />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar os resultados.',
    )
    expect(screen.queryByText('Empresa de teste')).not.toBeInTheDocument()
    expect(
      screen.getByText('Resultados indisponíveis. Tente atualizar a consulta.'),
    ).toBeInTheDocument()
  })
  it('keeps the empty state outside the horizontally scrolling table', () => {
    render(<Harness empty />)
    const region = screen.getByRole('region', { name: /resultados/i })
    expect(
      within(region).queryByText(/Ainda não há registros/),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/Ainda não há registros/)).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Próxima' }),
    ).not.toBeInTheDocument()
  })
  it('jumps to a specific page via numbered page button', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    // total=75, pageSize=25 → 3 pages; buttons: Página 1, Página 2, Página 3
    await user.click(screen.getByRole('button', { name: 'Página 3' }))
    expect(queryState().pagination).toEqual({ pageIndex: 2, pageSize: 25 })
    // Last button should now be disabled; first should be enabled
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Anterior' })).not.toBeDisabled()
  })
  it('jumps to first and last page via navigation buttons', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Última página' }))
    expect(queryState().pagination.pageIndex).toBe(2)
    await user.click(screen.getByRole('button', { name: 'Primeira página' }))
    expect(queryState().pagination.pageIndex).toBe(0)
  })
  it('explains an empty filtered result and clears the search', async () => {
    const user = userEvent.setup()
    render(<Harness empty />)
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar' }),
      'cliente',
    )
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(screen.getByText(/Nenhum registro corresponde/)).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Limpar busca e filtros' }),
    )
    expect(queryState().search).toBe('')
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('')
  })
})
