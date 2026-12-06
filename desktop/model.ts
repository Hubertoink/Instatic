import { Type, type Static } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const shared = {
  id: Type.String({ pattern: '^[a-f0-9-]{36}$' }),
  name: Type.String({ minLength: 1 }),
}
const SiteSchema = Type.Union([
  Type.Object({
    ...shared,
    kind: Type.Literal('remote'),
    origin: Type.String(),
  }),
  Type.Object({
    ...shared,
    kind: Type.Literal('local'),
    folder: Type.String(),
    port: Type.Integer({ minimum: 1024, maximum: 65535 }),
  }),
])
export type Site = Static<typeof SiteSchema>
export type LocalSite = Extract<Site, { kind: 'local' }>
export type Tab = {
  id: string
  siteId: string
  title: string
  url: string
  back: boolean
  forward: boolean
}
export type Snapshot = {
  sites: Site[]
  tabs: Tab[]
  active: string
  folder: string
  updatesOpen: boolean
  update: import('./updates').UpdateState
  mac: boolean
}
export type Action =
  | 'state'
  | 'folder'
  | 'connect'
  | 'create'
  | 'open'
  | 'remove'
  | 'preview'
  | 'home'
  | 'activate'
  | 'close'
  | 'back'
  | 'forward'
  | 'reload'
  | 'updates-close'
  | 'updates-check'
  | 'updates-download'
  | 'updates-install'
export type DesktopApi = {
  run(action: Action, data?: Record<string, string>): Promise<Snapshot>
  listen(listener: (state: Snapshot) => void): () => void
  onError(listener: (text: string) => void): () => void
}

export function siteOrigin(input: string): string {
  const value = input.trim()
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : 'https://' + value)
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (
    url.username ||
    url.password ||
    !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
  ) {
    throw Error('Bitte eine HTTPS-Adresse oder eine lokale HTTP-Adresse eingeben.')
  }
  return url.origin
}

export function library(directory: string) {
  mkdirSync(directory, { recursive: true })
  const file = join(directory, 'sites.json')
  let sites: Site[] = []
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!Value.Check(Type.Array(SiteSchema), data)) throw Error('Ungültige Site-Liste.')
    sites = data
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
  }
  function save(next: Site[]) {
    const temp = file + '.' + randomUUID() + '.tmp'
    writeFileSync(temp, JSON.stringify(next, null, 2), { mode: 0o600 })
    renameSync(temp, file)
    sites = next
  }

  return {
    get sites() {
      return sites
    },
    add(site: Site) {
      save([...sites, site])
    },
    remove(id: string) {
      if (sites.some((site) => site.id === id)) save(sites.filter((site) => site.id !== id))
    },
  }
}
