/**
 * Tests IPC — mcp-config-ipc.ts (Story 5.2 — T3.3)
 * Valide : mcp:generate-config (succès, erreur) et mcp:get-setup-instructions (avec/sans token)
 * Pattern : vi.doMock + vi.resetModules() + import dynamique (pas d'état module-level ici,
 *           mais on utilise doMock pour contrôler les modules dépendants entre tests)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const handlers: Record<string, (event: unknown, ...args: unknown[]) => Promise<unknown>> = {}

describe('registerMcpConfigIpcHandlers', () => {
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

    vi.doMock('../mcp-config.js', () => ({
      generateMcpConfig: vi.fn().mockResolvedValue('mock-token'),
      getDefaultMcpPaths: vi.fn().mockReturnValue({
        cursor: '/fake/home/.cursor/mcp.json',
        claudeDesktop: '/fake/home/Library/Application Support/Claude/claude_desktop_config.json',
      }),
    }))

    vi.doMock('../keychain.js', () => ({
      getMcpTokenFromKeychain: vi.fn().mockResolvedValue(null),
    }))
  })

  it('T3.3a — enregistre les handlers mcp:generate-config et mcp:get-setup-instructions', async () => {
    const { registerMcpConfigIpcHandlers } = await import('../ipc/mcp-config-ipc')
    registerMcpConfigIpcHandlers()

    expect(handlers['mcp:generate-config']).toBeDefined()
    expect(handlers['mcp:get-setup-instructions']).toBeDefined()
  })

  it('T3.3b — mcp:generate-config retourne { success: true, configPath } au nominal', async () => {
    const { registerMcpConfigIpcHandlers } = await import('../ipc/mcp-config-ipc')
    registerMcpConfigIpcHandlers()

    const result = (await handlers['mcp:generate-config']({})) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.configPath).toBe('/fake/home/.cursor/mcp.json')
  })

  it('T3.3c — mcp:generate-config retourne { success: false, error } si generateMcpConfig lève', async () => {
    vi.doMock('../mcp-config.js', () => ({
      generateMcpConfig: vi.fn().mockRejectedValue(new Error('safeStorage non disponible')),
      getDefaultMcpPaths: vi.fn().mockReturnValue({
        cursor: '/fake/home/.cursor/mcp.json',
        claudeDesktop: '/fake/home/Library/Application Support/Claude/claude_desktop_config.json',
      }),
    }))

    const { registerMcpConfigIpcHandlers } = await import('../ipc/mcp-config-ipc')
    registerMcpConfigIpcHandlers()

    const result = (await handlers['mcp:generate-config']({})) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toContain('safeStorage')
  })

  it('T3.3d — mcp:get-setup-instructions retourne hasTokenGenerated:false si pas de token', async () => {
    const { registerMcpConfigIpcHandlers } = await import('../ipc/mcp-config-ipc')
    registerMcpConfigIpcHandlers()

    const result = (await handlers['mcp:get-setup-instructions']({})) as Record<string, unknown>

    expect(result.hasTokenGenerated).toBe(false)
    expect(result.cursorConfigPath).toBe('/fake/home/.cursor/mcp.json')
    expect(result.instructions).toBeDefined()
  })

  it('T3.3e — mcp:get-setup-instructions retourne hasTokenGenerated:true si token existe', async () => {
    vi.doMock('../keychain.js', () => ({
      getMcpTokenFromKeychain: vi.fn().mockResolvedValue('existing-token'),
    }))

    const { registerMcpConfigIpcHandlers } = await import('../ipc/mcp-config-ipc')
    registerMcpConfigIpcHandlers()

    const result = (await handlers['mcp:get-setup-instructions']({})) as Record<string, unknown>

    expect(result.hasTokenGenerated).toBe(true)
  })

  it('T3.3f — mcp:get-setup-instructions retourne hasTokenGenerated:false si getMcpTokenFromKeychain lève (M2)', async () => {
    vi.doMock('../keychain.js', () => ({
      getMcpTokenFromKeychain: vi.fn().mockRejectedValue(new Error('decrypt failed')),
    }))

    const { registerMcpConfigIpcHandlers } = await import('../ipc/mcp-config-ipc')
    registerMcpConfigIpcHandlers()

    const result = (await handlers['mcp:get-setup-instructions']({})) as Record<string, unknown>

    expect(result.hasTokenGenerated).toBe(false)
    expect(result.cursorConfigPath).toBeDefined()
  })
})
