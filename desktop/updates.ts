import { app, shell } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { chmod, copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'

const repository = 'Hubertoink/Instatic'
const releaseList = Type.Array(
  Type.Object({
    tag_name: Type.String(),
    draft: Type.Boolean(),
    prerelease: Type.Boolean(),
    assets: Type.Array(
      Type.Object({
        name: Type.String(),
        size: Type.Number(),
        digest: Type.Optional(Type.Union([Type.String(), Type.Null()])),
      }),
    ),
  }),
)
type Package = {
  version: string
  name: string
  size: number
  digest: string
  url: string
}
export type UpdateState = {
  installed: string
  phase: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'installing' | 'error'
  version?: string
  percent?: number
  message?: string
}
const compare = (a: string, b: string) => {
  const other = b.split('.').map(Number)
  for (const [i, n] of a.split('.').map(Number).entries()) if (n !== other[i]) return n - other[i]
  return 0
}

export async function latestPackage(
  installed: string,
  os: string,
  arch: string,
): Promise<Package | undefined> {
  const platform = os === 'win32' ? 'win' : os === 'darwin' ? 'mac' : 'linux'
  const extension = { win: 'exe', mac: 'dmg', linux: 'AppImage' }[platform]
  let latest = installed
  let asset: Package | undefined
  for (let page = 1; ; page++) {
    const response = await fetch(
      'https://api.github.com/repos/' + repository + '/releases?per_page=100&page=' + page,
      {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(20000),
      },
    )
    if (!response.ok)
      throw Error('GitHub antwortet mit HTTP ' + response.status + '. Bitte später erneut versuchen.')
    const releases: unknown = await response.json()
    if (!Value.Check(releaseList, releases)) throw Error('Die Release-Liste ist ungültig.')
    for (const release of releases) {
      const match = /^desktop-v(\d+\.\d+\.\d+)$/.exec(release.tag_name)
      if (!match || release.draft || release.prerelease || compare(match[1], latest) <= 0) continue
      const version = match[1]
      const name = 'Instatic-Workspace-' + version + '-' + platform + '-' + arch + '.' + extension
      const file = release.assets.find((a) => a.name === name)
      if (!file) continue
      if (!file.digest || !/^sha256:[a-f0-9]{64}$/.test(file.digest) || file.size <= 0)
        throw Error('Die Release-Prüfsumme fehlt.')
      latest = version
      asset = {
        version,
        name,
        size: file.size,
        digest: file.digest.slice(7),
        url: 'https://github.com/' + repository + '/releases/download/' + release.tag_name + '/' + name,
      }
    }
    if (releases.length < 100) return asset
  }
}

export class Updates {
  state: UpdateState = { installed: app.getVersion(), phase: 'idle' }
  private candidate?: Package
  private file?: string
  constructor(private notify: () => void) {}

  private set(phase: UpdateState['phase'], details: Partial<UpdateState> = {}) {
    this.state = {
      installed: app.getVersion(),
      version: this.candidate?.version,
      phase,
      ...details,
    }
    this.notify()
  }

  async run(action: 'check' | 'download' | 'install') {
    if (['checking', 'downloading', 'installing'].includes(this.state.phase)) return
    try {
      if (action === 'check') {
        this.set('checking')
        this.candidate = await latestPackage(app.getVersion(), process.platform, process.arch)
        if (this.file) await rm(this.file, { force: true })
        this.file = undefined
        this.set(this.candidate ? 'available' : 'current')
      } else if (action === 'download' && this.state.phase === 'available' && this.candidate) {
        this.set('downloading', { percent: 0 })
        this.file = await this.download(this.candidate)
        this.set('ready')
      } else if (action === 'install' && this.state.phase === 'ready' && this.file) {
        this.set('installing')
        if (process.platform === 'linux') {
          const image = process.env.APPIMAGE
          if (!image) throw Error('Bitte die App über das installierte AppImage öffnen.')
          const staged = join(dirname(image), '.' + basename(image) + '.' + randomUUID())
          try {
            await copyFile(this.file, staged)
            await chmod(staged, 0o755)
            await rename(staged, image)
          } finally {
            await rm(staged, { force: true })
          }
          app.relaunch({ execPath: image, args: process.argv.slice(1) })
        } else {
          const error = await shell.openPath(this.file)
          if (error) throw Error(error)
        }
        app.quit()
      }
    } catch (error) {
      this.set('error', {
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  private async download(asset: Package) {
    const base = join(app.getPath('temp'), 'instatic-workspace-updates')
    await mkdir(base, { recursive: true })
    const dir = await mkdtemp(join(base, 'release-'))
    const path = join(dir, asset.name)
    try {
      const response = await fetch(asset.url, {
        signal: AbortSignal.timeout(15 * 60 * 1000),
      })
      if (!response.ok || !response.body)
        throw Error('Download fehlgeschlagen (HTTP ' + response.status + ').')
      const hash = createHash('sha256')
      let bytes = 0
      const measure = new Transform({
        transform: (chunk: Buffer, _encoding, done) => {
          bytes += chunk.length
          if (bytes > asset.size) return done(Error('Das Paket ist größer als im Release angegeben.'))
          hash.update(chunk)
          const percent = Math.floor((bytes * 100) / asset.size)
          if (percent !== this.state.percent) this.set('downloading', { percent })
          done(null, chunk)
        },
      })
      await pipeline(
        Readable.from(response.body as AsyncIterable<Uint8Array>),
        measure,
        createWriteStream(path, { flags: 'wx', mode: 0o600 }),
      )
      if (bytes !== asset.size || hash.digest('hex') !== asset.digest)
        throw Error('Die Prüfsumme des Downloads stimmt nicht.')
      return path
    } catch (error) {
      await rm(path, { force: true })
      throw error
    }
  }
}
