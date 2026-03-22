/**
 * IPC handler float window — float:hide (Story 4.1 — AC3)
 * Permet au renderer float-window de masquer la fenêtre via IPC
 */
import { ipcMain } from 'electron'
import { getFloatWindow } from '../windows.js'

export function registerFloatIpcHandlers(): void {
  ipcMain.handle('float:hide', () => {
    getFloatWindow()?.hide()
    return { success: true }
  })
}
