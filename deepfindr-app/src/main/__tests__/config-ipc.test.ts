/**
 * Tests IPC — config-ipc.ts (Story 1.5)
 * Valide : config:get, config:set, shortcut:register, getStoredShortcut
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock fs avant tout import
vi.mock('fs', () => ({
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  existsSync: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (event: unknown, data?: unknown) => Promise<unknown>) => {
      handlers[channel] = handler
    })
  },
  app: {
    getPath: vi.fn().mockReturnValue('/mock/userData')
  }
}))

vi.mock('../shortcuts', () => ({
  registerGlobalShortcuts: vi.fn()
}))

import { app } from 'electron'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { registerConfigIpcHandlers, getStoredShortcut } from '../ipc/config-ipc'
import { registerGlobalShortcuts } from '../shortcuts'

const handlers: Record<string, (event: unknown, data?: unknown) => Promise<unknown>> = {}

describe('getStoredShortcut', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(app.getPath).mockReturnValue('/mock/userData')
  })

  it('T_cfg_4a — retourne le raccourci par défaut si fichier absent', () => {
    vi.mocked(existsSync).mockReturnValue(false)
    const result = getStoredShortcut()
    expect(result).toBe('CommandOrControl+Shift+Space')
  })

  it('T_cfg_4b — retourne le raccourci persisté si fichier existe', () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(
      JSON.stringify({ globalShortcut: 'CommandOrControl+Shift+K' })
    )
    const result = getStoredShortcut()
    expect(result).toBe('CommandOrControl+Shift+K')
  })

  it('T_cfg_4c — retourne le défaut si fichier JSON corrompu', () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue('not-valid-json{{{')
    const result = getStoredShortcut()
    expect(result).toBe('CommandOrControl+Shift+Space')
  })
})

describe('registerConfigIpcHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(app.getPath).mockReturnValue('/mock/userData')
    vi.mocked(writeFileSync).mockImplementation(() => {})
    Object.keys(handlers).forEach((k) => delete handlers[k])
    registerConfigIpcHandlers()
  })

  it('T_cfg_1a — config:get retourne la config du fichier', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(
      JSON.stringify({ llmProvider: 'ollama', dockerProfile: 'mps', globalShortcut: 'CommandOrControl+Shift+Space' })
    )

    const result = await handlers['config:get']({}) as Record<string, unknown>

    expect(result.success).toBe(true)
    const data = result.data as Record<string, unknown>
    expect(data.llmProvider).toBe('ollama')
    expect(data.dockerProfile).toBe('mps')
  })

  it('T_cfg_1b — config:get retourne {} si fichier absent', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    const result = await handlers['config:get']({}) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual({})
  })

  it('T_cfg_2a — config:set écrit dans le fichier (merge avec existant)', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ globalShortcut: 'CommandOrControl+Shift+Space' }))

    const result = await handlers['config:set']({}, { llmProvider: 'lm-studio', dockerProfile: 'cuda' }) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(writeFileSync).toHaveBeenCalledWith(
      '/mock/userData/deepfindr-config.json',
      expect.stringContaining('"llmProvider": "lm-studio"'),
      'utf-8'
    )
    // Vérifie le merge : globalShortcut doit être préservé
    const writtenContent = vi.mocked(writeFileSync).mock.calls[0][1] as string
    expect(writtenContent).toContain('"globalShortcut"')
  })

  it('T_cfg_2b — config:set retourne success: false si writeFileSync échoue', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    vi.mocked(writeFileSync).mockImplementation(() => { throw new Error('EACCES: permission denied') })

    const result = await handlers['config:set']({}, { llmProvider: 'ollama' }) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('config_write_failed')
  })

  it('T_cfg_3a — shortcut:register enregistre le raccourci et écrit le fichier si succès', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    vi.mocked(registerGlobalShortcuts).mockReturnValue(true)

    const result = await handlers['shortcut:register']({}, { shortcut: 'CommandOrControl+Shift+K' }) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(registerGlobalShortcuts).toHaveBeenCalledWith('CommandOrControl+Shift+K')
    expect(writeFileSync).toHaveBeenCalledWith(
      '/mock/userData/deepfindr-config.json',
      expect.stringContaining('"globalShortcut": "CommandOrControl+Shift+K"'),
      'utf-8'
    )
  })

  it('T_cfg_3b — shortcut:register retourne success: false si registerGlobalShortcuts retourne false (raccourci invalide)', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    vi.mocked(registerGlobalShortcuts).mockReturnValue(false)

    const result = await handlers['shortcut:register']({}, { shortcut: 'BadShortcut' }) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('shortcut_register_failed')
    // Config NON écrite — raccourci invalide ne doit pas être persisté
    expect(writeFileSync).not.toHaveBeenCalled()
  })
})
