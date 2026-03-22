/**
 * Docker IPC handlers — canal 'docker:*'
 * Format de réponse obligatoire : { success: boolean, data?: unknown, error?: string, message?: string }
 */
import { IpcMain } from 'electron'
import {
  isDockerRunning,
  startDockerCompose,
  stopDockerCompose,
  getServiceStatus,
  restartContainer,
  DockerProfile
} from '../docker'
import { detectHardwareProfile } from '../hardware'
import { checkServiceHealth } from '../startup'
import { OLLAMA_CONFIG } from '../../../lib/constants'
import { getStoredConfig } from './config-ipc'

/** Containers autorisés pour docker:restart — défense en profondeur côté Main */
const ALLOWED_RESTART_CONTAINERS = ['deepfindr-qdrant', 'deepfindr-backend'] as const
type AllowedContainer = typeof ALLOWED_RESTART_CONTAINERS[number]

export function registerDockerIpc(ipcMain: IpcMain): void {
  /**
   * docker:start — Lance Docker Compose avec le profil matériel sélectionné.
   * Payload : { profile: 'mps' | 'cuda' | 'cpu' }
   */
  ipcMain.handle('docker:start', async (
    _event,
    { profile, llmProvider = 'ollama', force = false }: { profile: DockerProfile; llmProvider?: 'ollama' | 'lm-studio'; force?: boolean }
  ) => {
    try {
      const config = getStoredConfig()
      await startDockerCompose(profile, llmProvider, force, config.model ?? '')
      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: 'docker_start_failed',
        message: error instanceof Error ? error.message : 'Échec démarrage Docker'
      }
    }
  })

  /**
   * docker:stop — Arrête Docker Compose.
   */
  ipcMain.handle('docker:stop', async () => {
    try {
      await stopDockerCompose()
      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: 'docker_stop_failed',
        message: error instanceof Error ? error.message : 'Échec arrêt Docker'
      }
    }
  })

  /**
   * docker:status — Retourne le statut de Docker + Ollama + services Qdrant et backend.
   */
  ipcMain.handle('docker:status', async () => {
    try {
      const docker = await isDockerRunning()
      const ollama = await checkServiceHealth(`${OLLAMA_CONFIG.HOST}/`)
      const qdrant = await getServiceStatus('deepfindr-qdrant')
      const backend = await getServiceStatus('deepfindr-backend')
      return {
        success: true,
        data: {
          docker,
          ollama,
          qdrant: qdrant === 'running',
          backend: backend === 'running'
        }
      }
    } catch (error) {
      return {
        success: false,
        error: 'docker_status_failed',
        message: error instanceof Error ? error.message : 'Échec lecture statut Docker'
      }
    }
  })

  /**
   * docker:restart — Redémarre un container Docker arrêté.
   * Payload : { containerName: string }
   * Containers valides : 'deepfindr-qdrant', 'deepfindr-backend'
   */
  ipcMain.handle('docker:restart', async (_event, { containerName }: { containerName: string }) => {
    if (!(ALLOWED_RESTART_CONTAINERS as readonly string[]).includes(containerName)) {
      return {
        success: false,
        error: 'docker_restart_denied',
        message: `Container non autorisé : ${containerName}`
      }
    }
    try {
      await restartContainer(containerName as AllowedContainer)
      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: 'docker_restart_failed',
        message: error instanceof Error ? error.message : 'Échec redémarrage container'
      }
    }
  })

  /**
   * docker:detect-hardware — Détecte le profil matériel optimal.
   * Retourne toujours { success: true, data: { profile } } — fallback 'cpu' si erreur.
   */
  ipcMain.handle('docker:detect-hardware', async () => {
    try {
      const profile = await detectHardwareProfile()
      return { success: true, data: { profile } }
    } catch {
      // Fallback safe — CPU est toujours supporté
      return { success: true, data: { profile: 'cpu' } }
    }
  })
}

