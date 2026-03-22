/**
 * Dialog IPC handlers — accès filesystem via dialogs natifs OS (FR-01, NFR-S5)
 * SEUL canal légal pour accéder au filesystem depuis le Renderer
 * Implémentation complète : Story 2.1 (drag & drop + file picker)
 */
import { ipcMain, dialog } from 'electron'

export function registerDialogIpcHandlers(): void {
  ipcMain.handle('dialog:open-file', async (_event, options?: Electron.OpenDialogOptions) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions: ['pdf', 'docx', 'pptx', 'md'] },
        { name: 'All Files', extensions: ['*'] }
      ],
      ...options
    })

    if (result.canceled) {
      return { success: true, data: { canceled: true, filePaths: [] } }
    }

    return { success: true, data: { canceled: false, filePaths: result.filePaths } }
  })
}
