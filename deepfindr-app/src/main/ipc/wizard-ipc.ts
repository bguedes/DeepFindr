/**
 * Wizard IPC handlers — canal 'wizard:*' (Story 6.1)
 * Vérifie les prérequis Docker, Ollama et LM Studio pour le wizard de premier lancement.
 * LLM requis : Ollama (port 11434) OU LM Studio (port 1234) — au moins l'un des deux.
 */
import { ipcMain } from 'electron'
import { isDockerRunning } from '../docker.js'
import { OLLAMA_CONFIG, LM_STUDIO_CONFIG, IPC_CHANNELS } from '../../../lib/constants.js'

export interface PrerequisitesResult {
  docker: boolean
  ollama: boolean
  lmStudio: boolean
}

export function registerWizardIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.WIZARD_CHECK_PREREQUISITES, async (): Promise<PrerequisitesResult> => {
    const [docker, ollama, lmStudio] = await Promise.all([
      isDockerRunning(),
      checkOllama(),
      checkLmStudio(),
    ])
    return { docker, ollama, lmStudio }
  })
}

async function checkOllama(): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 3000)
    const res = await fetch(`${OLLAMA_CONFIG.HOST}/api/tags`, { signal: controller.signal })
    clearTimeout(timeout)
    return res.ok
  } catch {
    return false
  }
}

async function checkLmStudio(): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 3000)
    const res = await fetch(`${LM_STUDIO_CONFIG.HOST}/v1/models`, { signal: controller.signal })
    clearTimeout(timeout)
    return res.ok
  } catch {
    return false
  }
}
