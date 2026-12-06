import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import madge from 'madge'

const ROOT = join(import.meta.dir, '../../..')

describe('Circular dependencies', () => {
  it('keeps the tsconfig-aware source graph cycle-free', async () => {
    const graph = await madge([join(ROOT, 'src'), join(ROOT, 'server')], {
      baseDir: ROOT,
      tsConfig: join(ROOT, 'tsconfig.json'),
      fileExtensions: ['ts', 'tsx'],
    })
    expect(Object.keys(graph.obj()).length).toBeGreaterThan(0)
    expect(graph.circular()).toEqual([])
  }, 60_000)
})
