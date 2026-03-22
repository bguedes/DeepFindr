/**
 * Tests — ServicesStatus.tsx (Story 1.4)
 * Valide : bouton Diagnostiquer, affichage statuts, boutons Redémarrer sélectifs
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { ServicesStatus } from '../main-window/dashboard/ServicesStatus'
import { mockInvoke } from './setup'

describe('ServicesStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('T8.3a — affiche le bouton Diagnostiquer par défaut', () => {
    render(<ServicesStatus />)
    expect(screen.getByText('Diagnostiquer')).toBeDefined()
  })

  it("T8.3b — affiche le message d'invite avant le premier diagnostic", () => {
    render(<ServicesStatus />)
    expect(screen.getByText(/Cliquez sur "Diagnostiquer"/)).toBeDefined()
  })

  it('T8.3c — après diagnose, affiche les 4 services', async () => {
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: true, ollama: true, qdrant: true, backend: true }
    })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => {
      expect(screen.getByText('Docker')).toBeDefined()
      expect(screen.getByText('Ollama')).toBeDefined()
      expect(screen.getByText('Qdrant')).toBeDefined()
      expect(screen.getByText('FastAPI')).toBeDefined()
    })
  })

  it('T8.3d — bouton Redémarrer présent pour Qdrant quand arrêté', async () => {
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: true, ollama: true, qdrant: false, backend: true }
    })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => {
      const restartButtons = screen.getAllByText('Redémarrer')
      expect(restartButtons.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('T8.3e — bouton Redémarrer présent pour backend quand arrêté', async () => {
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: true, ollama: true, qdrant: true, backend: false }
    })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => {
      const restartButtons = screen.getAllByText('Redémarrer')
      expect(restartButtons.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('T8.3f — aucun bouton Redémarrer pour Docker indisponible (pas un container géré)', async () => {
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: false, ollama: true, qdrant: true, backend: true }
    })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => {
      expect(screen.queryByText('Redémarrer')).toBeNull()
    })
  })

  it('T8.3g — aucun bouton Redémarrer pour Ollama indisponible (service hors Docker)', async () => {
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: true, ollama: false, qdrant: true, backend: true }
    })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => {
      expect(screen.queryByText('Redémarrer')).toBeNull()
    })
  })

  it('T8.3h — affiche "Redémarrage en cours…" pendant le restart (spinner T6.6)', async () => {
    // Diagnose initial : qdrant arrêté
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: true, ollama: true, qdrant: false, backend: true }
    })
    // Restart : promise lente
    let resolveRestart!: (v: unknown) => void
    mockInvoke.mockImplementationOnce(() => new Promise((res) => { resolveRestart = res }))
    // Re-diagnose après restart
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: { docker: true, ollama: true, qdrant: true, backend: true }
    })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => expect(screen.getByText('Redémarrer')).toBeDefined())

    fireEvent.click(screen.getByText('Redémarrer'))

    await waitFor(() => {
      expect(screen.getByText('Redémarrage en cours…')).toBeDefined()
    })

    resolveRestart({ success: true })

    await waitFor(() => {
      expect(screen.queryByText('Redémarrage en cours…')).toBeNull()
    })
  })

  it('T8.3i — affiche message erreur si restart échoue', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { docker: true, ollama: true, qdrant: false, backend: true }
      })
      .mockResolvedValueOnce({ success: false, error: 'docker_restart_failed' })

    render(<ServicesStatus />)
    fireEvent.click(screen.getByText('Diagnostiquer'))

    await waitFor(() => expect(screen.getByText('Redémarrer')).toBeDefined())

    fireEvent.click(screen.getByText('Redémarrer'))

    await waitFor(() => {
      expect(screen.getByText(/Échec du redémarrage/)).toBeDefined()
    })
  })
})
