/**
 * Tests renderer — StartupLoader.tsx (Story 1.3)
 * Valide le rendu des états loading/error/ready et le bouton Réessayer
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { StartupLoader } from './StartupLoader'
import { emitWindowApiEvent, mockInvoke, mockOn, mockOff } from '../../__tests__/setup'

// Mock du store useServicesStore
const mockSetStartupComplete = vi.fn()
const mockSetStartupError = vi.fn()
const mockResetServicesStatus = vi.fn()
const mockSetDockerStatus = vi.fn()
const mockSetOllamaStatus = vi.fn()
const mockSetQdrantStatus = vi.fn()
const mockSetFastApiStatus = vi.fn()

vi.mock('../../../../stores/useServicesStore', () => ({
  useServicesStore: vi.fn(() => ({
    setStartupComplete: mockSetStartupComplete,
    setStartupError: mockSetStartupError,
    resetServicesStatus: mockResetServicesStatus,
    setDockerStatus: mockSetDockerStatus,
    setOllamaStatus: mockSetOllamaStatus,
    setQdrantStatus: mockSetQdrantStatus,
    setFastApiStatus: mockSetFastApiStatus
  }))
}))

describe('StartupLoader', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockInvoke.mockResolvedValue({ success: true })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  // T5.4 — render état loading initial
  it('T5.4 — affiche le titre et les 4 services en attente au montage', () => {
    render(<StartupLoader />)

    expect(screen.getByText('DeepFindr')).toBeDefined()
    expect(screen.getByText('Vérification des services…')).toBeDefined()
    expect(screen.getByText('Docker')).toBeDefined()
    expect(screen.getByText('Ollama')).toBeDefined()
    expect(screen.getByText('Qdrant')).toBeDefined()
    expect(screen.getByText('FastAPI')).toBeDefined()
  })

  it('T5.4 — déclenche services:health-check IPC au montage', () => {
    render(<StartupLoader />)
    expect(mockInvoke).toHaveBeenCalledWith('services:health-check')
  })

  it('T5.4 — attache un listener sur services:startup-status au montage', () => {
    render(<StartupLoader />)
    expect(mockOn).toHaveBeenCalledWith('services:startup-status', expect.any(Function))
  })

  it('T5.4 — supprime le listener au démontage', () => {
    const { unmount } = render(<StartupLoader />)
    unmount()
    expect(mockOff).toHaveBeenCalledWith('services:startup-status', expect.any(Function))
  })

  // T5.4 — état error avec lien Ollama
  it('T5.4 — affiche l\'erreur Ollama avec lien https://ollama.ai', async () => {
    render(<StartupLoader />)

    emitWindowApiEvent('services:startup-status', {
      phase: 'error',
      service: 'Ollama',
      error: "Ollama n'est pas disponible. Installez-le depuis https://ollama.ai puis redémarrez."
    })

    await waitFor(() => {
      // Vérifie la présence du lien <a> pointant vers ollama.ai
      const link = screen.getByRole('link', { name: /ollama/i })
      expect(link).toBeDefined()
    })

    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined()
  })

  it('T5.4 — affiche l\'erreur Docker sans lien ollama.ai', async () => {
    render(<StartupLoader />)

    emitWindowApiEvent('services:startup-status', {
      phase: 'error',
      service: 'Docker',
      error: "Docker Desktop n'est pas démarré. Ouvrez Docker Desktop et réessayez."
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined()
    })
    // Pas de lien Ollama pour cette erreur
    expect(screen.queryByRole('link', { name: /ollama/i })).toBeNull()
  })

  // T5.4 — état ready : setStartupComplete(true) appelé
  it('T5.4 — appelle setStartupComplete(true) quand phase ready avec fastApiAvailable=true', async () => {
    render(<StartupLoader />)

    emitWindowApiEvent('services:startup-status', { phase: 'ready', lmStudioAvailable: false, fastApiAvailable: true })

    await waitFor(() => {
      expect(mockSetStartupComplete).toHaveBeenCalledWith(true)
    })
    expect(mockSetDockerStatus).toHaveBeenCalledWith('running')
    expect(mockSetOllamaStatus).toHaveBeenCalledWith('running')
    expect(mockSetQdrantStatus).toHaveBeenCalledWith('running')
    expect(mockSetFastApiStatus).toHaveBeenCalledWith('running')
  })

  it('T5.4 — setFastApiStatus("stopped") quand fastApiAvailable=false', async () => {
    render(<StartupLoader />)

    emitWindowApiEvent('services:startup-status', { phase: 'ready', lmStudioAvailable: false, fastApiAvailable: false })

    await waitFor(() => {
      expect(mockSetStartupComplete).toHaveBeenCalledWith(true)
    })
    expect(mockSetFastApiStatus).toHaveBeenCalledWith('stopped')
  })

  // T5.5 — bouton Réessayer appelle resetServicesStatus + re-invoke
  it('T5.5 — bouton Réessayer appelle resetServicesStatus et re-déclenche health-check', async () => {
    render(<StartupLoader />)

    // Simuler une erreur
    emitWindowApiEvent('services:startup-status', {
      phase: 'error',
      service: 'Docker',
      error: "Docker Desktop n'est pas démarré."
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined()
    })

    // Cliquer Réessayer
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(mockResetServicesStatus).toHaveBeenCalled()
    expect(mockInvoke).toHaveBeenCalledWith('services:health-check')
  })

  it('T5.5 — la progression visuelle affiche le service en cours', async () => {
    render(<StartupLoader />)

    emitWindowApiEvent('services:startup-status', { phase: 'checking-docker', service: 'Docker' })

    await waitFor(() => {
      // Le texte "vérification…" doit apparaître à côté de Docker
      expect(screen.getByText('vérification…')).toBeDefined()
    })
  })

  it('T5.5 — Docker passe en "done" quand Ollama commence', async () => {
    render(<StartupLoader />)

    emitWindowApiEvent('services:startup-status', { phase: 'checking-docker', service: 'Docker' })
    emitWindowApiEvent('services:startup-status', { phase: 'checking-ollama', service: 'Ollama' })

    await waitFor(() => {
      // Quand Ollama commence, Docker doit être dans les services complétés (affiche ✓)
      const indicators = screen.getAllByText('✓')
      expect(indicators.length).toBeGreaterThanOrEqual(1)
    })
  })
})
