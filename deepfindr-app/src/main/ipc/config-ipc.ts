/**
 * Config IPC handlers — persistance des paramètres (Story 1.5 — FR-34, FR-35)
 * Persistance Main Process : JSON dans app.getPath('userData')/deepfindr-config.json
 * Persistance Renderer : zustand/persist → localStorage (useConfigStore — déjà complet)
 */
import { ipcMain, app } from 'electron'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { registerGlobalShortcuts } from '../shortcuts'

interface PersistedConfig {
  globalShortcut?: string
  dockerProfile?: string
  llmProvider?: string
  model?: string
  stalenessThresholdDays?: number   // Seuil alerte fraîcheur sources (Story 2.5, FR-39)
  googleClientId?: string
  googleClientSecret?: string
  googleAccessToken?: string
  googleRefreshToken?: string
  googleTokenExpiry?: string        // Unix ms timestamp as string
}

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space'

function getConfigPath(): string {
  return join(app.getPath('userData'), 'deepfindr-config.json')
}

function readConfig(): PersistedConfig {
  const path = getConfigPath()
  if (!existsSync(path)) return {}
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as PersistedConfig
  } catch {
    return {}
  }
}

function writeConfig(config: PersistedConfig): void {
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf-8')
}

/** Lit le raccourci persisté — appelé par index.ts au démarrage */
export function getStoredShortcut(): string {
  return readConfig().globalShortcut ?? DEFAULT_SHORTCUT
}

/** Expose la config persistée pour les autres modules Main (ex: docker-ipc) */
export function getStoredConfig(): PersistedConfig {
  return readConfig()
}

export function registerConfigIpcHandlers(): void {
  /**
   * config:get — Retourne la config persistée dans userData/deepfindr-config.json
   */
  ipcMain.handle('config:get', async () => {
    try {
      return { success: true, data: readConfig() }
    } catch (error) {
      return {
        success: false,
        error: 'config_read_failed',
        message: error instanceof Error ? error.message : 'Échec lecture configuration'
      }
    }
  })

  /**
   * config:set — Merge et persiste la config dans userData/deepfindr-config.json
   * Payload : { llmProvider?, dockerProfile?, globalShortcut? }
   */
  ipcMain.handle('config:set', async (_event, config: PersistedConfig) => {
    try {
      const existing = readConfig()
      writeConfig({ ...existing, ...config })
      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: 'config_write_failed',
        message: error instanceof Error ? error.message : 'Échec écriture configuration'
      }
    }
  })

  /**
   * shortcut:register — Persiste le raccourci ET le re-enregistre immédiatement.
   * Payload : { shortcut: string }
   */
  ipcMain.handle('shortcut:register', async (_event, { shortcut }: { shortcut: string }) => {
    try {
      // Enregistrer AVANT de persister — ne pas sauvegarder un raccourci invalide
      const registered = registerGlobalShortcuts(shortcut)
      if (!registered) {
        return {
          success: false,
          error: 'shortcut_register_failed',
          message: `Raccourci invalide ou conflit système : ${shortcut}`
        }
      }
      const existing = readConfig()
      writeConfig({ ...existing, globalShortcut: shortcut })
      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: 'shortcut_register_failed',
        message: error instanceof Error ? error.message : 'Échec enregistrement raccourci'
      }
    }
  })
}
