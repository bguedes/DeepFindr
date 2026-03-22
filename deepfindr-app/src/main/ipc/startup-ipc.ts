/**
 * IPC handlers pour la séquence de démarrage (FR-28)
 * Canal : services:health-check → déclenche runHealthCheckSequence
 * Push : Main → Renderer via services:startup-status (window.api.on côté Renderer)
 */
import { IpcMain, BrowserWindow } from 'electron'
import { runHealthCheckSequence } from '../startup'

export function registerStartupIpc(ipcMain: IpcMain, mainWindow: BrowserWindow): void {
  ipcMain.handle('services:health-check', async () => {
    await runHealthCheckSequence(mainWindow)
    return { success: true }
  })
}
