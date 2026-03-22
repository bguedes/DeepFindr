/**
 * Tests IPC — mcp-ipc.ts (Story 5.1)
 * Valide : mcp:spawn (nominal, idempotent, token manquant, apiUrl fallback)
 *         et mcp:stop (kill, not_running, isStopping, SIGKILL escalation)
 * Pattern : vi.doMock + vi.resetModules() + import dynamique pour isoler le module stateful
 *           vi.useFakeTimers() pour éviter la fuite du setTimeout SIGKILL
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Capture des handlers enregistrés — partagé entre tous les tests
const handlers: Record<string, (event: unknown, ...args: unknown[]) => Promise<unknown>> = {}

// Fake ChildProcess — kill() simule le vrai comportement (killed=true après kill())
const mockProcess = {
  pid: 42,
  killed: false,
  kill: vi.fn().mockImplementation(() => { mockProcess.killed = true }),
  on: vi.fn(),
  once: vi.fn(),
  stderr: { on: vi.fn() },
  stdout: { on: vi.fn() },
}

describe('registerMcpIpcHandlers', () => {
  beforeEach(() => {
    // Fake timers avant tout — évite la fuite du setTimeout SIGKILL (5s)
    vi.useFakeTimers()
    // Réinitialise le registre des modules → mcpProcess = null dans le prochain import
    vi.resetModules()
    Object.keys(handlers).forEach((k) => delete handlers[k])
    mockProcess.killed = false
    mockProcess.pid = 42
    vi.clearAllMocks()
    // Restaure l'implémentation de kill après clearAllMocks (clearAllMocks ne touche pas mockImplementation)
    mockProcess.kill.mockImplementation(() => { mockProcess.killed = true })

    // Re-déclare les mocks après resetModules (vi.doMock n'est pas hoisted)
    vi.doMock('electron', () => ({
      ipcMain: {
        handle: vi.fn((channel: string, handler: (...args: unknown[]) => Promise<unknown>) => {
          handlers[channel] = handler
        }),
      },
      app: {
        getAppPath: vi.fn().mockReturnValue('/fake/app'),
      },
    }))

    vi.doMock('path', () => ({
      join: vi.fn((...parts: string[]) => parts.filter(Boolean).join('/')),
    }))

    vi.doMock('child_process', () => ({
      spawn: vi.fn().mockReturnValue(mockProcess),
    }))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('T8.1a — enregistre les handlers mcp:spawn et mcp:stop', async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    registerMcpIpcHandlers()

    expect(handlers['mcp:spawn']).toBeDefined()
    expect(handlers['mcp:stop']).toBeDefined()
  })

  it('T8.1b — mcp:spawn lance node dist/server.js avec DEEPFINDR_TOKEN et DEEPFINDR_API_URL, retourne { success: true, pid }', async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    const { spawn } = await import('child_process')
    registerMcpIpcHandlers()

    const result = (await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.pid).toBe(42)
    expect(spawn).toHaveBeenCalledWith(
      'node',
      expect.arrayContaining([expect.stringContaining('server.js')]),
      expect.objectContaining({
        env: expect.objectContaining({
          DEEPFINDR_TOKEN: 'my-token',
          DEEPFINDR_API_URL: 'http://localhost:8000',
        }),
      })
    )
  })

  it("T8.1c — mcp:spawn retourne { success: false, error: 'missing_token' } si token vide", async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    const { spawn } = await import('child_process')
    registerMcpIpcHandlers()

    const result = (await handlers['mcp:spawn']({}, '', 'http://localhost:8000')) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('missing_token')
    expect(spawn).not.toHaveBeenCalled()
  })

  it('T8.1d — mcp:spawn est idempotent si process en cours, retourne already_running sans nouveau spawn', async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    const { spawn } = await import('child_process')
    registerMcpIpcHandlers()

    // Premier spawn
    await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')
    // Deuxième spawn — process still alive (killed=false)
    const result = (await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.message).toBe('already_running')
    expect(spawn).toHaveBeenCalledTimes(1)
  })

  it("T8.1e — mcp:spawn utilise DEEPFINDR_API_URL='http://localhost:8000' par défaut si apiUrl est vide", async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    const { spawn } = await import('child_process')
    registerMcpIpcHandlers()

    await handlers['mcp:spawn']({}, 'my-token', '')

    expect(spawn).toHaveBeenCalledWith(
      'node',
      expect.any(Array),
      expect.objectContaining({
        env: expect.objectContaining({ DEEPFINDR_API_URL: 'http://localhost:8000' }),
      })
    )
  })

  it('T8.2a — mcp:stop envoie SIGTERM et retourne { success: true }', async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    registerMcpIpcHandlers()

    await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')
    mockProcess.killed = false // reset — kill() will set it to true in the stop handler
    const result = (await handlers['mcp:stop']({})) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(mockProcess.kill).toHaveBeenCalledWith('SIGTERM')
  })

  it('T8.2b — mcp:stop retourne { success: true, message: "not_running" } si aucun process', async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    registerMcpIpcHandlers()

    const result = (await handlers['mcp:stop']({})) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.message).toBe('not_running')
  })

  it("T8.2c — mcp:spawn bloqué après mcp:stop (killed=true + isStopping=true jusqu'à exit)", async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    const { spawn } = await import('child_process')
    registerMcpIpcHandlers()

    // Spawn puis stop — kill() met killed=true ET isStopping=true
    await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')
    mockProcess.killed = false // reset avant stop pour que le guard laisse passer
    await handlers['mcp:stop']({})

    // Un second spawn doit être bloqué (killed=true OU isStopping=true)
    const result = (await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')) as Record<string, unknown>

    expect(result.message).toBe('already_running')
    expect(spawn).toHaveBeenCalledTimes(1) // Pas de second spawn
  })

  it('T8.2d — mcp:stop escalade en SIGKILL après 5s si le process ne répond pas à SIGTERM', async () => {
    const { registerMcpIpcHandlers } = await import('../ipc/mcp-ipc')
    registerMcpIpcHandlers()

    await handlers['mcp:spawn']({}, 'my-token', 'http://localhost:8000')
    // Simuler un process qui NE répond PAS à SIGTERM (killed reste false après kill)
    mockProcess.kill.mockImplementation(() => { /* ne change pas killed */ })
    mockProcess.killed = false

    await handlers['mcp:stop']({})

    // Avant les 5s : un seul SIGTERM envoyé
    expect(mockProcess.kill).toHaveBeenCalledTimes(1)
    expect(mockProcess.kill).toHaveBeenCalledWith('SIGTERM')

    // Avancer le temps de 5s → SIGKILL déclenché
    vi.advanceTimersByTime(5_000)

    expect(mockProcess.kill).toHaveBeenCalledTimes(2)
    expect(mockProcess.kill).toHaveBeenLastCalledWith('SIGKILL')
  })
})
