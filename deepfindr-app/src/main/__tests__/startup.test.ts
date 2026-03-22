/**
 * Tests unitaires — startup.ts (Story 1.3)
 * Valide la séquence de healthcheck séquentielle et les events envoyés à mainWindow
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock electron
vi.mock('electron', () => ({
  BrowserWindow: vi.fn()
}))

// Mock docker.ts
vi.mock('../docker', () => ({
  isDockerRunning: vi.fn()
}))

// Mock constants
vi.mock('../../../lib/constants', () => ({
  OLLAMA_CONFIG: { HOST: 'http://localhost:11434' },
  QDRANT_CONFIG: { HOST: '127.0.0.1', PORT: 6333 },
  API_BASE_URL: 'http://localhost:8000',
  LM_STUDIO_CONFIG: { HOST: 'http://localhost:1234' }
}))

import { isDockerRunning } from '../docker'
import {
  checkWithRetry,
  checkServiceHealth,
  checkDockerHealth,
  checkOllamaHealth,
  checkQdrantHealth,
  checkFastApiHealth,
  checkLmStudioSilent,
  runHealthCheckSequence
} from '../startup'

const mockIsDockerRunning = vi.mocked(isDockerRunning)

// Helper : crée un mainWindow mock
function createMockWindow(): { webContents: { send: ReturnType<typeof vi.fn>; isDestroyed?: () => boolean }; isDestroyed: ReturnType<typeof vi.fn> } {
  const mockSend = vi.fn()
  return {
    webContents: { send: mockSend },
    isDestroyed: vi.fn().mockReturnValue(false)
  }
}

// Helper : mock fetch pour une URL donnée
function mockFetchOk(): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
}

function mockFetchFail(): void {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
}

describe('checkWithRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('T1.6 — retourne true si la première tentative réussit', async () => {
    const checkFn = vi.fn().mockResolvedValue(true)
    const result = await checkWithRetry(checkFn, 3, [100, 200, 500])
    expect(result).toBe(true)
    expect(checkFn).toHaveBeenCalledTimes(1)
  })

  it('T1.6 — retourne true si la deuxième tentative réussit', async () => {
    const checkFn = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const promise = checkWithRetry(checkFn, 3, [100, 200, 500])
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result).toBe(true)
    expect(checkFn).toHaveBeenCalledTimes(2)
  })

  it('T1.6 — retourne false si toutes les tentatives échouent', async () => {
    const checkFn = vi.fn().mockResolvedValue(false)
    const promise = checkWithRetry(checkFn, 3, [100, 200, 500])
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result).toBe(false)
    expect(checkFn).toHaveBeenCalledTimes(3)
  })
})

describe('checkServiceHealth', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('T1.2 — retourne true si fetch répond ok', async () => {
    mockFetchOk()
    const result = await checkServiceHealth('http://localhost:11434/')
    expect(result).toBe(true)
  })

  it('T1.2 — retourne false si fetch échoue (ECONNREFUSED)', async () => {
    mockFetchFail()
    const result = await checkServiceHealth('http://localhost:11434/')
    expect(result).toBe(false)
  })

  it('T1.2 — retourne false si la réponse n\'est pas ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    const result = await checkServiceHealth('http://localhost:8000/health')
    expect(result).toBe(false)
  })

  it('T1.2 — AbortController annule après le timeout', async () => {
    const abortError = new Error('AbortError')
    abortError.name = 'AbortError'
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortError))
    const result = await checkServiceHealth('http://localhost:11434/', 100)
    expect(result).toBe(false)
  })
})

describe('checkDockerHealth', () => {
  it('T1.1 — délègue à isDockerRunning', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    const result = await checkDockerHealth()
    expect(result).toBe(true)
    expect(mockIsDockerRunning).toHaveBeenCalled()
  })

  it('T1.1 — retourne false si Docker non disponible', async () => {
    mockIsDockerRunning.mockResolvedValue(false)
    const result = await checkDockerHealth()
    expect(result).toBe(false)
  })
})

describe('checkOllamaHealth', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('T1.2 — retourne true si Ollama répond sur http://localhost:11434/', async () => {
    mockFetchOk()
    const result = await checkOllamaHealth()
    expect(result).toBe(true)
    const fetchMock = vi.mocked(fetch)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('11434'),
      expect.any(Object)
    )
  })
})

describe('checkQdrantHealth', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('T1.3 — retourne true si Qdrant répond sur http://localhost:6333/health', async () => {
    mockFetchOk()
    const result = await checkQdrantHealth()
    expect(result).toBe(true)
    const fetchMock = vi.mocked(fetch)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('6333'),
      expect.any(Object)
    )
  })
})

describe('checkFastApiHealth', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('T1.4 — retourne true si FastAPI répond sur http://localhost:8000/health', async () => {
    mockFetchOk()
    const result = await checkFastApiHealth()
    expect(result).toBe(true)
    const fetchMock = vi.mocked(fetch)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('8000'),
      expect.any(Object)
    )
  })
})

describe('checkLmStudioSilent', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('T1.5 — retourne true si LM Studio répond', async () => {
    mockFetchOk()
    const result = await checkLmStudioSilent()
    expect(result).toBe(true)
  })

  it('T1.5 — retourne false silencieusement si LM Studio absent', async () => {
    mockFetchFail()
    const result = await checkLmStudioSilent()
    expect(result).toBe(false)
  })
})

// T5.1 — Vérifier les phases et les events envoyés à mainWindow
describe('runHealthCheckSequence — séquence complète', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('T5.1 — envoie les 5 phases en ordre si tous services ok', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    mockFetchOk()
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const sentPhases = mockWindow.webContents.send.mock.calls.map((call) => call[1].phase)
    expect(sentPhases).toContain('initializing')
    expect(sentPhases).toContain('checking-docker')
    expect(sentPhases).toContain('checking-ollama')
    expect(sentPhases).toContain('checking-qdrant')
    expect(sentPhases).toContain('checking-fastapi')
    expect(sentPhases).toContain('ready')
  })

  it('T5.1 — la phase \'ready\' inclut lmStudioAvailable', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    mockFetchOk()
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const readyCall = mockWindow.webContents.send.mock.calls.find((c) => c[1].phase === 'ready')
    expect(readyCall).toBeDefined()
    expect(readyCall![1]).toHaveProperty('lmStudioAvailable')
  })

  // T5.2 — Erreur bloquante Ollama (3 tentatives épuisées → phase 'error')
  it('T5.2 — envoie phase error si Docker ok mais Ollama absent après 3 tentatives', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    // fetch réussit pour tout SAUF port 11434 (Ollama)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('11434')) {
          return Promise.reject(new Error('ECONNREFUSED'))
        }
        return Promise.resolve({ ok: true })
      })
    )
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const sentPhases = mockWindow.webContents.send.mock.calls.map((call) => call[1].phase)
    expect(sentPhases).toContain('error')
    expect(sentPhases).not.toContain('ready')

    // Message d'erreur doit mentionner Ollama et le lien
    const errorCall = mockWindow.webContents.send.mock.calls.find((c) => c[1].phase === 'error')
    expect(errorCall![1].error).toContain('Ollama')
    expect(errorCall![1].error).toContain('ollama.ai')
  })

  it('T5.2 — envoie phase error si Docker non disponible après 3 tentatives', async () => {
    mockIsDockerRunning.mockResolvedValue(false)
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const errorCall = mockWindow.webContents.send.mock.calls.find((c) => c[1].phase === 'error')
    expect(errorCall).toBeDefined()
    expect(errorCall![1].service).toBe('Docker')
  })

  // T5.3 — LM Studio silencieux : réussite ou échec ne bloque pas la séquence
  it('T5.3 — séquence réussit même si LM Studio absent (silencieux)', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('1234')) {
          return Promise.reject(new Error('ECONNREFUSED')) // LM Studio absent
        }
        return Promise.resolve({ ok: true })
      })
    )
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const sentPhases = mockWindow.webContents.send.mock.calls.map((call) => call[1].phase)
    expect(sentPhases).toContain('ready')

    const readyCall = mockWindow.webContents.send.mock.calls.find((c) => c[1].phase === 'ready')
    expect(readyCall![1].lmStudioAvailable).toBe(false)
  })

  it('T5.3 — séquence réussit et lmStudioAvailable=true si LM Studio présent', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    mockFetchOk()
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const readyCall = mockWindow.webContents.send.mock.calls.find((c) => c[1].phase === 'ready')
    expect(readyCall![1].lmStudioAvailable).toBe(true)
  })

  // M3 — FastAPI failure → séquence atteint 'ready' avec fastApiAvailable=false (Epic 1)
  it('M3 — séquence atteint ready avec fastApiAvailable=false si FastAPI absent', async () => {
    mockIsDockerRunning.mockResolvedValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('8000')) {
          return Promise.reject(new Error('ECONNREFUSED')) // FastAPI absent
        }
        return Promise.resolve({ ok: true })
      })
    )
    const mockWindow = createMockWindow()

    const promise = runHealthCheckSequence(mockWindow as unknown as import('electron').BrowserWindow)
    await vi.runAllTimersAsync()
    await promise

    const sentPhases = mockWindow.webContents.send.mock.calls.map((call) => call[1].phase)
    expect(sentPhases).toContain('ready')
    expect(sentPhases).not.toContain('error')

    const readyCall = mockWindow.webContents.send.mock.calls.find((c) => c[1].phase === 'ready')
    expect(readyCall![1].fastApiAvailable).toBe(false)
  })
})
