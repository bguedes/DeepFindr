/**
 * Tests — auth.ts (Story 5.2 — T4.3)
 * Valide : validateToken (nominal, mauvais token, vide),
 *          getOrCreateToken (retourne TBM_TOKEN, lève si absent)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { validateToken, getOrCreateToken } from '../src/auth.js'

describe('validateToken', () => {
  const ORIGINAL_TOKEN = process.env.TBM_TOKEN

  beforeEach(() => {
    process.env.TBM_TOKEN = 'valid-test-token-abc123'
  })

  afterEach(() => {
    if (ORIGINAL_TOKEN !== undefined) {
      process.env.TBM_TOKEN = ORIGINAL_TOKEN
    } else {
      delete process.env.TBM_TOKEN
    }
  })

  it('T4.3a — retourne true si le token correspond à TBM_TOKEN', async () => {
    const result = await validateToken('valid-test-token-abc123')
    expect(result).toBe(true)
  })

  it('T4.3b — retourne false si le token ne correspond pas', async () => {
    const result = await validateToken('wrong-token')
    expect(result).toBe(false)
  })

  it('T4.3c — retourne false si token fourni est vide', async () => {
    const result = await validateToken('')
    expect(result).toBe(false)
  })

  it('T4.3d — retourne false si TBM_TOKEN non défini', async () => {
    delete process.env.TBM_TOKEN
    const result = await validateToken('some-token')
    expect(result).toBe(false)
  })
})

describe('getOrCreateToken', () => {
  const ORIGINAL_TOKEN = process.env.TBM_TOKEN

  afterEach(() => {
    if (ORIGINAL_TOKEN !== undefined) {
      process.env.TBM_TOKEN = ORIGINAL_TOKEN
    } else {
      delete process.env.TBM_TOKEN
    }
  })

  it('T4.3e — retourne la valeur de TBM_TOKEN', async () => {
    process.env.TBM_TOKEN = 'my-env-token-xyz'
    const token = await getOrCreateToken()
    expect(token).toBe('my-env-token-xyz')
  })

  it('T4.3f — lève une erreur si TBM_TOKEN non défini', async () => {
    delete process.env.TBM_TOKEN
    await expect(getOrCreateToken()).rejects.toThrow('TBM_TOKEN non défini')
  })
})
