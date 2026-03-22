/**
 * Models IPC handler — liste les modèles LLM disponibles (Story 3.4, FR-20)
 * Interroge directement Ollama ou LM Studio selon le provider demandé.
 * Ne passe PAS par le backend FastAPI pour éviter les problèmes de config stale.
 */
import { ipcMain } from 'electron'
import { IPC_CHANNELS, OLLAMA_CONFIG, LM_STUDIO_CONFIG } from '../../../lib/constants'

export function registerModelsIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.MODELS_LIST, async (_event, payload?: { provider?: string }) => {
    const provider = payload?.provider ?? 'ollama'
    try {
      if (provider === 'lm-studio') {
        const response = await fetch(`${LM_STUDIO_CONFIG.HOST}/v1/models`)
        const data = await response.json() as { data?: { id: string }[] }
        const models = (data.data ?? []).map((m) => m.id)
        return { success: true, data: { models, provider: 'lm-studio' } }
      } else {
        const response = await fetch(`${OLLAMA_CONFIG.HOST}/api/tags`)
        const data = await response.json() as { models?: { name: string }[] }
        const models = (data.models ?? []).map((m) => m.name)
        return { success: true, data: { models, provider: 'ollama' } }
      }
    } catch (err) {
      return {
        success: false,
        data: { models: [], provider },
        error: err instanceof Error ? err.message : 'Erreur réseau',
      }
    }
  })
}
