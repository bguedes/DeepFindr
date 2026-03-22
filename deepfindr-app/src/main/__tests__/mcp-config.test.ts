/**
 * Tests — mcp-config.ts (Story 5.2 — T2.2)
 * Valide : getMcpServerPath (dev vs prod), generateMcpConfig (écriture JSON),
 *          getDefaultMcpPaths (chemins par plateforme)
 * Pattern : vi.mock() hoisted pour modules sans état ; vi.mocked() pour piloter comportements
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn().mockReturnValue('/fake/app'),
    getPath: vi.fn().mockImplementation((key: string) => {
      if (key === 'home') return '/fake/home'
      return '/fake/userData'
    }),
    isPackaged: false,
  },
}))

vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
  readFileSync: vi.fn(),
}))

vi.mock('path', () => ({
  join: vi.fn((...parts: string[]) => parts.filter(Boolean).join('/')),
  dirname: vi.fn((p: string) => p.split('/').slice(0, -1).join('/')),
}))

vi.mock('../keychain.js', () => ({
  getOrCreateMcpToken: vi.fn().mockResolvedValue('mock-token-uuid'),
}))

import { app } from 'electron'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'fs'
import { getMcpServerPath, generateMcpConfig, getDefaultMcpPaths } from '../mcp-config'
import { getOrCreateMcpToken } from '../keychain.js'

describe('getMcpServerPath', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(app.getAppPath).mockReturnValue('/fake/app')
  })

  it('T2.2a — retourne le chemin dev (../mcp-server/dist/server.js)', () => {
    Object.defineProperty(app, 'isPackaged', { value: false, configurable: true })

    const path = getMcpServerPath()

    expect(path).toContain('mcp-server')
    expect(path).toContain('dist')
    expect(path).toContain('server.js')
  })

  it('T2.2b — retourne le chemin prod (process.resourcesPath) si packagé', () => {
    Object.defineProperty(app, 'isPackaged', { value: true, configurable: true })
    // process.resourcesPath n'est pas défini en test, on vérifie le chemin relatif
    const origResources = process.resourcesPath
    Object.defineProperty(process, 'resourcesPath', {
      value: '/fake/resources',
      configurable: true,
    })

    const path = getMcpServerPath()

    expect(path).toContain('mcp-server')
    expect(path).toContain('dist')
    expect(path).toContain('server.js')

    // Restaurer
    Object.defineProperty(process, 'resourcesPath', { value: origResources, configurable: true })
    Object.defineProperty(app, 'isPackaged', { value: false, configurable: true })
  })
})

describe('generateMcpConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(getOrCreateMcpToken).mockResolvedValue('mock-token-uuid')
    vi.mocked(app.getAppPath).mockReturnValue('/fake/app')
    Object.defineProperty(app, 'isPackaged', { value: false, configurable: true })
  })

  it('T2.2c — crée le répertoire si inexistant et écrit le fichier JSON', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    await generateMcpConfig('/fake/home/.cursor/mcp.json')

    expect(mkdirSync).toHaveBeenCalledWith(expect.stringContaining('.cursor'), { recursive: true })
    expect(writeFileSync).toHaveBeenCalledOnce()
  })

  it('T2.2d — le fichier contient command:node, le token et DEEPFINDR_API_URL', async () => {
    let writtenContent = ''
    vi.mocked(writeFileSync).mockImplementation((_p: unknown, data: unknown) => {
      writtenContent = String(data)
    })

    await generateMcpConfig('/fake/home/.cursor/mcp.json')

    const parsed = JSON.parse(writtenContent) as { mcpServers: { deepfindr: { command: string; env: { DEEPFINDR_TOKEN: string; DEEPFINDR_API_URL: string } } } }
    expect(parsed.mcpServers.deepfindr.command).toBe('node')
    expect(parsed.mcpServers.deepfindr.env.DEEPFINDR_TOKEN).toBe('mock-token-uuid')
    expect(parsed.mcpServers.deepfindr.env.DEEPFINDR_API_URL).toBe('http://localhost:8000')
  })

  it('T2.2e — retourne le token généré', async () => {
    const token = await generateMcpConfig('/fake/home/.cursor/mcp.json')
    expect(token).toBe('mock-token-uuid')
  })

  it('T2.2g — préserve les serveurs MCP existants lors de la fusion (M4)', async () => {
    const existingConfig = JSON.stringify({
      mcpServers: {
        'github-copilot': { command: 'npx', args: ['@github/copilot-mcp'] },
      },
    })
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(existingConfig as unknown as Buffer)

    let writtenContent = ''
    vi.mocked(writeFileSync).mockImplementation((_p: unknown, data: unknown) => {
      writtenContent = String(data)
    })

    await generateMcpConfig('/fake/home/.cursor/mcp.json')

    const parsed = JSON.parse(writtenContent) as { mcpServers: Record<string, unknown> }
    expect(parsed.mcpServers['github-copilot']).toBeDefined()
    expect(parsed.mcpServers['deepfindr']).toBeDefined()
  })
})

describe('getDefaultMcpPaths', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(app.getPath).mockImplementation((key: string) => {
      if (key === 'home') return '/fake/home'
      return '/fake/userData'
    })
  })

  it('T2.2f — retourne les chemins cursor et claudeDesktop', () => {
    const paths = getDefaultMcpPaths()
    expect(paths.cursor).toContain('.cursor')
    expect(paths.cursor).toContain('mcp.json')
    expect(paths.claudeDesktop).toContain('Claude')
  })
})
