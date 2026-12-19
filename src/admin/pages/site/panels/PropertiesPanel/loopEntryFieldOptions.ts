/**
 * The fields a "Current entry field" loop can iterate, for the Field picker in
 * the Loop panel.
 *
 * What "the current entry" is depends on where the loop sits: a row of the
 * nearest enclosing `data.rows` loop, the entry of a post-type template, or,
 * inside a loop over a repeater, one item of that repeater.
 */

import { entryScopeRepeaters, entryScopeTables } from '@core/loops'
import type { DataField, DataTableListItem, RepeaterItemField } from '@core/data/schemas'
import type { Page } from '@core/page-tree'

export function entryCollectionFieldOptions(
  activePage: Page | null,
  nodeId: string,
  tables: DataTableListItem[],
): Array<{ label: string; value: string }> {
  if (!activePage) return []

  const repeaters = entryScopeRepeaters(activePage, nodeId, tables)
  const contextTables = entryScopeTables(activePage, nodeId, tables)
  const showTableName = contextTables.length > 1
  const seen = new Set<string>()
  const options: Array<{ label: string; value: string }> = []
  for (const source of [...repeaters, ...contextTables]) {
    for (const field of source.fields) {
      if (!isCollectionField(field) || seen.has(field.id)) continue
      seen.add(field.id)
      options.push({
        label: showTableName && 'name' in source ? `${source.name} → ${field.label}` : field.label,
        value: field.id,
      })
    }
  }
  return options
}

/** Fields an `entry.field` loop can iterate: multi-value fields and repeaters. */
function isCollectionField(field: DataField | RepeaterItemField): boolean {
  return (
    field.type === 'multiSelect' ||
    field.type === 'repeater' ||
    ((field.type === 'media' || field.type === 'relation') && field.allowMultiple === true)
  )
}
