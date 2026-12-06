import { expect, it } from 'bun:test'
import { createSqliteClient } from '../../../server/db/sqlite'
import { runMigrations } from '../../../server/db/runMigrations'
import { sqliteMigrations } from '../../../server/db/migrations-sqlite'

it.each([false, true])('upgrades a Hochstaett database (0.0.21 integrated: %s) without replaying its migrations or changing content', async (integrated021) => {
  const db = createSqliteClient(':memory:')
  try {
    const pluginId = '031_data_tables_created_by_plugin'
    const firstNewMigration = sqliteMigrations.findIndex((migration) => migration.id === '032_mail')
    expect(firstNewMigration).toBeGreaterThan(0)
    const forkMigrations = sqliteMigrations.slice(0, firstNewMigration)
      .filter((migration) => integrated021 || migration.id !== pluginId)
    await runMigrations(db, forkMigrations)
    const fields = [{ type: 'text', id: 'title', label: 'Title' }]
    const cells = { title: 'Preserved news', date: '2020-01-01', pinned: true }
    await db`
      insert into data_tables (id, name, slug, kind, singular_label, plural_label, fields_json, system)
      values ('existing-news', 'News', 'existing-news', 'postType', 'Entry', 'Entries', ${fields}, ${false})
    `
    await db`
      insert into data_rows (id, table_id, cells_json, slug, status)
      values ('existing-row', 'existing-news', ${cells}, 'existing-news', 'published')
    `
    await db`
      insert into data_row_versions (id, row_id, version_number, cells_json, slug)
      values ('existing-version', 'existing-row', 1, ${cells}, 'existing-news')
    `
    const before = await db<{ id: string; applied_at: string }>`select id, applied_at from schema_migrations order by id`
    await runMigrations(db, sqliteMigrations)
    await runMigrations(db, sqliteMigrations)
    const after = await db<{ id: string; applied_at: string }>`select id, applied_at from schema_migrations order by id`
    const originalIds = new Set(forkMigrations.map((migration) => migration.id))
    expect(after.rows.filter((migration) => originalIds.has(migration.id))).toEqual(before.rows)
    expect(after.rows.map((migration) => migration.id)).toEqual(sqliteMigrations.map((migration) => migration.id).sort())
    expect(after.rows.filter((migration) => migration.id === pluginId)).toHaveLength(1)
    const tables = await db<{ fields_json: unknown; created_by_plugin_id: string | null }>`
      select fields_json, created_by_plugin_id from data_tables where id = 'existing-news'
    `
    expect(tables.rows[0]).toEqual({ fields_json: fields, created_by_plugin_id: null })
    const rows = await db<{ cells_json: unknown }>`select cells_json from data_rows where id = 'existing-row'`
    const versions = await db<{ cells_json: unknown }>`select cells_json from data_row_versions where id = 'existing-version'`
    expect(rows.rows[0]?.cells_json).toEqual(cells)
    expect(versions.rows[0]?.cells_json).toEqual(cells)
  } finally {
    await db.close()
  }
})

it('adds the fork fields to an upstream database with numbered mail and member migrations already applied', async () => {
  const forkIds = new Set(['031_posts_publication_date', '032_posts_publication_date_from_body', '033_post_type_pinned'])
  const db = createSqliteClient(':memory:')
  try {
    await runMigrations(db, sqliteMigrations.filter((migration) => !forkIds.has(migration.id)))
    await db`insert into members (id, email, email_normalized) values ('old-member', 'one@example.test', 'one@example.test')`
    const body = '**Veröffentlicht am 08.03.2020**'
    await db`insert into data_rows (id, table_id, cells_json, slug) values ('old-post', 'posts', ${{ body }}, 'old-post')`
    await db`insert into data_row_versions (id, row_id, version_number, cells_json, slug) values ('old-version', 'old-post', 1, ${{ body }}, 'old-post')`
    await runMigrations(db, sqliteMigrations)
    await runMigrations(db, sqliteMigrations)

    const applied = await db<{ id: string }>`select id from schema_migrations order by id`
    expect(applied.rows.map((row) => row.id)).toEqual(sqliteMigrations.map((migration) => migration.id).sort())
    const table = await db<{ fields_json: { id: string }[] }>`select fields_json from data_tables where id = 'posts'`
    const fields = table.rows[0]!.fields_json.map((field) => field.id)
    expect(fields.filter((id) => id === 'date')).toHaveLength(1)
    expect(fields.filter((id) => id === 'pinned')).toHaveLength(1)
    const row = await db`select cells_json from data_rows where id = 'old-post'`
    const version = await db`select cells_json from data_row_versions where id = 'old-version'`
    expect(row.rows[0]?.cells_json).toEqual({ body, date: '2020-03-08' })
    expect(version.rows).toEqual(row.rows)
    expect((await db`select id from members`).rows).toEqual([{ id: 'old-member' }])
  } finally {
    await db.close()
  }
})
