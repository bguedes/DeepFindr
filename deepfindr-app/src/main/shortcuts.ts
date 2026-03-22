/**
 * Global shortcuts — Electron Main Process ONLY
 * JAMAIS dans le Renderer (contextIsolation interdit l'accès à globalShortcut)
 * Implémentation complète : Story 1.5 (raccourci configurable depuis settings)
 */
import { globalShortcut } from 'electron'
import log from 'electron-log'
import { toggleFloatWindow } from './windows'

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space'

export function registerGlobalShortcuts(shortcut: string = DEFAULT_SHORTCUT): boolean {
  // Unregister previous shortcut before registering new one
  unregisterAllShortcuts()

  const registered = globalShortcut.register(shortcut, () => {
    toggleFloatWindow()
  })

  if (!registered) {
    log.error(`[shortcuts] Failed to register shortcut: ${shortcut}`)
  }

  return registered
}

export function unregisterAllShortcuts(): void {
  globalShortcut.unregisterAll()
}
