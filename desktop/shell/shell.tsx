import React, { useEffect, useRef, useState } from 'react'
import '../../src/styles/globals.css'
import { Button } from '@ui/components/Button'
import { Input } from '@ui/components/Input'
import { PixelBackground } from './PixelBackground'
import logo from '../../public/favicon.svg?inline'
import type { Action, DesktopApi, Snapshot } from '../model'
import { MIN_PASSWORD_LENGTH } from '../../src/core/utils/passwordPolicy'
import css from './shell.module.css'

declare global {
  interface Window {
    workspace: DesktopApi
  }
}

import { DashboardSolidIcon } from 'pixel-art-icons/icons/dashboard-solid'
import { ArrowLeftIcon } from 'pixel-art-icons/icons/arrow-left'
import { ArrowRightIcon } from 'pixel-art-icons/icons/arrow-right'
import { ReloadIcon } from 'pixel-art-icons/icons/reload'
import { PlusIcon } from 'pixel-art-icons/icons/plus'
import { CloseIcon } from 'pixel-art-icons/icons/close'
import { MonitorSolidIcon } from 'pixel-art-icons/icons/monitor-solid'
import { GlobeSolidIcon } from 'pixel-art-icons/icons/globe-solid'
import { Grid2x22SolidIcon } from 'pixel-art-icons/icons/grid-2x2-2-solid'
import { ChevronRightIcon } from 'pixel-art-icons/icons/chevron-right'

