import { build } from 'vite'
import { join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import sharp from 'sharp'

const root = import.meta.dir
await mkdir(join(root, 'out'), { recursive: true })
await sharp(join(root, '../public/favicon.svg')).resize(512, 512).png().toFile(join(root, 'out/icon.png'))
for (const entry of ['main', 'preload', 'site-preload']) {
  const result = await Bun.build({
    entrypoints: [join(root, entry + '.ts')],
    outdir: join(root, 'out'),
    naming: entry + '.cjs',
    target: 'node',
    format: 'cjs',
    external: ['electron'],
  })
  if (!result.success) throw new AggregateError(result.logs, 'Desktop-Build fehlgeschlagen.')
}
await build({
  configFile: false,
  resolve: { alias: { '@ui': join(root, '../src/ui') } },
  root: join(root, 'shell'),
  base: './',
  build: { outDir: join(root, 'out/shell'), emptyOutDir: true },
})
const platform = process.platform === 'win32' ? 'windows' : process.platform
const pkg = await Bun.file(join(root, '../package.json')).json()
const name = 'instatic-server-' + pkg.version + '-' + platform + '-' + process.arch
const artifacts = join(root, '../.tmp/server-artifacts')
const archive = join(artifacts, name + '.tar.gz')
if (!existsSync(archive))
  throw Error(
    'CMS-Artefakt fehlt. Im Repository zuerst bun run build und bun run release:server-artifacts ' +
      platform +
      '-' +
      process.arch +
      ' ausführen.',
  )
const checksums = await readFile(join(artifacts, 'instatic-server-' + pkg.version + '-checksums.txt'), 'utf8')
const sum = new Bun.CryptoHasher('sha256').update(await Bun.file(archive).arrayBuffer()).digest('hex')
if (!checksums.split(/\r?\n/).includes(sum + '  ' + name + '.tar.gz'))
  throw Error('CMS-Prüfsumme stimmt nicht.')
const runtime = join(root, 'runtime')
const stamp = join(runtime, '.archive-sha256')
if (
  !existsSync(stamp) ||
  (await readFile(stamp, 'utf8')) !== sum ||
  !existsSync(join(runtime, 'dist/index.html'))
) {
  await mkdir(runtime, { recursive: true })
  const tar = Bun.spawnSync(['tar', '-xzf', archive, '--strip-components', '1', '-C', runtime])
  if (tar.exitCode !== 0) throw Error(tar.stderr.toString())
  await writeFile(stamp, sum)
}
