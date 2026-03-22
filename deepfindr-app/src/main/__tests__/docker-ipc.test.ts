/**
 * Tests IPC — docker-ipc.ts (Story 1.2)
 * Valide que les handlers IPC sont enregistrés et retournent le bon format
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock des modules dépendants
vi.mock('../docker', () => ({
  startDockerCompose: vi.fn(),
  stopDockerCompose: vi.fn(),
  getServiceStatus: vi.fn(),
  isDockerRunning: vi.fn(),
  restartContainer: vi.fn()
}))

vi.mock('../hardware', () => ({
  detectHardwareProfile: vi.fn()
}))

vi.mock('../startup', () => ({
  checkServiceHealth: vi.fn()
}))

import { registerDockerIpc } from '../ipc/docker-ipc'
import { startDockerCompose, stopDockerCompose, isDockerRunning, getServiceStatus, restartContainer } from '../docker'
import { detectHardwareProfile } from '../hardware'
import { checkServiceHealth } from '../startup'

// Mock ipcMain
const handlers: Record<string, (event: unknown, data?: unknown) => Promise<unknown>> = {}
const mockIpcMain = {
  handle: vi.fn((channel: string, handler: (event: unknown, data?: unknown) => Promise<unknown>) => {
    handlers[channel] = handler
  })
}

describe('registerDockerIpc', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.keys(handlers).forEach(k => delete handlers[k])
  })

  it('T3 — enregistre tous les handlers requis', () => {
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    expect(mockIpcMain.handle).toHaveBeenCalledWith('docker:start', expect.any(Function))
    expect(mockIpcMain.handle).toHaveBeenCalledWith('docker:stop', expect.any(Function))
    expect(mockIpcMain.handle).toHaveBeenCalledWith('docker:status', expect.any(Function))
    expect(mockIpcMain.handle).toHaveBeenCalledWith('docker:detect-hardware', expect.any(Function))
    expect(mockIpcMain.handle).toHaveBeenCalledWith('docker:restart', expect.any(Function))
  })

  it('T3.1 — handler docker:start retourne { success: true } si succès', async () => {
    vi.mocked(startDockerCompose).mockResolvedValue(undefined)
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:start']({}, { profile: 'mps' })

    expect(result).toEqual({ success: true })
    expect(startDockerCompose).toHaveBeenCalledWith('mps')
  })

  it('T3.1 — handler docker:start retourne { success: false, error, message } si échec', async () => {
    vi.mocked(startDockerCompose).mockRejectedValue(new Error('Docker not running'))
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:start']({}, { profile: 'cpu' }) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
    expect(result.message).toBeDefined()
  })

  it('T3.2 — handler docker:stop retourne { success: true }', async () => {
    vi.mocked(stopDockerCompose).mockResolvedValue(undefined)
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:stop']({})

    expect(result).toEqual({ success: true })
  })

  it('T3.3 — handler docker:status retourne { success, data: { docker, ollama, qdrant, backend } }', async () => {
    vi.mocked(isDockerRunning).mockResolvedValue(true)
    vi.mocked(checkServiceHealth).mockResolvedValue(true)
    vi.mocked(getServiceStatus).mockResolvedValue('running')
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:status']({}) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toBeDefined()
    const data = result.data as Record<string, unknown>
    expect(data.docker).toBe(true)
    expect(data.ollama).toBe(true)
    expect(data.qdrant).toBe(true)
    expect(data.backend).toBe(true)
  })

  it('T3.4 — handler docker:detect-hardware retourne { success: true, data: { profile } }', async () => {
    vi.mocked(detectHardwareProfile).mockResolvedValue('mps')
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:detect-hardware']({}) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result).toEqual({ success: true, data: { profile: 'mps' } })
  })

  it('T3.4 — handler docker:detect-hardware retourne cpu en fallback si erreur', async () => {
    vi.mocked(detectHardwareProfile).mockRejectedValue(new Error('detection failed'))
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:detect-hardware']({}) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect((result.data as Record<string, unknown>).profile).toBe('cpu')
  })

  it('T_restart_1 — handler docker:restart retourne { success: true } si restart réussit', async () => {
    vi.mocked(restartContainer).mockResolvedValue(undefined)
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:restart']({}, { containerName: 'deepfindr-qdrant' }) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(restartContainer).toHaveBeenCalledWith('deepfindr-qdrant')
  })

  it('T_restart_2 — handler docker:restart retourne { success: false, error, message } si container introuvable', async () => {
    vi.mocked(restartContainer).mockRejectedValue(new Error('[docker] Container not found: deepfindr-qdrant'))
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:restart']({}, { containerName: 'deepfindr-qdrant' }) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('docker_restart_failed')
    expect(result.message).toContain('Container not found')
  })

  it('T_restart_3 — handler docker:restart refuse un containerName non autorisé', async () => {
    registerDockerIpc(mockIpcMain as unknown as Electron.IpcMain)

    const result = await handlers['docker:restart']({}, { containerName: 'nginx' }) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('docker_restart_denied')
    expect(restartContainer).not.toHaveBeenCalled()
  })
})
