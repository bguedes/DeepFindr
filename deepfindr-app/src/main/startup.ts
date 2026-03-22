/**
 * Startup state machine — séquence de démarrage séquentielle (FR-28)
 * Séquence : Docker → LLM Provider (Ollama port 11434 | LM Studio port 1234) → Qdrant (port 6333) → FastAPI (port 8000)
 * L'UI reste bloquée tant que la séquence n'est pas complète
 * LLM : Ollama préféré si les deux sont disponibles, LM Studio en fallback
 */
import { BrowserWindow } from 'electron'
import { isDockerRunning } from './docker'
import { OLLAMA_CONFIG, QDRANT_CONFIG, API_BASE_URL, LM_STUDIO_CONFIG } from '../../lib/constants'

export type StartupPhase =
  | 'initializing'
  | 'checking-docker'
  | 'checking-ollama'
  | 'checking-qdrant'
  | 'checking-fastapi'
  | 'ready'
  | 'error'

export interface StartupStatusEvent {
  phase: StartupPhase
  service?: string
  error?: string
  lmStudioAvailable?: boolean
  fastApiAvailable?: boolean
  activeLlmProvider?: 'ollama' | 'lm-studio'
}

// T1.7 — Helper envoi event Main → Renderer via webContents.send
function sendStartupStatus(
  mainWindow: BrowserWindow,
  phase: StartupPhase,
  options?: {
    service?: string
    error?: string
    lmStudioAvailable?: boolean
    fastApiAvailable?: boolean
    activeLlmProvider?: 'ollama' | 'lm-studio'
  }
): void {
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send('services:startup-status', { phase, ...options })
  }
}

// T1.6 — Retry générique avec backoff fixe
// Architecture : 3 tentatives, delays [1s, 2s, 5s]
export async function checkWithRetry(
  checkFn: () => Promise<boolean>,
  maxAttempts: number = 3,
  delays: number[] = [1000, 2000, 5000]
): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i++) {
    if (await checkFn()) return true
    if (i < maxAttempts - 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, delays[i]))
    }
  }
  return false
}

// Helper interne : fetch avec AbortSignal timeout (Node.js 18+ / Electron 32 LTS)
export async function checkServiceHealth(url: string, timeoutMs: number = 3000): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timeoutId)
    return res.ok
  } catch {
    // ECONNREFUSED, AbortError, etc. → false silencieux
    return false
  }
}

// T1.1 — Vérification Docker via dockerode socket (isDockerRunning depuis docker.ts)
export async function checkDockerHealth(): Promise<boolean> {
  return isDockerRunning()
}

// T1.2 — Vérification Ollama (port 11434)
export async function checkOllamaHealth(): Promise<boolean> {
  return checkServiceHealth(`${OLLAMA_CONFIG.HOST}/`)
}

// T1.3 — Vérification Qdrant (port 6333)
// Note : /health retourne 404 sur Qdrant v1.x — utiliser /healthz (endpoint Kubernetes)
export async function checkQdrantHealth(): Promise<boolean> {
  return checkServiceHealth(`http://${QDRANT_CONFIG.HOST}:${QDRANT_CONFIG.PORT}/healthz`)
}

// T1.4 — Vérification FastAPI (port 8000)
export async function checkFastApiHealth(): Promise<boolean> {
  return checkServiceHealth(`${API_BASE_URL}/health`)
}

// T1.5 — Vérification LM Studio silencieuse (optionnelle, port 1234)
// Pas de retry — ne bloque jamais le démarrage
export async function checkLmStudioSilent(): Promise<boolean> {
  return checkServiceHealth(`${LM_STUDIO_CONFIG.HOST}/v1/models`)
}

// T1.8 — Orchestration complète : Docker → LLM Provider → Qdrant → FastAPI → ready
// LLM Provider : Ollama préféré si les deux sont disponibles, LM Studio en fallback
export async function runHealthCheckSequence(mainWindow: BrowserWindow): Promise<void> {
  sendStartupStatus(mainWindow, 'initializing')

  // 1. Docker (bloquant)
  sendStartupStatus(mainWindow, 'checking-docker', { service: 'Docker' })
  const dockerOk = await checkWithRetry(checkDockerHealth)
  if (!dockerOk) {
    sendStartupStatus(mainWindow, 'error', { service: 'Docker', error: 'startup_error_docker' })
    return
  }

  // 2. LLM Provider — Ollama (port 11434) et LM Studio (port 1234) vérifiés en parallèle
  // Ollama préféré si les deux sont disponibles, LM Studio en fallback
  sendStartupStatus(mainWindow, 'checking-ollama', { service: 'LLM Provider' })
  const [ollamaOk, lmStudioOk] = await Promise.all([
    checkWithRetry(checkOllamaHealth),
    checkLmStudioSilent()
  ])

  if (!ollamaOk && !lmStudioOk) {
    sendStartupStatus(mainWindow, 'error', { service: 'LLM Provider', error: 'startup_error_llm' })
    return
  }

  // LM Studio préféré si disponible (plus paramétrable) — Ollama en fallback
  const activeLlmProvider: 'ollama' | 'lm-studio' = lmStudioOk ? 'lm-studio' : 'ollama'

  // 3. Qdrant (bloquant)
  sendStartupStatus(mainWindow, 'checking-qdrant', { service: 'Qdrant' })
  const qdrantOk = await checkWithRetry(checkQdrantHealth)
  if (!qdrantOk) {
    sendStartupStatus(mainWindow, 'error', { service: 'Qdrant', error: 'startup_error_qdrant' })
    return
  }

  // 4. FastAPI — retry generously: docker:start may still be pulling up the container
  sendStartupStatus(mainWindow, 'checking-fastapi', { service: 'FastAPI' })
  const fastapiOk = await checkWithRetry(checkFastApiHealth, 8, [2000, 3000, 4000, 5000, 5000, 5000, 5000])

  sendStartupStatus(mainWindow, 'ready', {
    lmStudioAvailable: lmStudioOk,
    fastApiAvailable: fastapiOk,
    activeLlmProvider
  })
}
