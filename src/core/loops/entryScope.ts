import { getAncestors, type Page } from '@core/page-tree'
import type { DataField, DataTable } from '@core/data/schemas'

type Repeater = Extract<DataField, { type: 'repeater' }>

/** A template can target several post types with the same repeater id. */
export function entryScopeRepeaters(page: Page, nodeId: string, tables: readonly DataTable[]): Repeater[] {
  const loop = [...getAncestors(page, nodeId)].reverse().find((node) => node.moduleId === 'base.loop')
  if (loop?.props.sourceId !== 'entry.field') return []
  const filters = loop.props.filters
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return []
  const fieldId = (filters as Record<string, unknown>).fieldId
  return entryScopeTables(page, loop.id, tables).flatMap(table =>
    table.fields.filter((field): field is Repeater => field.id === fieldId && field.type === 'repeater'),
  )
}

/** Item schema of the closest enclosing repeater loop, if any. */
export function entryScopeRepeater(page: Page, nodeId: string, tables: readonly DataTable[]): Repeater | undefined {
  return entryScopeRepeaters(page, nodeId, tables)[0]
}

/** Tables represented by the entry stack at a node, following relation loops. */
export function entryScopeTables(page: Page, nodeId: string, tables: readonly DataTable[]): DataTable[] {
  const target = page.template?.target
  let scope = target?.kind === 'postTypes'
    ? tables.filter((table) => target.tableSlugs.includes(table.slug)) : []
  for (const node of getAncestors(page, nodeId)) {
    if (node.moduleId !== 'base.loop') continue
    const filters = node.props.filters
    const values = filters && typeof filters === 'object' && !Array.isArray(filters)
      ? filters as Record<string, unknown> : {}
    if (node.props.sourceId === 'data.rows') {
      scope = tables.filter((table) => table.id === values.tableId)
    } else if (node.props.sourceId === 'entry.field') {
      const targetIds = new Set(scope.flatMap((table) => {
        const field = table.fields.find((candidate) => candidate.id === values.fieldId)
        return field?.type === 'relation' && field.allowMultiple ? [field.targetTableId] : []
      }))
      scope = tables.filter((table) => targetIds.has(table.id))
    } else {
      scope = []
    }
  }
  return scope
}
