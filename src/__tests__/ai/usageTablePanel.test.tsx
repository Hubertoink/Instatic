import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, render, screen, within } from '@testing-library/react'
import { UsageTablePanel, type UsageTableColumn } from '@admin/pages/ai/tabs/UsageTablePanel'

type Row = { id: string; label: string; chatCount: number; spend: string }

const COLUMNS: ReadonlyArray<UsageTableColumn<Row>> = [
  { header: 'Label', cell: (row) => row.label },
  { header: 'Chats', numeric: true, cell: (row) => row.chatCount },
  { header: 'Spend', numeric: true, cell: (row) => row.spend },
]

function renderPanel(rows: ReadonlyArray<Row>) {
  return render(
    <UsageTablePanel<Row>
      title="By widget"
      hint={`${rows.length} widgets`}
      columns={COLUMNS}
      rows={rows}
      rowKey={(row) => row.id}
      emptyLabel="No widget activity yet."
    />,
  )
}

describe('UsageTablePanel', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders the panel header (title + hint) and every column header', () => {
    renderPanel([{ id: 'a', label: 'Alpha', chatCount: 1, spend: '$1.00' }])

    expect(screen.getByRole('heading', { level: 3, name: 'By widget' })).toBeTruthy()
    expect(screen.getByText('1 widgets')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Label' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Chats' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Spend' })).toBeTruthy()
  })

  it('renders each entry with its chat count and spend in column order', () => {
    renderPanel([
      { id: 'a', label: 'Alpha', chatCount: 27, spend: '$0.75' },
      { id: 'b', label: 'Beta', chatCount: 3, spend: '$0.25' },
    ])

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map(row => within(row).getAllByRole('cell').map(cell => cell.textContent))).toEqual([
      ['Alpha', '27', '$0.75'],
      ['Beta', '3', '$0.25'],
    ])
  })

  it('renders a single colSpan empty row spanning all columns when rows is empty', () => {
    const { container } = renderPanel([])

    const emptyCell = screen.getByText('No widget activity yet.')
    expect(emptyCell.tagName).toBe('TD')
    expect(emptyCell.getAttribute('colSpan')).toBe(String(COLUMNS.length))

    // No data rows — only the header row and the single empty row exist.
    expect(container.querySelectorAll('tbody tr').length).toBe(1)
    expect(container.querySelectorAll('tbody td').length).toBe(1)
  })
})
