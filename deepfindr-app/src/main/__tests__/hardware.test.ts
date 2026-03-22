/**
 * Tests unitaires — hardware.ts (Story 1.2)
 * Valide la détection du profil matériel : MPS / CUDA / CPU
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock systeminformation avant l'import
vi.mock('systeminformation', () => ({
  default: {
    graphics: vi.fn()
  }
}))

// Mock os module
vi.mock('os', () => ({
  platform: vi.fn(),
  arch: vi.fn()
}))

import { detectHardwareProfile } from '../hardware'
import si from 'systeminformation'
import { platform, arch } from 'os'

const mockPlatform = vi.mocked(platform)
const mockArch = vi.mocked(arch)
const mockGraphics = vi.mocked(si.graphics)

describe('detectHardwareProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('T1.1 — retourne "mps" sur Apple Silicon (darwin + arm64)', async () => {
    mockPlatform.mockReturnValue('darwin')
    mockArch.mockReturnValue('arm64')

    const result = await detectHardwareProfile()

    expect(result).toBe('mps')
    // Pas besoin de vérifier systeminformation — priorité absolue MPS
    expect(mockGraphics).not.toHaveBeenCalled()
  })

  it('T1.2 — retourne "cuda" si NVIDIA GPU détecté (non-darwin)', async () => {
    mockPlatform.mockReturnValue('win32')
    mockArch.mockReturnValue('x64')
    mockGraphics.mockResolvedValue({
      controllers: [
        { vendor: 'NVIDIA Corporation', model: 'RTX 4060', vram: 8192 }
      ],
      displays: []
    } as unknown as Awaited<ReturnType<typeof si.graphics>>)

    const result = await detectHardwareProfile()

    expect(result).toBe('cuda')
    expect(mockGraphics).toHaveBeenCalled()
  })

  it('T1.2 — retourne "cuda" si vendor NVIDIA en minuscules', async () => {
    mockPlatform.mockReturnValue('linux')
    mockArch.mockReturnValue('x64')
    mockGraphics.mockResolvedValue({
      controllers: [
        { vendor: 'nvidia', model: 'GTX 1080', vram: 8192 }
      ],
      displays: []
    } as unknown as Awaited<ReturnType<typeof si.graphics>>)

    const result = await detectHardwareProfile()

    expect(result).toBe('cuda')
  })

  it('T1.3 — retourne "cpu" si aucun GPU NVIDIA détecté', async () => {
    mockPlatform.mockReturnValue('win32')
    mockArch.mockReturnValue('x64')
    mockGraphics.mockResolvedValue({
      controllers: [
        { vendor: 'Intel', model: 'Intel UHD 630', vram: 0 }
      ],
      displays: []
    } as unknown as Awaited<ReturnType<typeof si.graphics>>)

    const result = await detectHardwareProfile()

    expect(result).toBe('cpu')
  })

  it('T1.3 — retourne "cpu" si systeminformation lève une erreur', async () => {
    mockPlatform.mockReturnValue('linux')
    mockArch.mockReturnValue('x64')
    mockGraphics.mockRejectedValue(new Error('systeminformation unavailable'))

    const result = await detectHardwareProfile()

    expect(result).toBe('cpu')
  })

  it('T1.3 — retourne "cpu" si aucun controller GPU', async () => {
    mockPlatform.mockReturnValue('win32')
    mockArch.mockReturnValue('x64')
    mockGraphics.mockResolvedValue({
      controllers: [],
      displays: []
    } as unknown as Awaited<ReturnType<typeof si.graphics>>)

    const result = await detectHardwareProfile()

    expect(result).toBe('cpu')
  })
})
