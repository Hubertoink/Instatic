import { app, BrowserWindow, WebContentsView, dialog, ipcMain, Menu, session, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { library, siteOrigin, type Site, type Tab, type Snapshot } from './model'
import { LocalServers, makeSite } from './local'

import { Updates } from './updates'

const updates = new Updates(notify)
let updateView: WebContentsView | undefined

function closeUpdates() {
  const view = updateView
  if (!view) return
  updateView = undefined
  if (!win.isDestroyed()) win.contentView.removeChildView(view)
  if (!view.webContents.isDestroyed()) view.webContents.close()
  const siteContents = tabs.get(active)?.view.webContents
  if (!win.isDestroyed() && siteContents && !siteContents.isDestroyed()) siteContents.focus()
  notify()
}

async function openUpdates() {
  if (updateView) return
  const view = new WebContentsView({
    webPreferences: {
      preload: join(output, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  updateView = view
  view.setBackgroundColor('#00000000')
  const wc = view.webContents
  wc.on('will-navigate', (event) => event.preventDefault())
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('render-process-gone', () => {
    if (updateView === view) closeUpdates()
  })
  try {
    await wc.loadURL(updatePage)
    if (updateView !== view) return
    const [width, height] = win.getContentSize()
    view.setBounds({ x: 0, y: 0, width, height })
    win.contentView.addChildView(view)
    wc.focus()
    notify()
  } catch (error) {
    if (updateView === view) {
      closeUpdates()
      void dialog.showMessageBox(win, {
        type: 'error',
        message: 'Der Update-Dialog konnte nicht geöffnet werden.',
        detail: String(error),
      })
    }
  }
}

const barHeight = 34
const output = join(app.getAppPath(), 'out')
const shellPage = pathToFileURL(join(output, 'shell', 'index.html')).href
const updatePage = shellPage + '#updates'
const servers = new LocalServers(
  app.isPackaged ? join(process.resourcesPath, 'cms') : join(app.getAppPath(), 'runtime'),
)
const tabs = new Map<string, { site: Site; origin: string; view: WebContentsView }>()
let store: ReturnType<typeof library>
let win: BrowserWindow
let active = ''
let parentFolder: string
let creating = false

function snapshot(): Snapshot {
  const entries: Tab[] = Array.from(tabs, ([id, { site, view, origin }]) => {
    const wc = view.webContents
    const url = wc.getURL() || origin + '/admin'
    const title = new URL(url).pathname.startsWith('/admin') ? site.name : site.name + ' · Vorschau'
    return {
      id,
      siteId: site.id,
      title,
      url,
      back: wc.navigationHistory.canGoBack(),
      forward: wc.navigationHistory.canGoForward(),
    }
  })
  return {
    sites: store.sites,
    tabs: entries,
    active,
    folder: parentFolder,
    updatesOpen: Boolean(updateView),
    update: updates.state,
    mac: process.platform === 'darwin',
  }
}
function notify() {
  if (win.isDestroyed()) return
  const state = snapshot()
  win.webContents.send('workspace:state', state)
  updateView?.webContents.send('workspace:state', state)
}
function select(id: string) {
  closeUpdates()
  const old = tabs.get(active)
  if (old) win.contentView.removeChildView(old.view)
  const tab = tabs.get(id)
  active = tab ? id : ''
  if (tab) {
    win.contentView.addChildView(tab.view)
    const [width, height] = win.getContentSize()
    tab.view.setBounds({
      x: 0,
      y: barHeight,
      width,
      height: Math.max(1, height - barHeight),
    })
    tab.view.webContents.focus()
  } else win.webContents.focus()
  notify()
}

function close(id: string) {
  const tab = tabs.get(id)
  if (!tab) return
  if (id === active) select([...tabs.keys()].filter((key) => key !== id).at(-1) || '')
  tabs.delete(id)
  tab.view.webContents.close()
  notify()
}
function siteSession(site: Site) {
  const partition = session.fromPartition('persist:site-' + site.id)
  partition.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  return partition
}
async function tabFor(site: Site, origin: string, url: string) {
  const id = randomUUID()
  const view = new WebContentsView({
    webPreferences: {
      session: siteSession(site),
      preload: join(output, 'site-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  tabs.set(id, { site, origin, view })
  const wc = view.webContents
  const allowed = (next: string) => {
    try {
      return new URL(next).origin === origin
    } catch {
      return false
    }
  }
  async function external(url: string) {
    if (!/^https?:\/\//i.test(url)) return
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      message: 'Link im Standardbrowser öffnen?',
      detail: url,
      buttons: ['Abbrechen', 'Öffnen'],
      defaultId: 0,
      cancelId: 0,
    })
    if (response === 1) await shell.openExternal(url)
  }
  wc.on('will-navigate', (event) => {
    if (!allowed(event.url)) {
      event.preventDefault()
      void external(event.url)
    }
  })
  wc.on('will-redirect', (event) => {
    if (event.isMainFrame && !allowed(event.url)) event.preventDefault()
  })
  wc.setWindowOpenHandler(({ url }) => {
    if (allowed(url)) void tabFor(site, origin, url).catch(report)
    else void external(url)
    return { action: 'deny' }
  })
  wc.on('did-navigate', () => {
    if (active === id) closeUpdates()
    notify()
  })
  wc.on('did-navigate-in-page', notify)
  wc.on('render-process-gone', () => {
    close(id)
    report(Error('Der Site-Tab wurde beendet. Die Website kann erneut geöffnet werden.'))
  })
  select(id)
  try {
    await wc.loadURL(url)
  } catch (error) {
    if (!tabs.has(id) || (error instanceof Error && error.message.includes('ERR_ABORTED'))) return
    close(id)
    throw Error('Website konnte nicht geladen werden: ' + origin, {
      cause: error,
    })
  }
}
function report(error: unknown) {
  select('')
  win.webContents.send('workspace:error', error instanceof Error ? error.message : String(error))
}
async function open(site: Site) {
  const existing = [...tabs].find(([, t]) => t.site.id === site.id)
  if (existing) {
    select(existing[0])
    return
  }
  const origin = site.kind === 'local' ? await servers.open(site) : site.origin
  await tabFor(site, origin, origin + '/admin')
}
async function connect(raw: string) {
  const origin = siteOrigin(raw)
  const previous = store.sites.find((s) => s.kind === 'remote' && s.origin === origin)
  if (previous) return open(previous)
  const status = await session.defaultSession.fetch(origin + '/admin/api/cms/setup/status', {
    credentials: 'omit',
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
  })
  if (!status.ok || !Value.Check(Type.Object({ needsSetup: Type.Boolean() }), await status.json()))
    throw Error('An dieser Adresse antwortet kein Instatic-CMS.')
  const site: Site = {
    id: randomUUID(),
    kind: 'remote',
    name: new URL(origin).host,
    origin,
  }
  store.add(site)
  await open(site)
}
async function create(data: Record<string, string>) {
  if (creating) throw Error('Eine Website wird bereits angelegt.')
  const name = data.name?.trim()
  if (!name || !data.email || !data.password) throw Error('Website-Name, E-Mail und Passwort ausfüllen.')
  creating = true
  try {
    const site = await makeSite(name, parentFolder)
    // Keep an incomplete setup reopenable, even if the CMS exits midway through the first launch.
    store.add(site)
    const origin = await servers.open(site)
    const settings = {
      method: 'POST',
      redirect: 'error' as const,
      headers: { 'Content-Type': 'application/json', Origin: origin },
    }
    const response = await fetch(origin + '/admin/api/cms/setup', {
      ...settings,
      body: JSON.stringify({
        siteName: name,
        email: data.email,
        password: data.password,
      }),
    })
    if (!response.ok)
      throw Error('Die Website wurde angelegt. Bitte die Einrichtung beim Öffnen abschließen.')
    await siteSession(site).fetch(origin + '/admin/api/cms/login', {
      ...settings,
      credentials: 'include',
      body: JSON.stringify({ email: data.email, password: data.password }),
    })
    await open(site)
  } finally {
    creating = false
    notify()
  }
}

async function start() {
  store = library(app.getPath('userData'))
  parentFolder = join(app.getPath('documents'), 'Instatic Sites')
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 840,
    minHeight: 580,
    title: 'Instatic Workspace',
    backgroundColor: '#000000',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      height: barHeight,
      color: '#000000',
      symbolColor: '#ededed',
    },
    trafficLightPosition: { x: 14, y: 17 },
    webPreferences: {
      preload: join(output, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.on('resize', () => {
    const [width, height] = win.getContentSize()
    updateView?.setBounds({ x: 0, y: 0, width, height })
    if (active) {
      tabs.get(active)?.view.setBounds({
        x: 0,
        y: barHeight,
        width,
        height: height - barHeight,
      })
    }
  })
  ipcMain.on('desktop:show-updates', (event) => {
    const tab = tabs.get(active)
    if (!tab || event.sender !== tab.view.webContents || event.senderFrame !== event.sender.mainFrame) return
    const location = new URL(event.senderFrame.url)
    if (location.origin === tab.origin && /^\/admin(?:\/|$)/.test(location.pathname)) void openUpdates()
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  ipcMain.handle('workspace:run', async (event, action: unknown, payload: unknown = {}) => {
    const isOverlay = event.sender === updateView?.webContents && event.senderFrame?.url === updatePage
    const isShell = event.sender === win.webContents && event.senderFrame?.url === shellPage
    if ((!isOverlay && !isShell) || event.senderFrame !== event.sender.mainFrame)
      throw Error('Unbekannter Absender.')
    const updateAction = ['updates-check', 'updates-download', 'updates-install', 'updates-close'].includes(
      String(action),
    )
    if (action !== 'state' && (isOverlay !== updateAction || (isShell && updateView)))
      throw Error('Ungültige Aktion.')
    if (!Value.Check(Type.Record(Type.String(), Type.String()), payload)) throw Error('Ungültige Eingabe.')
    const selected = tabs.get(active)?.view.webContents
    switch (action) {
      case 'updates-close':
        closeUpdates()
        break
      case 'updates-check':
      case 'updates-download':
      case 'updates-install':
        await updates.run(
          action === 'updates-check' ? 'check' : action === 'updates-download' ? 'download' : 'install',
        )
        break
      case 'state':
        break
      case 'folder': {
        const result = await dialog.showOpenDialog(win, {
          properties: ['openDirectory', 'createDirectory'],
        })
        if (!result.canceled) parentFolder = result.filePaths[0]
        break
      }
      case 'connect':
        await connect(payload.url)
        break
      case 'create':
        await create(payload)
        break
      case 'remove':
        store.remove(payload.id)
        break
      case 'open': {
        const site = store.sites.find((s) => s.id === payload.id)
        if (site) await open(site)
        break
      }
      case 'preview': {
        const tab = tabs.get(active)
        if (tab) await tabFor(tab.site, tab.origin, tab.origin + '/')
        break
      }
      case 'home':
        select('')
        break
      case 'activate':
        select(payload.id)
        break
      case 'close':
        close(payload.id)
        break
      case 'back':
        if (selected?.navigationHistory.canGoBack()) selected.navigationHistory.goBack()
        break
      case 'forward':
        if (selected?.navigationHistory.canGoForward()) selected.navigationHistory.goForward()
        break
      case 'reload':
        selected?.reload()
        break
      default:
        throw Error('Unbekannte Aktion.')
    }
    return snapshot()
  })
  await win.loadURL(shellPage)
}
let stopping = false
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (event) => {
    if (stopping) return
    event.preventDefault()
    stopping = true
    closeUpdates()
    for (const { view } of tabs.values()) if (!view.webContents.isDestroyed()) view.webContents.close()
    tabs.clear()
    void servers.stop().finally(() => app.quit())
  })
  void app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox('Instatic Workspace', String(error))
      app.quit()
    })
}
