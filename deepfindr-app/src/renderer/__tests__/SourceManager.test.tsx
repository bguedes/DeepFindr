/**
 * Tests — SourceManager.tsx (Story 2.1)
 * Valide : chargement liste, zone dépôt, résultat ingestion, gestion erreur
 * Note : BucketSelector (Story 7.2) appelle aussi BUCKETS_LIST au montage —
 * les mocks doivent router par channel pour éviter la race condition.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import SourceManager from '../main-window/sources/SourceManager'
import { IPC_CHANNELS } from '../../../lib/constants'
import { mockInvoke } from './setup'

const fakeSources = [
  {
    id: 's1',
    name: 'manuel.pdf',
    type: 'pdf',
    url: null,
    ingested_at: '2026-03-10T10:00:00Z',
    chunks_count: 5,
    quality_score: 8.0,
    tags: ['Python'],
    status: 'ready',
    bucket_id: null,
    bucket_name: null,
  },
]

describe('SourceManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('T7.1 — affiche le titre "Gestion des Sources"', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })
    render(<SourceManager />)
    expect(screen.getByText('Gestion des Sources')).toBeDefined()
  })

  it('T7.2 — appelle sources:list au montage', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })
    render(<SourceManager />)

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('sources:list')
    })
  })

  it('T7.3 — affiche "Aucune source indexée" si liste vide', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })
    render(<SourceManager />)

    await waitFor(() => {
      expect(screen.getByText(/Aucune source indexée/)).toBeDefined()
    })
  })

  it('T7.4 — affiche les sources chargées', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({ success: true, data: fakeSources })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })
    render(<SourceManager />)

    await waitFor(() => {
      expect(screen.getByText('manuel.pdf')).toBeDefined()
    })
  })

  it('T7.5 — affiche le message erreur si sources:list échoue', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({
        success: false,
        message: 'Connexion backend impossible',
      })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })

    render(<SourceManager />)

    await waitFor(() => {
      expect(screen.getByText('Connexion backend impossible')).toBeDefined()
    })
  })

  it('T7.6 — affiche la DropZone avec le texte attendu', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })
    render(<SourceManager />)

    await waitFor(() => {
      expect(screen.getByText('Glissez-déposez vos fichiers')).toBeDefined()
    })
  })

  it('T7.7 — affiche le bouton "Choisir des fichiers"', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SOURCES_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })
    render(<SourceManager />)

    await waitFor(() => {
      expect(screen.getByText('Choisir des fichiers')).toBeDefined()
    })
  })
})
