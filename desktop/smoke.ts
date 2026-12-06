// Exercise a disposable profile and a real fork server. Both stay under the OS temp folder.
import { _electron as electron, expect } from '@playwright/test'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

const scratch = await mkdtemp(join(tmpdir(), 'instatic-workspace-'))
const sites = join(scratch, 'sites')
await mkdir(sites)
const packaged = process.env.DESKTOP_TEST_EXE
const executablePath =
  packaged ||
  join(
    import.meta.dir,
    'node_modules/electron/dist',
    process.platform === 'win32'
      ? 'electron.exe'
      : process.platform === 'darwin'
        ? 'Electron.app/Contents/MacOS/Electron'
        : 'electron',
  )
function launch() {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  return electron.launch({
    executablePath,
    env,
    args: [...(packaged ? [] : [import.meta.dir]), '--user-data-dir=' + join(scratch, 'profile')],
    timeout: 60000,
  })
}
const password = randomBytes(20).toString('hex')
const email = 'owner@example.invalid'
let app = await launch()
try {
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: 'Meine Websites' })).toBeVisible()
  // Exercise the trusted update flow with a disposable package. Never launch its installer.
  await app.evaluate(({ app }) => {
    const originalFetch = globalThis.fetch
    const platform = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux'
    const ext = { win: 'exe', mac: 'dmg', linux: 'AppImage' }[platform]
    const version = '999.0.0'
    const arch = platform === 'linux' && process.arch === 'x64' ? 'x86_64' : process.arch
    const name =
      process.env.DESKTOP_TEST_RELEASE_ASSET?.replace(app.getVersion(), version) ??
      'Instatic-Workspace-' + version + '-' + platform + '-' + arch + '.' + ext
    let checks = 0
    globalThis.fetch = (async (input, init) => {
      const url = String(input)
      if (url.startsWith('https://api.github.com/repos/Hubertoink/Instatic/releases?')) {
        checks++
        const assets = [
          {
            name,
            size: 3,
            digest: 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
          },
        ]
        return Response.json([
          {
            tag_name: 'desktop-v' + (checks === 1 ? app.getVersion() : version),
            draft: false,
            prerelease: false,
            assets,
          },
        ])
      }
      if (url.endsWith('/' + name)) return new Response(checks === 2 ? 'bad' : 'abc')
      return originalFetch(input, init)
    }) as typeof fetch
  })
  await expect(page.getByRole('button', { name: 'Einstellungen · Updates' })).toHaveCount(0)
  const field = page.locator('canvas[aria-hidden="true"]')
  const pixels = () => field.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const firstFrame = await pixels()
  await expect.poll(async () => (await pixels()) !== firstFrame).toBe(true)
  // Idle animation changes brightness only. A pointer wave puts ink in an empty
  // column between grid cells, then releases every pixel back onto the lattice.
  await page.mouse.move(2, 2)
  const inkColumns = () =>
    field.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
      const columns = new Array<boolean>(width).fill(false)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 4) columns[x] = true
        }
      }
      return columns
    })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  const stillFrame = await pixels()
  await page.waitForTimeout(150)
  if ((await pixels()) !== stillFrame) throw Error('Pixel Field muss bei reduzierter Bewegung stillstehen.')
  const restingColumns = await inkColumns()
  const boundsField = await field.boundingBox()
  if (!boundsField || !restingColumns.includes(false)) throw Error('Pixelraster fehlt.')
  const target = {
    x: boundsField.x + boundsField.width / 2,
    y: boundsField.y + boundsField.height / 2,
  }
  await page.mouse.move(target.x, target.y)
  await page.waitForTimeout(100)
  if ((await pixels()) !== stillFrame) throw Error('Hover muss reduzierte Bewegung respektieren.')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.mouse.move(target.x + 10, target.y)
  const displaced = async () => (await inkColumns()).some((ink, x) => ink && !restingColumns[x])
  await expect.poll(displaced, { intervals: [40] }).toBe(true)
  await expect.poll(displaced, { timeout: 5000 }).toBe(false)
  const shots = process.env.DESKTOP_TEST_SCREENSHOTS
  if (shots) await page.screenshot({ path: join(shots, 'desktop-workspace.png') })
  await page.getByRole('button', { name: 'Lokale Website erstellen' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  const bounds = await page.getByRole('dialog').boundingBox()
  if (!bounds || bounds.x < 1 || bounds.y < 1)
    throw Error('Einrichtungsdialog muss im Fenster zentriert sein.')
  if (shots) await page.screenshot({ path: join(shots, 'desktop-setup.png') })
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folder],
    })
  }, sites)
  await page.getByRole('button', { name: 'Ändern' }).click()
  await page.getByLabel('Website-Name').fill('Desktop-Test')
  await page.getByLabel('E-Mail').fill(email)
  await page.getByLabel('Passwort').fill(password)
  await page.getByRole('button', { name: 'Website erstellen', exact: true }).click()
  const state = () => page.evaluate(() => window.workspace.run('state'))
  await expect.poll(async () => (await state()).active, { timeout: 75000 }).not.toBe('')
  await expect(field).toHaveCount(0)
  const site = (await state()).sites[0]
  if (site.kind !== 'local') throw Error('Lokale Website fehlt.')
  const origin = 'http://127.0.0.1:' + site.port
  const loggedIn = () =>
    app.evaluate(
      async ({ session }, { id, origin }) => {
        const response = await session
          .fromPartition('persist:site-' + id)
          .fetch(origin + '/admin/api/cms/pages')
        return response.status
      },
      { id: site.id, origin },
    )
  await expect.poll(loggedIn).toBe(200)
  await expect
    .poll(() =>
      app.evaluate(async ({ webContents, session }, id) => {
        const wc = webContents
          .getAllWebContents()
          .find((w) => w.session === session.fromPartition('persist:site-' + id))
        return wc?.executeJavaScript(`(() => {
      const button = document.querySelector('[data-testid="toolbar-settings-btn"]')
      if (!button) return false
      button.click()
      return true
    })()`)
      }, site.id),
    )
    .toBe(true)
  await expect
    .poll(() =>
      app.evaluate(async ({ webContents, session }, id) => {
        const wc = webContents
          .getAllWebContents()
          .find((w) => w.session === session.fromPartition('persist:site-' + id))
        if (!wc) return false
        const point = await wc.executeJavaScript(`(() => {
      const button = document.querySelector('[data-workspace-updates]')
      if (!button) return null
      const r = button.getBoundingClientRect()
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
    })()`)
        if (!point) return false
        wc.focus()
        wc.sendInputEvent({
          type: 'mouseDown',
          button: 'left',
          clickCount: 1,
          ...point,
        })
        wc.sendInputEvent({
          type: 'mouseUp',
          button: 'left',
          clickCount: 1,
          ...point,
        })
        return true
      }, site.id),
    )
    .toBe(true)
  await expect
    .poll(() =>
      app
        .context()
        .pages()
        .some((p) => p.url().endsWith('#updates')),
    )
    .toBe(true)
  const overlay = app
    .context()
    .pages()
    .find((p) => p.url().endsWith('#updates'))!
  const updateDialog = overlay.getByRole('dialog', { name: 'Workspace-Updates' })
  await expect(updateDialog).toBeVisible()
  const originalTab = (await state()).tabs[0].id
  expect((await state()).active).toBe(originalTab)
  expect(
    await app.evaluate(({ BrowserWindow, WebContentsView }) => {
      const layers = BrowserWindow.getAllWindows()[0].contentView.children.filter(
        (child): child is Electron.WebContentsView => child instanceof WebContentsView,
      )
      return layers.slice(-2).map((view) => view.webContents.getURL())
    }),
  ).toEqual([expect.stringContaining(origin + '/admin'), expect.stringMatching(/#updates$/)])
  await updateDialog.getByText('Nach Updates suchen').click()
  await expect(updateDialog.getByRole('status')).toContainText('aktuelle Version')
  await updateDialog.getByText('Nach Updates suchen').click()
  await updateDialog.getByText('Update herunterladen').click()
  await expect(updateDialog.getByRole('status')).toContainText('Prüfsumme')
  await updateDialog.getByText('Nach Updates suchen').click()
  await updateDialog.getByText('Update herunterladen').click()
  await expect(updateDialog.getByRole('status')).toContainText('Download geprüft')
  await app.evaluate(({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL().endsWith('#updates'))!
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
  })
  await expect.poll(async () => (await state()).updatesOpen).toBe(false)
  expect((await state()).active).toBe(originalTab)
  expect(
    await app.evaluate(async ({ webContents, session }, id) => {
      const wc = webContents
        .getAllWebContents()
        .find((w) => w.session === session.fromPartition('persist:site-' + id))
      return wc?.executeJavaScript(
        'Boolean(document.querySelector("[data-testid=settings-modal] [data-workspace-updates]"))',
      )
    }, site.id),
  ).toBe(true)
  await page.getByRole('button', { name: 'Website in neuem Vorschau-Tab öffnen' }).click()
  await expect.poll(async () => (await state()).tabs.length).toBe(2)
  await page.getByRole('button', { name: 'Meine Websites', exact: true }).click()
  await page.getByRole('button', { name: 'Website verbinden' }).click()
  await page.getByLabel('Website-URL').fill(origin)
  await page.getByRole('button', { name: 'Verbinden', exact: true }).click()
  await expect.poll(async () => (await state()).sites.length).toBe(2)
  const remote = (await state()).sites.find((s) => s.kind === 'remote')!
  // The remote connection has a fresh login, even though its origin equals the local editor's origin.
  await expect
    .poll(() =>
      app.evaluate(
        async ({ session }, { id, origin }) =>
          (await session.fromPartition('persist:site-' + id).fetch(origin + '/admin/api/cms/pages')).status,
        { id: remote.id, origin },
      ),
    )
    .toBe(401)
  await expect
    .poll(() =>
      app.evaluate(async ({ session, webContents }, id) => {
        const wc = webContents
          .getAllWebContents()
          .find((w) => w.session === session.fromPartition('persist:site-' + id))
        return wc?.executeJavaScript('Boolean(document.querySelector("input[type=password]"))')
      }, remote.id),
    )
    .toBe(true)
  await app.evaluate(
    async ({ session, webContents }, { id, email, password }) => {
      const wc = webContents
        .getAllWebContents()
        .find((w) => w.session === session.fromPartition('persist:site-' + id))!
      await wc.executeJavaScript('document.querySelector("input[type=email]").focus()')
      await wc.insertText(email)
      await wc.executeJavaScript('document.querySelector("input[type=password]").focus()')
      await wc.insertText(password)
      await wc.executeJavaScript('document.querySelector("button[type=submit]").click()')
    },
    { id: remote.id, email, password },
  )
  await expect
    .poll(() =>
      app.evaluate(
        async ({ session }, { id, origin }) =>
          (await session.fromPartition('persist:site-' + id).fetch(origin + '/admin/api/cms/pages')).status,
        { id: remote.id, origin },
      ),
    )
    .toBe(200)
  await app.close()
  await expect
    .poll(async () => {
      try {
        return (await fetch(origin + '/health', { signal: AbortSignal.timeout(900) })).ok
      } catch {
        return false
      }
    })
    .toBe(false)
  app = await launch()
  const next = await app.firstWindow()
  await next.getByRole('button', { name: /Desktop-Test/ }).click()
  await expect
    .poll(
      () =>
        fetch(origin + '/admin/api/cms/setup/status')
          .then((r) => r.json())
          .catch(() => null),
      { timeout: 60000 },
    )
    .toMatchObject({ needsSetup: false })
  await next.getByRole('button', { name: 'Meine Websites', exact: true }).click()
  const removeToggle = next.getByRole('button', { name: 'Entfernen', exact: true })
  const prompt = next.getByRole('dialog', { name: 'Website aus der Liste entfernen?' })
  await removeToggle.click()
  const remoteRow = next.getByRole('button', { name: new RegExp(remote.name.replaceAll('.', '\\.')) })
  await remoteRow.click()
  await expect(prompt).toContainText(origin)
  await prompt.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(remoteRow).toBeVisible()
  expect((await next.evaluate(() => window.workspace.run('state'))).active).toBe('')
  await remoteRow.click()
  await prompt.getByRole('button', { name: 'Entfernen' }).click()
  await expect(remoteRow).toHaveCount(0)
  await expect(next.getByRole('main').getByRole('button', { name: /Desktop-Test/ })).toBeVisible()
  await app.close()
  app = await launch()
  const reopened = await app.firstWindow()
  await expect(reopened.getByRole('button', { name: /Desktop-Test/ })).toBeVisible()
  const remaining = await reopened.evaluate(() => window.workspace.run('state'))
  expect(remaining.sites.map((s) => s.id)).toEqual([site.id])
  await reopened.getByRole('button', { name: 'Entfernen', exact: true }).click()
  await reopened.getByRole('button', { name: /Desktop-Test/ }).click()
  const localPrompt = reopened.getByRole('dialog', { name: 'Website aus der Liste entfernen?' })
  await expect(localPrompt).toContainText(site.folder)
  await localPrompt.getByRole('button', { name: 'Entfernen' }).click()
  await expect(reopened.getByText('Hier erscheinen deine lokalen und verbundenen Websites.')).toBeVisible()
  expect(await Bun.file(join(site.folder, 'site.db')).exists()).toBe(true)
  console.log('Passed: local setup and login, preview tab, isolated URL login, shutdown and reopen.')
} finally {
  await app.close()
}
