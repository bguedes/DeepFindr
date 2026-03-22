/**
 * Tests IPC — float-ipc.ts (Story 4.1 — T6)
 * Valide : registerFloatIpcHandlers — float:hide (enregistrement, masquage, null-safe)
 * Pattern : vi.doMock + vi.resetModules() + import dynamique (identique à mcp-config-ipc.test.ts)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const handlers: Record<string, (event: unknown, ...args: unknown[]) => Promise<unknown>> = {}

describe('registerFloatIpcHandlers', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.keys(handlers).forEach((k) => delete handlers[k])
    vi.clearAllMocks()

    vi.doMock('electron', () => ({
      ipcMain: {
        handle: vi.fn((channel: string, handler: (...args: unknown[]) => Promise<unknown>) => {
          handlers[channel] = handler
        }),
      },
    }))

    vi.doMock('../windows.js', () => ({
      getFloatWindow: vi.fn().mockReturnValue({ hide: vi.fn() }),
    }))
  })

  it('T6.2a — enregistre le handler float:hide', async () => {
    const { registerFloatIpcHandlers } = await import('../ipc/float-ipc')
    registerFloatIpcHandlers()

    expect(handlers['float:hide']).toBeDefined()
  })

  it('T6.2b — float:hide appelle floatWindow.hide() et retourne { success: true }', async () => {
    const mockHide = vi.fn()
    vi.doMock('../windows.js', () => ({
      getFloatWindow: vi.fn().mockReturnValue({ hide: mockHide }),
    }))

    const { registerFloatIpcHandlers } = await import('../ipc/float-ipc')
    registerFloatIpcHandlers()

    const result = (await handlers['float:hide']({})) as Record<string, unknown>

    expect(mockHide).toHaveBeenCalledOnce()
    expect(result.success).toBe(true)
  })

  it('T6.2c — float:hide ne crash pas et retourne { success: true } si getFloatWindow() retourne null', async () => {
    vi.doMock('../windows.js', () => ({
      getFloatWindow: vi.fn().mockReturnValue(null),
    }))

    const { registerFloatIpcHandlers } = await import('../ipc/float-ipc')
    registerFloatIpcHandlers()

    const result = (await handlers['float:hide']({})) as Record<string, unknown>

    expect(result.success).toBe(true)
  })
})
