import { ipcRenderer } from 'electron'

// Also works with an already hosted CMS. The site can only open the trusted
// Workspace dialog. Download and installation belong to the local shell.
window.addEventListener('DOMContentLoaded', () => {
  if (!process.isMainFrame) return
  const selector = '[data-testid="settings-modal"] nav[aria-label="Settings sections"]'
  function addEntry(nav: HTMLElement) {
    if (nav.querySelector('[data-workspace-updates]')) return
    const source = nav.querySelector('button[data-accent]:not([aria-current])')
    if (!source) return
    const button = source.cloneNode(true) as HTMLButtonElement
    const label = button.lastElementChild
    if (!label) return
    label.textContent = 'Updates'
    const icon = button.firstElementChild
    if (icon && icon !== label) icon.textContent = '↓'
    button.dataset.workspaceUpdates = ''
    button.dataset.accent = 'mint'
    button.addEventListener('click', (event) => {
      if (event.isTrusted) ipcRenderer.send('desktop:show-updates')
    })
    nav.append(button)
  }
  const addVisible = () => {
    const nav = document.querySelector<HTMLElement>(selector)
    if (nav) addEntry(nav)
  }
  addVisible()
  new MutationObserver((records) => {
    if (!/^\/admin(?:\/|$)/.test(location.pathname)) return
    for (const record of records)
      for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && (node.matches(selector) || node.querySelector(selector))) {
          addVisible()
          return
        }
      }
  }).observe(document.body, { childList: true, subtree: true })
})
