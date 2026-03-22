/**
 * System tray — app persists in background when main window closed
 * Implémentation complète : Story 4.1
 */
import { Tray, Menu, nativeImage, BrowserWindow, app } from 'electron'
import { join } from 'path'

let tray: Tray | null = null

export function setupTray(mainWindow: BrowserWindow): void {
  const iconPath = join(__dirname, '../../resources/icon.png')
  tray = new Tray(nativeImage.createFromPath(iconPath))
  tray.setToolTip('DeepFindr')
  tray.on('click', () => {
    mainWindow.show()
    mainWindow.focus()
  })
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Afficher DeepFindr', click: () => { mainWindow.show(); mainWindow.focus() } },
    { type: 'separator' },
    { label: 'Quitter', click: () => app.quit() },
  ]))
}

export function destroyTray(): void {
  if (tray) {
    tray.destroy()
    tray = null
  }
}
