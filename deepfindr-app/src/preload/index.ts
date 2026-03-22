import { contextBridge, ipcRenderer } from 'electron'

/**
 * SEUL canal de communication Renderer → Main (FR-35, NFR-S3)
 * contextIsolation: true empêche tout accès direct à Node.js depuis le Renderer
 * Toute communication système passe exclusivement par window.api.invoke()
 */
const api = {
  /** Invoke an IPC handler in the Main process and await the response */
  invoke: (channel: string, data?: unknown): Promise<unknown> => {
    return ipcRenderer.invoke(channel, data)
  },

  /** Listen for events pushed from the Main process — returns the wrapper to enable cleanup via off() */
  on: (channel: string, callback: (...args: unknown[]) => void): ((...args: unknown[]) => void) => {
    const wrapper = (_event: Electron.IpcRendererEvent, ...args: unknown[]): void => callback(...args)
    ipcRenderer.on(channel, wrapper)
    return wrapper
  },

  /** Remove a specific listener — pass the wrapper returned by on() */
  off: (channel: string, wrapper: (...args: unknown[]) => void): void => {
    ipcRenderer.removeListener(channel, wrapper)
  },

  /** Remove all listeners for a channel */
  removeAllListeners: (channel: string): void => {
    ipcRenderer.removeAllListeners(channel)
  }
}

contextBridge.exposeInMainWorld('api', api)

// Type declaration is in index.d.ts
