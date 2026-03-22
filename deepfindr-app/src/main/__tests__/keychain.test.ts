/**
 * Tests — keychain.ts (Story 5.2 — T1.2)
 * Valide : getOrCreateMcpToken (création, idempotence, erreur safeStorage indisponible)
 *         getMcpTokenFromKeychain (null si absent, token si présent)
 * Pattern : vi.mock() hoisted + vi.mocked() pour piloter les comportements
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn().mockImplementation((s: string) => Buffer.from(s)),
    decryptString: vi.fn().mockImplementation((b: Buffer) => b.toString()),
  },
  app: {
    getPath: vi.fn().mockReturnValue('/fake/userData'),
  },
}))

vi.mock('fs', () => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
}))

vi.mock('path', () => ({
  join: vi.fn((...parts: string[]) => parts.filter(Boolean).join('/')),
}))

vi.mock('crypto', () => ({
  randomUUID: vi.fn().mockReturnValue('test-uuid-1234-5678-abcd'),
}))

import { safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { getOrCreateMcpToken, getMcpTokenFromKeychain } from '../keychain'

describe('getOrCreateMcpToken', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
    vi.mocked(safeStorage.encryptString).mockImplementation((s: string) => Buffer.from(s))
    vi.mocked(safeStorage.decryptString).mockImplementation((b: Buffer) => b.toString())
  })

  it('T1.2a — crée un UUID et écrit un fichier chiffré si absent', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    const token = await getOrCreateMcpToken()

    expect(token).toBe('test-uuid-1234-5678-abcd')
    expect(writeFileSync).toHaveBeenCalledOnce()
    expect(safeStorage.encryptString).toHaveBeenCalledWith('test-uuid-1234-5678-abcd')
  })

  it('T1.2b — retourne le même token au second appel (idempotent)', async () => {
    const storedBuffer = Buffer.from('existing-token-xyz')
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(storedBuffer)

    const token = await getOrCreateMcpToken()

    expect(token).toBe('existing-token-xyz')
    expect(writeFileSync).not.toHaveBeenCalled()
    expect(safeStorage.decryptString).toHaveBeenCalledWith(storedBuffer)
  })

  it('T1.2c — lève une erreur si safeStorage non disponible', async () => {
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(false)
    vi.mocked(existsSync).mockReturnValue(false)

    await expect(getOrCreateMcpToken()).rejects.toThrow('safeStorage non disponible')
  })

  it('T1.2g — régénère un nouveau token si decryptString échoue (fichier .enc corrompu)', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(Buffer.from('corrupted'))
    vi.mocked(safeStorage.decryptString).mockImplementation(() => { throw new Error('decrypt failed') })

    const token = await getOrCreateMcpToken()

    expect(token).toBe('test-uuid-1234-5678-abcd')
    expect(writeFileSync).toHaveBeenCalledOnce()
  })
})

describe('getMcpTokenFromKeychain', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
    vi.mocked(safeStorage.decryptString).mockImplementation((b: Buffer) => b.toString())
  })

  it('T1.2d — retourne null si fichier absent', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    const result = await getMcpTokenFromKeychain()

    expect(result).toBeNull()
    expect(readFileSync).not.toHaveBeenCalled()
  })

  it('T1.2e — retourne le token si fichier présent', async () => {
    const storedBuffer = Buffer.from('my-stored-token')
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue(storedBuffer)

    const result = await getMcpTokenFromKeychain()

    expect(result).toBe('my-stored-token')
  })

  it('T1.2f — retourne null si safeStorage non disponible', async () => {
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(false)
    vi.mocked(existsSync).mockReturnValue(true)

    const result = await getMcpTokenFromKeychain()

    expect(result).toBeNull()
  })
})
