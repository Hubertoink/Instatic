import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import type { LocalSite } from './model'

async function freePort(): Promise<number> {
  const socket = createServer()
  return new Promise((resolve, reject) => {
    socket.once('error', reject)
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address()
      socket.close(() =>
        address && typeof address !== 'string'
          ? resolve(address.port)
          : reject(Error('Kein Port verfügbar.')),
      )
    })
  })
}

export async function makeSite(name: string, parent: string): Promise<LocalSite> {
  const port = await freePort()
  await mkdir(parent, { recursive: true })
  const prefix =
    name
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9-]+/g, '-')
      .slice(0, 48) || 'Site'
  const folder = await mkdtemp(join(parent, prefix + '-'))
  await writeFile(join(folder, '.instance-key'), randomBytes(32).toString('base64'), { mode: 0o600 })
  return { id: randomUUID(), kind: 'local', name, folder, port }
}

type Instance = { child: ChildProcess; token: string; origin: string; ready: Promise<string> }
export class LocalServers {
  private instances = new Map<string, Instance>()
  constructor(private runtime: string) {}

  async open(site: LocalSite): Promise<string> {
    const key = (await readFile(join(site.folder, '.instance-key'), 'utf8')).trim()
    const previous = this.instances.get(site.id)
    if (previous) return previous.ready
    const origin = 'http://127.0.0.1:' + site.port
    const token = randomBytes(32).toString('hex')
    const child = spawn(
      join(this.runtime, process.platform === 'win32' ? 'instatic-server.exe' : 'instatic-server'),
      [],
      {
        cwd: site.folder,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          HOST: '127.0.0.1',
          PORT: String(site.port),
          PUBLIC_ORIGIN: origin,
          NODE_ENV: 'production',
          DATABASE_URL: 'sqlite:' + join(site.folder, 'site.db'),
          UPLOADS_DIR: join(site.folder, 'uploads'),
          STATIC_DIR: join(this.runtime, 'dist'),
          INSTATIC_SECRET_KEY: key,
          INSTATIC_SHUTDOWN_TOKEN: token,
        },
      },
    )
    let lastMessage = ''
    child.stderr.on('data', (data) => {
      lastMessage = String(data).trim().slice(-600)
    })
    const lines = createInterface({ input: child.stdout })
    const ready = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill()
        reject(Error('Zeitüberschreitung beim Start des lokalen CMS.'))
      }, 60000)
      const clear = () => clearTimeout(timer)
      // Wait for this child's bind message. Another listener on the port must never get setup credentials.
      lines.on('line', (line) => {
        if (line === '[server] Listening on http://localhost:' + site.port) {
          clear()
          resolve(origin)
        }
      })
      child.once('error', (error) => {
        clear()
        reject(error)
      })
      child.once('close', () => {
        clear()
        this.instances.delete(site.id)
        if (lastMessage) console.error('[local CMS]', lastMessage)
        reject(
          Error(
            lastMessage.includes('EADDRINUSE')
              ? 'Der lokale Port ' + site.port + ' wird bereits verwendet.'
              : 'Das lokale CMS konnte im Website-Ordner nicht gestartet werden.',
          ),
        )
      })
    })
    this.instances.set(site.id, { child, origin, token, ready })
    return ready
  }

  async stop() {
    await Promise.all(
      [...this.instances.values()].map(async ({ child, token, origin }) => {
        const closed = new Promise<void>((resolve) => child.once('close', () => resolve()))
        try {
          await fetch(origin + '/_instatic/shutdown', {
            method: 'POST',
            headers: { 'x-instatic-shutdown-token': token },
            signal: AbortSignal.timeout(2000),
          })
        } catch {
          /* The process may still be starting. */
        }
        const timer = setTimeout(() => child.kill(), 5500)
        await closed
        clearTimeout(timer)
      }),
    )
  }
}