const icons = {
  home: DashboardSolidIcon,
  back: ArrowLeftIcon,
  next: ArrowRightIcon,
  reload: ReloadIcon,
  plus: PlusIcon,
  close: CloseIcon,
  local: MonitorSolidIcon,
  remote: GlobeSolidIcon,
  library: Grid2x22SolidIcon,
  arrow: ChevronRightIcon,
}
function Icon({ name, size = 16 }: { name: keyof typeof icons; size?: number }) {
  const Glyph = icons[name]
  return <Glyph size={size} />
}
function SavedSites({
  sites,
  run,
}: {
  sites: Snapshot['sites']
  run: (action: 'open' | 'remove', data: { id: string }) => Promise<boolean>
}) {
  const [choosing, setChoosing] = useState(false)
  const [selected, setSelected] = useState<Snapshot['sites'][number]>()
  const [saving, setSaving] = useState(false)
  const confirm = useRef<HTMLDialogElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selected) confirm.current?.showModal()
    else confirm.current?.close()
  }, [selected])

  async function remove() {
    if (!selected || saving) return
    setSaving(true)
    const ok = await run('remove', { id: selected.id })
    setSaving(false)
    setSelected(undefined)
    if (ok) {
      confirm.current?.close()
      setChoosing(false)
      toggle.current?.focus()
    }
  }

  return (
    <>
      <div className={css.savedHeading}>
        <h2>Gespeicherte Websites</h2>
        {sites.length > 0 && (
          <Button
            ref={toggle}
            variant="ghost"
            size="sm"
            tone={choosing ? 'default' : 'danger'}
            aria-pressed={choosing}
            onClick={() => setChoosing(!choosing)}
          >
            {choosing ? 'Abbrechen' : 'Entfernen'}
          </Button>
        )}
      </div>
      {sites.length === 0 ? (
        <p className={css.empty}>Hier erscheinen deine lokalen und verbundenen Websites.</p>
      ) : (
        <>
          {choosing && (
            <p className={css.selectionHint}>
              Wähle die Website aus, die du aus der Liste entfernen möchtest.
            </p>
          )}
          <div className={css.list} data-removing={choosing}>
            {sites.map((site) => (
              <Button
                variant="ghost"
                key={site.id}
                onClick={() => (choosing ? setSelected(site) : void run('open', { id: site.id }))}
              >
                <Icon name={site.kind} />
                <div>
                  <strong>{site.name}</strong>
                  <small>{site.kind === 'local' ? site.folder : site.origin}</small>
                </div>
                <Icon name={choosing ? 'close' : 'arrow'} />
              </Button>
            ))}
          </div>
        </>
      )}
      <dialog
        ref={confirm}
        className={css.modal}
        aria-labelledby="remove-title"
        aria-describedby="remove-details"
        onCancel={(event) => {
          event.preventDefault()
          if (!saving) setSelected(undefined)
        }}
      >
        <div className={css.heading}>
          <h2 id="remove-title">Website aus der Liste entfernen?</h2>
        </div>
        {selected && (
          <div id="remove-details" className={css.removeDetails}>
            <strong>{selected.name}</strong>
            <p>{selected.kind === 'local' ? selected.folder : selected.origin}</p>
            <p>
              {selected.kind === 'local'
                ? 'Die Projektdateien bleiben auf diesem Computer.'
                : 'Die Website bleibt online.'}
            </p>
          </div>
        )}
        <footer>
          <Button variant="ghost" autoFocus disabled={saving} onClick={() => setSelected(undefined)}>
            Abbrechen
          </Button>
          <Button variant="destructive" busy={saving} onClick={() => void remove()}>
            Entfernen
          </Button>
        </footer>
      </dialog>
    </>
  )
}
export function Shell() {
  const [state, setState] = useState<Snapshot>({
    sites: [],
    tabs: [],
    active: '',
    folder: '',
    updatesOpen: false,
    update: { installed: '', phase: 'idle' },
    mac: false,
  })
  const updatesDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (state.updatesOpen) updatesDialog.current?.showModal()
    else updatesDialog.current?.close()
  }, [state.updatesOpen])
  const [mode, setMode] = useState<'local' | 'remote'>('local')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const modal = useRef<HTMLDialogElement>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  useEffect(() => {
    if (dialogOpen) modal.current?.showModal()
    else modal.current?.close()
  }, [dialogOpen])
  useEffect(() => {
    const off = window.workspace.listen(setState)
    const stop = window.workspace.onError(setError)
    void window.workspace
      .run('state')
      .then(setState)
      .catch((e) => setError(String(e)))
    return () => {
      off()
      stop()
    }
  }, [])
  const active = state.tabs.find((tab) => tab.id === state.active)
  async function run(action: Action, data?: Record<string, string>) {
    setError('')
    try {
      setState(await window.workspace.run(action, data))
      return true
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method .*?Error: /, ''),
      )
      return false
    }
  }
  async function setup(which: 'local' | 'remote') {
    await run('home')
    setMode(which)
    setDialogOpen(true)
  }
  function tabButton(name: keyof typeof icons, label: string, onClick: () => void, disabled = false) {
    return (
      <Button
        variant="ghost"
        type="button"
        className={css.icon}
        title={label}
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
      >
        <Icon name={name} />
      </Button>
    )
  }
  if (location.hash === '#updates') {
    return (
      <dialog
        ref={updatesDialog}
        className={`${css.modal} ${css.updateDialog}`}
        aria-labelledby="updates-title"
        onCancel={(event) => {
          event.preventDefault()
          void run('updates-close')
        }}
      >
        <div className={css.heading}>
          <h2 id="updates-title">Workspace-Updates</h2>
          {tabButton('close', 'Updates schließen', () => void run('updates-close'))}
        </div>
        <section className={css.updateBody}>
          <p>
            Installierte Version <strong>{state.update.installed}</strong>
          </p>
          <div role="status">
            {
              {
                idle: '',
                checking: 'Suche nach Updates …',
                current: 'Du verwendest die aktuelle Version.',
                available: 'Version ' + state.update.version + ' ist verfügbar.',
                downloading: 'Update wird geladen … ' + state.update.percent + ' %',
                ready: state.mac
                  ? 'Download geprüft. Öffne das Disk-Image und ziehe die App in „Programme“.'
                  : 'Download geprüft. Das Update ist bereit zur Installation.',
                installing: 'Die Installation wird gestartet …',
                error: state.update.message,
              }[state.update.phase]
            }
          </div>
        </section>
        <footer>
          {['idle', 'error', 'current'].includes(state.update.phase) && (
            <Button variant="primary" onClick={() => void run('updates-check')}>
              Nach Updates suchen
            </Button>
          )}
          {state.update.phase === 'available' && (
            <Button variant="primary" onClick={() => void run('updates-download')}>
              Update herunterladen
            </Button>
          )}
          {state.update.phase === 'ready' && (
            <Button variant="primary" onClick={() => void run('updates-install')}>
              {state.mac ? 'Disk-Image öffnen' : 'Update installieren'}
            </Button>
          )}
        </footer>
      </dialog>
    )
  }
  return (
    <div className={css.app}>
      <header className={css.bar} data-mac={state.mac}>
        {tabButton('home', 'Meine Websites', () => void run('home'))}
        {tabButton('back', 'Zurück', () => void run('back'), !active?.back)}
        {tabButton('next', 'Vorwärts', () => void run('forward'), !active?.forward)}
        {tabButton('reload', 'Neu laden', () => void run('reload'), !active)}
        {tabButton('local', 'Website in neuem Vorschau-Tab öffnen', () => void run('preview'), !active)}
        <div className={css.tabs}>
          {state.tabs.map((t) => (
            <div key={t.id} className={css.tab} data-active={t.id === state.active}>
              <Button variant="ghost" onClick={() => void run('activate', { id: t.id })} title={t.url}>
                {t.title}
              </Button>
              {tabButton('close', 'Tab schließen: ' + t.title, () => void run('close', { id: t.id }))}
            </div>
          ))}
        </div>
        {tabButton('plus', 'Neue Website oder Verbindung', () => void setup('local'))}
      </header>
      {!active && (
        <div className={css.layout}>
          <aside>
            <div className={css.brand}>
              <img src={logo} alt="" width={20} height={20} />
              <span>Instatic Workspace</span>
            </div>
            <Button variant="secondary" shape="pill" fullWidth onClick={() => void setup('local')}>
              <Icon name="plus" />
              Neue Website
            </Button>
            <div className={css.sidebarItem}>
              <Icon name="library" />
              Meine Websites <span>{state.sites.length}</span>
            </div>
          </aside>
          <div className={css.sitePane}>
            <PixelBackground className={css.pixelField} />
            <main>
              <div className={css.content}>
                <h1>Meine Websites</h1>
                <div className={css.choices}>
                  <Button variant="ghost" onClick={() => void setup('local')}>
                    <Icon name="local" size={20} />
                    <strong>Lokale Website erstellen</strong>
                    <small>Auf diesem Computer bearbeiten.</small>
                    <i>
                      <Icon name="arrow" />
                    </i>
                  </Button>
                  <Button variant="ghost" onClick={() => void setup('remote')}>
                    <Icon name="remote" size={20} />
                    <strong>Website verbinden</strong>
                    <small>Mit URL und Instatic-Konto öffnen.</small>
                    <i>
                      <Icon name="arrow" />
                    </i>
                  </Button>
                </div>
                <SavedSites sites={state.sites} run={run} />
                {error && (
                  <p className={css.error} role="alert">
                    {error}
                  </p>
                )}
              </div>
            </main>
          </div>
        </div>
      )}

      <dialog
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault()
          else setDialogOpen(false)
        }}
        className={css.modal}
      >
        <form
          key={mode}
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const data = Object.fromEntries(
              [...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]),
            )
            setBusy(true)
            const ok = await run(mode === 'local' ? 'create' : 'connect', data)
            setBusy(false)
            if (ok) setDialogOpen(false)
          }}
        >
          <div className={css.heading}>
            <h2>Neue Website</h2>
            {tabButton('close', 'Dialog schließen', () => setDialogOpen(false), busy)}
          </div>
          <div className={css.switcher}>
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              aria-pressed={mode === 'local'}
              onClick={() => {
                setMode('local')
                setError('')
              }}
            >
              <Icon name="local" />
              Auf diesem Computer
            </Button>
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              aria-pressed={mode === 'remote'}
              onClick={() => {
                setMode('remote')
                setError('')
              }}
            >
              <Icon name="remote" />
              Per URL verbinden
            </Button>
          </div>
          <fieldset disabled={busy}>
            {mode === 'local' ? (
              <>
                <label>
                  Website-Name
                  <Input name="name" required maxLength={100} placeholder="Meine Website" autoFocus />
                </label>
                <div className={css.folder}>
                  <span>Speicherort</span>
                  <span title={state.folder}>{state.folder}</span>
                  <Button variant="ghost" type="button" onClick={() => void run('folder')}>
                    Ändern …
                  </Button>
                </div>
                <h3>Dein Admin-Konto</h3>
                <label>
                  E-Mail
                  <Input type="email" name="email" autoComplete="email" required />
                </label>
                <label>
                  Passwort
                  <Input
                    type="password"
                    name="password"
                    minLength={MIN_PASSWORD_LENGTH}
                    placeholder={'Mindestens ' + MIN_PASSWORD_LENGTH + ' Zeichen'}
                    autoComplete="new-password"
                    required
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Website-URL
                  <Input name="url" required placeholder="https://deine-website.de" autoFocus />
                </label>
                <p>Du meldest dich anschließend direkt bei deiner Instatic-Website an.</p>
              </>
            )}
          </fieldset>
          {error && (
            <p className={css.error} role="alert">
              {error}
            </p>
          )}
          <footer>
            <Button variant="ghost" type="button" disabled={busy} onClick={() => setDialogOpen(false)}>
              Abbrechen
            </Button>
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? 'Wird geöffnet …' : mode === 'local' ? 'Website erstellen' : 'Verbinden'}
            </Button>
          </footer>
        </form>
      </dialog>
    </div>
  )
}
