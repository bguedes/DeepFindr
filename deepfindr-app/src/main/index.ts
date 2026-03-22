import { app, ipcMain, BrowserWindow } from 'electron'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'

// Set app name before ready — fixes macOS menu bar showing "Electron" in dev mode
app.name = 'DeepFindr'
import { createMainWindow, createFloatWindow, setIsQuitting } from './windows'
import { registerGlobalShortcuts, unregisterAllShortcuts } from './shortcuts'
import { setupTray, destroyTray } from './tray'
import { stopDockerCompose } from './docker'
import { registerStartupIpc } from './ipc/startup-ipc'
import { registerDockerIpc } from './ipc/docker-ipc'
import { registerSourcesIpcHandlers } from './ipc/sources-ipc'
import { registerChatIpcHandlers } from './ipc/chat-ipc'
import { registerConfigIpcHandlers, getStoredShortcut } from './ipc/config-ipc'
import { registerDialogIpcHandlers } from './ipc/dialog-ipc'
import { registerMcpIpcHandlers } from './ipc/mcp-ipc'
import { registerMcpConfigIpcHandlers } from './ipc/mcp-config-ipc'
import { registerModelsIpcHandlers } from './ipc/models-ipc'
import { registerFloatIpcHandlers } from './ipc/float-ipc'
import { registerWizardIpcHandlers } from './ipc/wizard-ipc'
import { registerBucketsIpcHandlers } from './ipc/buckets-ipc'
import { registerExportIpcHandlers } from './ipc/export-ipc'

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.deepfindr.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Register all IPC handlers before creating windows
  registerDockerIpc(ipcMain)
  registerSourcesIpcHandlers()
  registerChatIpcHandlers()
  registerConfigIpcHandlers()
  registerDialogIpcHandlers()
  registerMcpIpcHandlers()
  registerMcpConfigIpcHandlers()
  registerModelsIpcHandlers()
  registerFloatIpcHandlers()
  registerWizardIpcHandlers()
  registerBucketsIpcHandlers()
  registerExportIpcHandlers()

  // Create windows
  const mainWindow = createMainWindow()
  createFloatWindow()

  // Setup tray (app persists in background)
  setupTray(mainWindow)

  // Register global shortcuts (float window toggle) — lit le raccourci persisté (Story 1.5)
  registerGlobalShortcuts(getStoredShortcut())

  // Register startup health check IPC handler (FR-28)
  // Sequence triggered by Renderer via services:health-check IPC invoke
  registerStartupIpc(ipcMain, mainWindow)

  app.on('activate', () => {
    // On macOS re-create window if dock icon clicked with no windows open
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

// Nettoyage asynchrone avant quitter — arrêt Docker + forcer la sortie
// app.exit(0) évite le blocage dû aux sockets Dockerode encore ouvertes
let quitCleanupDone = false
app.on('before-quit', (event) => {
  if (quitCleanupDone) return  // 2e passage → laisser quitter
  event.preventDefault()
  quitCleanupDone = true
  setIsQuitting(true)
  unregisterAllShortcuts()
  destroyTray()

  // In dev mode, before-quit fires for BOTH user quit AND electron-vite hot-reload restarts.
  // Stopping Docker on hot-reload kills any active indexation task.
  // In dev, leave containers running — developers manage them manually or on OS shutdown.
  // In production, always stop cleanly when the user quits the app.
  const cleanup = is.dev
    ? Promise.resolve()
    : stopDockerCompose().catch(() => {/* ignore errors at shutdown */})
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 4000))
  void Promise.race([cleanup, timeout]).finally(() => {
    // En dev, tuer le processus parent (electron-vite) pour arrêter npm run dev
    // En prod, electron-vite n'existe pas — ne pas envoyer SIGTERM au parent OS
    if (is.dev) {
      try { process.kill(process.ppid, 'SIGTERM') } catch { /* process déjà mort */ }
    }
    app.exit(0)  // Force sortie même si Dockerode a des sockets pendantes
  })
})

// Keep app running when all windows closed (tray icon persists)
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // On non-macOS: quit unless tray mode active
    // Tray handling in tray.ts overrides this for background persistence
    app.quit()
  }
})
