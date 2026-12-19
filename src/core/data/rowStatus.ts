import type { DataRow } from './schemas'

/**
 * The public date is editable and survives re-publishing. Use the actual
 * version comparison when available, including after a date-only edit.
 */
export function hasUnpublishedChanges(row: Pick<DataRow, 'status' | 'publishedAt' | 'updatedAt' | 'differsFromPublished'>): boolean {
  if (row.status === 'scheduled') return false
  if (row.status !== 'published') return true
  if (row.differsFromPublished !== undefined) return row.differsFromPublished
  // Imported rows without an active version only have their original timestamps.
  if (row.publishedAt === null) return true
  return new Date(row.updatedAt).getTime() > new Date(row.publishedAt).getTime()
}
