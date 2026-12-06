import { beforeAll, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { relativeSourcePath } from '../helpers/relativeSourcePath'

const SRC_ROOT = join(import.meta.dir, '../..')

function readSources(directory: string) {
  const sources = new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: join(SRC_ROOT, directory), absolute: true })
  return Array.from(sources, (file) => ({
    path: 'src/' + relativeSourcePath(SRC_ROOT, file),
    source: readFileSync(file, 'utf8'),
  }))
}

function lineNumberFor(source: string, index: number): number {
  return source.slice(0, index).split('\n').length
}

describe('Admin router usage', () => {
  let admin: ReturnType<typeof readSources>
  let coreAndModules: ReturnType<typeof readSources>

  beforeAll(() => {
    admin = readSources('admin')
    coreAndModules = [...readSources('core'), ...readSources('modules')]
  }, 30_000)

  it('admin UI does not hard-navigate to internal /admin routes with raw anchors', () => {
    const violations: string[] = []
    const rawAdminHrefRe = /\bhref\s*=\s*(?:"\/admin\b|'\/admin\b|{\s*["']\/admin\b)/g

    for (const { path, source } of admin) {
      for (const match of source.matchAll(rawAdminHrefRe)) {
        violations.push(`${path}:${lineNumberFor(source, match.index ?? 0)}`)
      }
    }

    if (violations.length > 0) {
      throw new Error(
        'Use @admin/lib/routing Link or useAdminNavigate for internal admin navigation:\n' +
          violations.map((entry) => `  ${entry}`).join('\n'),
      )
    }

    expect(violations).toHaveLength(0)
  })

  it('admin, core, and modules do not import react-router-dom', () => {
    const violations = [...admin, ...coreAndModules].filter(({ source }) =>
      /from\s+['"]react-router-dom['"]/.test(source),
    )

    if (violations.length > 0) {
      throw new Error(
        'Use the in-house admin router instead of react-router-dom:\n' +
          violations.map(({ path }) => `  ${path}`).join('\n'),
      )
    }

    expect(violations).toHaveLength(0)
  })

  it('core and modules do not import the admin router', () => {
    const violations = coreAndModules.filter(({ source }) =>
      /from\s+['"](?:@admin\/lib\/routing|(?:[./]+)admin\/lib\/routing)['"]/.test(source),
    )

    if (violations.length > 0) {
      throw new Error(
        'Core engine and published modules must not depend on admin routing:\n' +
          violations.map(({ path }) => `  ${path}`).join('\n'),
      )
    }

    expect(violations).toHaveLength(0)
  })
})
