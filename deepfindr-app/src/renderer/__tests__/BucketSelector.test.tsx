/**
 * Tests — BucketSelector.tsx (Story 7.2, T11.1-T11.3)
 * AC1: sélecteur chargé depuis BUCKETS_LIST
 * AC2: option par défaut "pool global"
 * AC3: liste vide → seule l'option par défaut, pas bloquant
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { BucketSelector } from '../main-window/sources/BucketSelector'
import { IPC_CHANNELS } from '../../../lib/constants'
import { mockInvoke } from './setup'

const fakeBuckets = [
  { id: 'b1', name: 'Python', created_at: '2026-03-17T10:00:00Z' },
  { id: 'b2', name: 'OCI', created_at: '2026-03-17T11:00:00Z' },
]

describe('BucketSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  // ---------------------------------------------------------------------------
  // T11.1 — Option par défaut toujours présente
  // ---------------------------------------------------------------------------

  it('T11.1 — affiche l\'option "pool global" par défaut', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })

    render(<BucketSelector value={null} onChange={() => {}} />)

    await waitFor(() => {
      expect(screen.getByText(/pool global/i)).toBeDefined()
    })
  })

  // ---------------------------------------------------------------------------
  // T11.2 — Affiche les buckets chargés depuis l'IPC
  // ---------------------------------------------------------------------------

  it('T11.2 — affiche les buckets depuis BUCKETS_LIST, triés par nom', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: fakeBuckets })
      return Promise.resolve({ success: true })
    })

    render(<BucketSelector value={null} onChange={() => {}} />)

    await waitFor(() => {
      expect(screen.getByText('OCI')).toBeDefined()
      expect(screen.getByText('Python')).toBeDefined()
    })

    // Vérifie l'ordre alphabétique
    const select = screen.getByRole('combobox') as HTMLSelectElement
    const options = Array.from(select.options).map((o) => o.text)
    expect(options[0]).toMatch(/pool global/i)
    expect(options[1]).toBe('OCI')
    expect(options[2]).toBe('Python')
  })

  // ---------------------------------------------------------------------------
  // T11.3 — onChange appelé avec le bucket sélectionné
  // ---------------------------------------------------------------------------

  it('T11.3 — onChange appelé avec bucket_id quand sélection change', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: fakeBuckets })
      return Promise.resolve({ success: true })
    })

    const handleChange = vi.fn()
    render(<BucketSelector value={null} onChange={handleChange} />)

    await waitFor(() => {
      expect(screen.getByText('Python')).toBeDefined()
    })

    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: 'b1' } })

    expect(handleChange).toHaveBeenCalledWith('b1')
  })

  // ---------------------------------------------------------------------------
  // T11.4 — Sélection de l'option par défaut → onChange(null)
  // ---------------------------------------------------------------------------

  it('T11.4 — onChange(null) quand option "pool global" sélectionnée', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: fakeBuckets })
      return Promise.resolve({ success: true })
    })

    const handleChange = vi.fn()
    render(<BucketSelector value="b1" onChange={handleChange} />)

    await waitFor(() => {
      expect(screen.getByText('Python')).toBeDefined()
    })

    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: '' } })

    expect(handleChange).toHaveBeenCalledWith(null)
  })

  // ---------------------------------------------------------------------------
  // T11.5 — Échec IPC → seule l'option par défaut, pas de crash
  // ---------------------------------------------------------------------------

  it('T11.5 — si BUCKETS_LIST échoue, affiche uniquement l\'option par défaut', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.reject(new Error('network'))
      return Promise.resolve({ success: true })
    })

    render(<BucketSelector value={null} onChange={() => {}} />)

    // Laisse le temps à l'effet de se résoudre
    await new Promise((r) => setTimeout(r, 50))

    const select = screen.getByRole('combobox') as HTMLSelectElement
    expect(select.options.length).toBe(1)
    expect(select.options[0].text).toMatch(/pool global/i)
  })
})
