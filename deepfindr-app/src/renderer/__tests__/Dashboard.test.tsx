/**
 * Tests — Dashboard.tsx (Story 2.4 + Story 2.5)
 * Valide : chargement sources, KBMetrics, SourcesTable, ouverture/fermeture TestQuery,
 *          suppression et réingestion de sources.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import Dashboard from '../main-window/dashboard/Dashboard'
import { IPC_CHANNELS } from '../../../lib/constants'
import { mockInvoke } from './setup'

// Mock ServicesStatus pour éviter ses propres appels IPC
vi.mock('../main-window/dashboard/ServicesStatus', () => ({
  ServicesStatus: () => <div data-testid="services-status-mock">Services Mock</div>,
}))

// Mock useConfigStore pour fournir stalenessThresholdDays
vi.mock('../../../../stores/useConfigStore', () => ({
  useConfigStore: () => ({
    stalenessThresholdDays: 90,
    setStalenessThreshold: vi.fn(),
  }),
}))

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
  },
  {
    id: 's2',
    name: 'https://example.com',
    type: 'url',
    url: 'https://example.com',
    ingested_at: '2026-03-09T08:00:00Z',
    chunks_count: 12,
    quality_score: 7.2,
    tags: [],
    status: 'ready',
  },
]

describe('Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('T15.1a — rend le titre Dashboard et le ServicesStatus mocké', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: [] })
    render(<Dashboard />)

    expect(screen.getByText('Dashboard')).toBeDefined()
    expect(screen.getByTestId('services-status-mock')).toBeDefined()
  })

  it('T15.1b — appelle sources:list au montage', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: [] })
    render(<Dashboard />)

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.SOURCES_LIST)
    })
  })

  it('T15.1c — affiche KBMetrics avec les métriques calculées', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: fakeSources })
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText('2')).toBeDefined()         // totalSources
      expect(screen.getByText('17')).toBeDefined()        // totalChunks (5+12)
    })
  })

  it('T15.1d — affiche les sources dans SourcesTable', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: fakeSources })
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText('manuel.pdf')).toBeDefined()
      expect(screen.getByText('https://example.com')).toBeDefined()
    })
  })

  it('T15.1e — affiche "Aucune source indexée" si liste vide', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: [] })
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/Aucune source indexée/)).toBeDefined()
    })
  })

  it('T15.1f — ouvre TestQuery au clic sur le bouton Tester', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: fakeSources })
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /tester/i }).length).toBeGreaterThan(0)
    })

    const testerButtons = screen.getAllByRole('button', { name: /tester la source/i })
    fireEvent.click(testerButtons[0])

    expect(screen.getByLabelText('Question de test')).toBeDefined()
  })

  it('T15.1g — ferme TestQuery au clic sur Fermer', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: fakeSources })
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /tester la source/i }).length).toBeGreaterThan(0)
    })

    // Ouvrir TestQuery
    const testerButtons = screen.getAllByRole('button', { name: /tester la source/i })
    fireEvent.click(testerButtons[0])

    expect(screen.getByLabelText('Question de test')).toBeDefined()

    // Fermer
    fireEvent.click(screen.getByRole('button', { name: /fermer/i }))

    expect(screen.queryByLabelText('Question de test')).toBeNull()
  })

  it('T15.2a — clic Supprimer déclenche sources:delete puis reload', async () => {
    // Premier appel (mount) → sources, deuxième (reload) → liste vide
    mockInvoke
      .mockResolvedValueOnce({ success: true, data: fakeSources })
      .mockResolvedValueOnce({ success: true })         // sources:delete
      .mockResolvedValueOnce({ success: true, data: [] }) // sources:list reload

    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /supprimer la source/i }).length).toBeGreaterThan(0)
    })

    fireEvent.click(screen.getAllByRole('button', { name: /supprimer la source/i })[0])

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.SOURCES_DELETE, { sourceId: 's1' })
    })
  })

  it('T15.1h — affiche badge "⚠ Rafraîchir" pour source plus ancienne que le seuil', async () => {
    const staleSource = {
      id: 's3',
      name: 'vieux-doc.pdf',
      type: 'pdf',
      url: null,
      ingested_at: '2020-01-01T00:00:00Z', // 6+ ans — toujours stale
      chunks_count: 3,
      quality_score: 6.0,
      tags: [],
      status: 'ready',
    }
    mockInvoke.mockResolvedValue({ success: true, data: [staleSource] })
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText('⚠ Rafraîchir')).toBeDefined()
    })
  })

  it('T15.1i — n\'affiche PAS le badge pour une source récente', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: fakeSources }) // ingested_at = today
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText('manuel.pdf')).toBeDefined()
    })
    expect(screen.queryByText('⚠ Rafraîchir')).toBeNull()
  })

  it('T15.2b — clic Réingérer déclenche sources:reingest puis reload', async () => {
    // fakeSources[1] est une source URL (réingérable)
    mockInvoke
      .mockResolvedValueOnce({ success: true, data: fakeSources })
      .mockResolvedValueOnce({ success: true, data: {} }) // sources:reingest
      .mockResolvedValueOnce({ success: true, data: fakeSources }) // reload

    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /réingérer la source/i }).length).toBeGreaterThan(0)
    })

    // Cliquer sur réingérer la source URL (s2 — type url, non désactivé)
    const reingestButtons = screen.getAllByRole('button', { name: /réingérer la source/i })
    // Le deuxième bouton correspond à s2 (url), le premier à s1 (pdf — désactivé)
    const enabledReingest = reingestButtons.find(btn => !(btn as HTMLButtonElement).disabled)
    expect(enabledReingest).toBeDefined()
    fireEvent.click(enabledReingest!)

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.SOURCES_REINGEST, expect.objectContaining({ sourceId: 's2' }))
    })
  })
})
