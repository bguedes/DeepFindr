import { BrowserWindow, shell, screen, app, dialog } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { API_BASE_URL } from '../../lib/constants'

let mainWindow: BrowserWindow | null = null
let floatWindow: BrowserWindow | null = null
let isQuitting = false

/** Appelé depuis index.ts avant app.exit() pour débloquer le handler close de mainWindow */
export function setIsQuitting(val: boolean): void {
  isQuitting = val
}

export function createMainWindow(): BrowserWindow {
  // Set dock icon on macOS (dev mode shows Electron icon otherwise)
  if (process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(icon)
  }

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform !== 'darwin' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,   // OBLIGATOIRE — security model
      nodeIntegration: false,   // OBLIGATOIRE — no Node in renderer
      sandbox: true             // Additional hardening
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  // Fermeture de la fenêtre → quitter l'app (déclenche before-quit : Docker stop + kill npm run dev)
  // Sur macOS : event.preventDefault() nécessaire sinon la fenêtre est détruite sans déclencher before-quit
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      void (async () => {
        try {
          const res = await fetch(`${API_BASE_URL}/sources`)
          if (res.ok) {
            const sources = (await res.json()) as Array<{ id: string; status: string; name: string }>
            const active = sources.filter((s) => s.status === 'crawling' || s.status === 'ingesting')
            if (active.length > 0) {
              const sourceNames = active.map((s) => `• ${s.name}`).join('\n')
              const { response: choice } = await dialog.showMessageBox(mainWindow!, {
                type: 'warning',
                title: 'Indexing in progress',
                message: `${active.length} source${active.length > 1 ? 's are' : ' is'} currently being indexed.`,
                detail: `${sourceNames}\n\nClosing the app will cancel indexing and delete the incomplete source(s). This cannot be undone.`,
                buttons: ['Cancel indexing & quit', 'Keep running'],
                defaultId: 1,
                cancelId: 1,
              })
              if (choice !== 0) return  // "Keep running" — do not close
              // Delete incomplete sources before quitting
              for (const src of active) {
                try {
                  await fetch(`${API_BASE_URL}/sources/${src.id}`, { method: 'DELETE' })
                } catch { /* ignore — backend may be unresponsive */ }
              }
            }
          }
        } catch { /* backend unreachable — proceed with quit */ }
        app.quit()
      })()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/main-window/index.html`)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/main-window/index.html'))
  }

  return mainWindow
}

export function createFloatWindow(): BrowserWindow {
  floatWindow = new BrowserWindow({
    width: 480,
    height: 320,
    show: false,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,   // OBLIGATOIRE
      nodeIntegration: false,   // OBLIGATOIRE
      sandbox: true
    }
  })

  // Exclude from screen sharing (Teams/Zoom) — best-effort (FR-16)
  floatWindow.setContentProtection(true)

  // Position in bottom-right corner of primary display (AC1)
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  floatWindow.setPosition(width - 480 - 20, height - 320 - 40)

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    floatWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/float-window/index.html`)
  } else {
    floatWindow.loadFile(join(__dirname, '../renderer/float-window/index.html'))
  }

  return floatWindow
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function getFloatWindow(): BrowserWindow | null {
  return floatWindow
}

export function toggleFloatWindow(): void {
  if (!floatWindow) return
  if (floatWindow.isVisible()) {
    floatWindow.hide()
  } else {
    floatWindow.show()
    floatWindow.focus()
  }
}
