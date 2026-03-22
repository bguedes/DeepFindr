/**
 * Tests unitaires — docker.ts (Story 1.2, complétés en code review Story 1.2)
 * Valide : isDockerRunning, getDockerClient, getServiceStatus,
 *           startDockerCompose, stopDockerCompose
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Dockerode mock étendu — supporte toutes les opérations de docker.ts
vi.mock('dockerode', () => {
  const mockPing = vi.fn().mockResolvedValue(undefined)
  const mockListContainers = vi.fn().mockResolvedValue([])
  const mockStop = vi.fn().mockResolvedValue(undefined)
  const mockRemove = vi.fn().mockResolvedValue(undefined)
  const mockContainerStart = vi.fn().mockResolvedValue(undefined)
  const mockRestart = vi.fn().mockResolvedValue(undefined)
  const mockGetContainer = vi.fn().mockReturnValue({ stop: mockStop, remove: mockRemove, restart: mockRestart })
  const mockCreateContainer = vi.fn().mockResolvedValue({ start: mockContainerStart })
  const mockCreateVolume = vi.fn().mockResolvedValue({})
  const mockFollowProgress = vi.fn((_stream: unknown, onFinish: (err: null) => void) => onFinish(null))
  const mockPull = vi.fn((_image: string, callback: (err: null, stream: object) => void) => callback(null, {}))

  function MockDockerode(this: Record<string, unknown>, opts?: unknown) {
    void opts
    this.ping = mockPing
    this.listContainers = mockListContainers
    this.getContainer = mockGetContainer
    this.pull = mockPull
    this.createVolume = mockCreateVolume
    this.createContainer = mockCreateContainer
    this.modem = { followProgress: mockFollowProgress }
  }

  MockDockerode.__mockPing = mockPing
  MockDockerode.__mockListContainers = mockListContainers
  MockDockerode.__mockGetContainer = mockGetContainer
  MockDockerode.__mockStop = mockStop
  MockDockerode.__mockRemove = mockRemove
  MockDockerode.__mockRestart = mockRestart
  MockDockerode.__mockPull = mockPull
  MockDockerode.__mockCreateContainer = mockCreateContainer
  MockDockerode.__mockCreateVolume = mockCreateVolume
  MockDockerode.__mockFollowProgress = mockFollowProgress
  MockDockerode.__mockContainerStart = mockContainerStart

  return { default: MockDockerode }
})

vi.mock('os', () => ({
  platform: vi.fn().mockReturnValue('darwin')
}))

import Dockerode from 'dockerode'
import {
  isDockerRunning,
  getDockerClient,
  startDockerCompose,
  stopDockerCompose,
  getServiceStatus,
  restartContainer
} from '../docker'
import { platform } from 'os'

const mockPlatform = vi.mocked(platform)

type DockerodeWithMocks = typeof Dockerode & {
  __mockPing: ReturnType<typeof vi.fn>
  __mockListContainers: ReturnType<typeof vi.fn>
  __mockGetContainer: ReturnType<typeof vi.fn>
  __mockStop: ReturnType<typeof vi.fn>
  __mockRemove: ReturnType<typeof vi.fn>
  __mockRestart: ReturnType<typeof vi.fn>
  __mockPull: ReturnType<typeof vi.fn>
  __mockCreateContainer: ReturnType<typeof vi.fn>
  __mockCreateVolume: ReturnType<typeof vi.fn>
  __mockFollowProgress: ReturnType<typeof vi.fn>
  __mockContainerStart: ReturnType<typeof vi.fn>
}

const mocks = Dockerode as unknown as DockerodeWithMocks

describe('isDockerRunning', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPlatform.mockReturnValue('darwin')
  })

  it('T2.6 — retourne true si ping réussit', async () => {
    mocks.__mockPing.mockResolvedValue(undefined)
    const result = await isDockerRunning()
    expect(result).toBe(true)
    expect(mocks.__mockPing).toHaveBeenCalled()
  })

  it('T2.6 — retourne false si ping échoue (Docker non démarré)', async () => {
    mocks.__mockPing.mockRejectedValue(new Error('ENOENT /var/run/docker.sock'))
    const result = await isDockerRunning()
    expect(result).toBe(false)
  })

  it('T2.6 — ne propage pas l\'erreur de ping', async () => {
    mocks.__mockPing.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(isDockerRunning()).resolves.toBe(false)
  })
})

describe('getDockerClient', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.__mockPing.mockResolvedValue(undefined)
  })

  it('T2.2 — utilise le socket macOS/Linux par défaut', () => {
    mockPlatform.mockReturnValue('darwin')
    const client = getDockerClient()
    expect(client).toBeDefined()
    expect(typeof client.ping).toBe('function')
  })

  it('T2.2 — getDockerClient retourne un objet avec ping (Windows)', () => {
    mockPlatform.mockReturnValue('win32')
    const client = getDockerClient()
    expect(client).toBeDefined()
    expect(typeof client.ping).toBe('function')
  })
})

describe('getServiceStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPlatform.mockReturnValue('darwin')
  })

  it('T2.5 — retourne "running" si container trouvé et State=running', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'abc123', Names: ['/deepfindr-qdrant'], State: 'running' }
    ])
    const result = await getServiceStatus('deepfindr-qdrant')
    expect(result).toBe('running')
  })

  it('T2.5 — retourne "stopped" si container trouvé mais State != running', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'abc123', Names: ['/deepfindr-qdrant'], State: 'exited' }
    ])
    const result = await getServiceStatus('deepfindr-qdrant')
    expect(result).toBe('stopped')
  })

  it('T2.5 — retourne "stopped" si aucun container trouvé', async () => {
    mocks.__mockListContainers.mockResolvedValue([])
    const result = await getServiceStatus('deepfindr-qdrant')
    expect(result).toBe('stopped')
  })

  it('T2.5 — retourne "unknown" si Docker throw', async () => {
    mocks.__mockListContainers.mockRejectedValue(new Error('Docker unavailable'))
    const result = await getServiceStatus('deepfindr-qdrant')
    expect(result).toBe('unknown')
  })
})

describe('startDockerCompose', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPlatform.mockReturnValue('darwin')
    mocks.__mockListContainers.mockResolvedValue([])
    mocks.__mockCreateContainer.mockResolvedValue({ start: mocks.__mockContainerStart })
  })

  it('T2.3 — retourne tôt sans pull ni createContainer si qdrant et backend déjà running', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'abc123', Names: ['/deepfindr-qdrant'], State: 'running' },
      { Id: 'def456', Names: ['/deepfindr-backend'], State: 'running' }
    ])
    await startDockerCompose('mps')
    expect(mocks.__mockPull).not.toHaveBeenCalled()
    expect(mocks.__mockCreateContainer).not.toHaveBeenCalled()
  })

  it('T2.3 — pull image et crée container si qdrant absent', async () => {
    mocks.__mockListContainers.mockResolvedValue([])
    await startDockerCompose('mps')
    expect(mocks.__mockPull).toHaveBeenCalledWith(
      'qdrant/qdrant:v1.12.1',
      expect.any(Function)
    )
    expect(mocks.__mockCreateContainer).toHaveBeenCalled()
    expect(mocks.__mockContainerStart).toHaveBeenCalled()
  })

  it('T2.3 — supprime le container arrêté avant de recréer', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'old123', Names: ['/deepfindr-qdrant'], State: 'exited' }
    ])
    mocks.__mockGetContainer.mockReturnValue({
      remove: mocks.__mockRemove,
      stop: mocks.__mockStop
    })
    await startDockerCompose('cpu')
    expect(mocks.__mockGetContainer).toHaveBeenCalledWith('old123')
    expect(mocks.__mockRemove).toHaveBeenCalled()
    expect(mocks.__mockPull).toHaveBeenCalled()
  })
})

describe('stopDockerCompose', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPlatform.mockReturnValue('darwin')
    mocks.__mockGetContainer.mockReturnValue({ stop: mocks.__mockStop })
  })

  it('T2.4 — appelle stop() sur qdrant et backend si les deux running', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'abc123', Names: ['/deepfindr-qdrant'], State: 'running' },
      { Id: 'def456', Names: ['/deepfindr-backend'], State: 'running' }
    ])
    await stopDockerCompose()
    expect(mocks.__mockGetContainer).toHaveBeenCalledWith('abc123')
    expect(mocks.__mockGetContainer).toHaveBeenCalledWith('def456')
    expect(mocks.__mockStop).toHaveBeenCalledTimes(2)
  })

  it('T2.4 — appelle stop() sur qdrant seulement si backend pas running', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'abc123', Names: ['/deepfindr-qdrant'], State: 'running' },
      { Id: 'def456', Names: ['/deepfindr-backend'], State: 'exited' }
    ])
    await stopDockerCompose()
    expect(mocks.__mockGetContainer).toHaveBeenCalledWith('abc123')
    expect(mocks.__mockStop).toHaveBeenCalledTimes(1)
  })

  it('T2.4 — ne fait rien si aucun container trouvé', async () => {
    mocks.__mockListContainers.mockResolvedValue([])
    await stopDockerCompose()
    expect(mocks.__mockStop).not.toHaveBeenCalled()
  })
})

describe('restartContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPlatform.mockReturnValue('darwin')
    mocks.__mockGetContainer.mockReturnValue({ restart: mocks.__mockRestart })
  })

  it('T8.1a — appelle restart() sur le container trouvé par nom partiel', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'abc123', Names: ['/deepfindr-qdrant'], State: 'exited' }
    ])
    await restartContainer('deepfindr-qdrant')
    expect(mocks.__mockGetContainer).toHaveBeenCalledWith('abc123')
    expect(mocks.__mockRestart).toHaveBeenCalled()
  })

  it('T8.1b — propage une Error si container introuvable', async () => {
    mocks.__mockListContainers.mockResolvedValue([])
    await expect(restartContainer('deepfindr-qdrant')).rejects.toThrow(
      '[docker] Container not found: deepfindr-qdrant'
    )
  })

  it('T8.1c — propage une Error si le nom ne correspond à aucun container', async () => {
    mocks.__mockListContainers.mockResolvedValue([
      { Id: 'xyz789', Names: ['/autre-container'], State: 'running' }
    ])
    await expect(restartContainer('deepfindr-qdrant')).rejects.toThrow(
      '[docker] Container not found: deepfindr-qdrant'
    )
  })
})
