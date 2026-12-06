import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopApi, Snapshot } from './model'

const api: DesktopApi = {
  run: (action, data) => ipcRenderer.invoke('workspace:run', action, data),
  listen(listener) {
    const receive = (_event: Electron.IpcRendererEvent, state: Snapshot) => listener(state)
    ipcRenderer.on('workspace:state', receive)
    return () => {
      ipcRenderer.off('workspace:state', receive)
    }
  },
  onError(listener) {
    const receive = (_event: Electron.IpcRendererEvent, text: string) => listener(text)
    ipcRenderer.on('workspace:error', receive)
    return () => {
      ipcRenderer.off('workspace:error', receive)
    }
  },
}
contextBridge.exposeInMainWorld('workspace', api)
