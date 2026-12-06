import { describe, test, expect } from 'bun:test'
import { createTestDb } from '../helpers/createTestDb'

/**
 * Regression guard for ISS-040: the SQLite adapter runs every transaction on
 * one shared connection. When transaction A is parked on a real async yield
 * with its BEGIN still open, a concurrently-started transaction B used to issue
 * a second BEGIN on the same connection — which throws "cannot start a
 * transaction within a transaction", and B's catch-block ROLLBACK then aborted
 * A's open transaction, silently destroying atomicity and losing committed
 * writes.
 *
 * The adapter must serialize transactions so only one is ever open at a time:
 * two overlapping transactions both commit, in full, with no interleaving.
 */
describe('SQLite adapter — concurrent transactions', () => {
  test('overlapping transactions both commit atomically (no BEGIN-within-BEGIN)', async () => {
    const { db, cleanup } = await createTestDb()
    try {
      await db`create table tx_probe (id integer primary key, label text)`

      const started = Promise.withResolvers<void>()
      const resume = Promise.withResolvers<void>()
      const a = db.transaction(async (tx) => {
        await tx`insert into tx_probe (id, label) values (1, 'a1')`
        started.resolve()
        await resume.promise
        await tx`insert into tx_probe (id, label) values (2, 'a2')`
      })
      // Queue B while A has an open transaction.
      await started.promise
      const b = db.transaction(async (tx) => {
        await tx`insert into tx_probe (id, label) values (3, 'b1')`
      })
      resume.resolve()
      await Promise.all([a, b])

      const { rows } = await db<{ id: number }>`select id from tx_probe order by id`
      expect(rows.map((r) => r.id)).toEqual([1, 2, 3])
    } finally {
      await cleanup()
    }
  })

  test('a failing transaction rolls back only its own work, not a concurrent one', async () => {
    const { db, cleanup } = await createTestDb()
    try {
      await db`create table tx_probe2 (id integer primary key)`

      const started = Promise.withResolvers<void>()
      const resume = Promise.withResolvers<void>()
      const committed = db.transaction(async (tx) => {
        await tx`insert into tx_probe2 (id) values (1)`
        started.resolve()
        await resume.promise
        await tx`insert into tx_probe2 (id) values (2)`
      })
      await started.promise
      const failed = db.transaction(async (tx) => {
        await tx`insert into tx_probe2 (id) values (3)`
        throw new Error('boom')
      })
      resume.resolve()
      const results = await Promise.allSettled([committed, failed])
      expect(results).toEqual([
        { status: 'fulfilled', value: undefined },
        { status: 'rejected', reason: new Error('boom') },
      ])

      const { rows } = await db<{ id: number }>`select id from tx_probe2 order by id`
      // The committed transaction keeps both rows; the failed one leaves nothing.
      expect(rows.map((r) => r.id)).toEqual([1, 2])
    } finally {
      await cleanup()
    }
  })
})
