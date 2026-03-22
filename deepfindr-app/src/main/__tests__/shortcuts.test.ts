/**
 * Tests — shortcuts.ts (Story 4.1 — T5)
 * Valide : registerGlobalShortcuts (enregistrement, idempotence, callback, échec)
 *          unregisterAllShortcuts
 * Pattern : vi.mock() hoisted + vi.mocked() pour piloter les comportements
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('electron', () => ({
  globalShortcut: {
    register: vi.fn().mockReturnValue(true),
    unregisterAll: vi.fn(),
  },
}))

vi.mock('electron-log', () => ({
  default: {
    error: vi.fn(),
  },
}))

vi.mock('../windows.js', () => ({
  toggleFloatWindow: vi.fn(),
}))

import { globalShortcut } from 'electron'
import { toggleFloatWindow } from '../windows.js'
import { registerGlobalShortcuts, unregisterAllShortcuts } from '../shortcuts'

describe('registerGlobalShortcuts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(globalShortcut.register).mockReturnValue(true)
  })

  it('T5.2a — appelle globalShortcut.register() avec le raccourci fourni et retourne true', () => {
    const result = registerGlobalShortcuts('Cmd+Shift+Space')

    expect(globalShortcut.register).toHaveBeenCalledWith('Cmd+Shift+Space', expect.any(Function))
    expect(result).toBe(true)
  })

  it('T5.2b — appelle globalShortcut.unregisterAll() avant d\'enregistrer le nouveau raccourci (idempotence)', () => {
    registerGlobalShortcuts('Cmd+Shift+Space')

    const unregisterOrder = vi.mocked(globalShortcut.unregisterAll).mock.invocationCallOrder[0]
    const registerOrder = vi.mocked(globalShortcut.register).mock.invocationCallOrder[0]
    expect(unregisterOrder).toBeLessThan(registerOrder)
  })

  it('T5.2c — le callback enregistré appelle toggleFloatWindow()', () => {
    registerGlobalShortcuts('Cmd+Shift+Space')

    const registerCall = vi.mocked(globalShortcut.register).mock.calls[0]
    const callback = registerCall[1] as () => void
    callback()

    expect(toggleFloatWindow).toHaveBeenCalledOnce()
  })

  it('T5.2d — retourne false si globalShortcut.register() échoue', () => {
    vi.mocked(globalShortcut.register).mockReturnValue(false)

    const result = registerGlobalShortcuts('BadShortcut')

    expect(result).toBe(false)
  })
})

describe('unregisterAllShortcuts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('T5.2e — appelle globalShortcut.unregisterAll()', () => {
    unregisterAllShortcuts()

    expect(globalShortcut.unregisterAll).toHaveBeenCalledOnce()
  })
})
