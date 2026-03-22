/**
 * Tests — Settings.tsx (Story 1.5)
 * Valide : sélecteurs visibles, bouton Sauvegarder, confirmation/erreur
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import Settings from '../main-window/settings/Settings'
import { mockInvoke } from './setup'

// Mock MCPSetup — testé dans MCPSetup.test.tsx, isoler Settings des appels IPC de MCPSetup
vi.mock('../main-window/settings/MCPSetup', () => ({
  default: () => null,
}))

// Mock zustand store
vi.mock('../../../../stores/useConfigStore', () => ({
  useConfigStore: vi.fn(() => ({
    llmProvider: 'ollama',
    dockerProfile: 'cpu',
    globalShortcut: 'CommandOrControl+Shift+Space',
    stalenessThresholdDays: 90,
    model: '',
    setLlmProvider: vi.fn(),
    setDockerProfile: vi.fn(),
    setGlobalShortcut: vi.fn(),
    setStalenessThreshold: vi.fn(),
    setModel: vi.fn(),
  }))
}))

describe('Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockInvoke.mockResolvedValue({ success: true })
  })

  afterEach(() => {
    cleanup()
  })

  it('T4.2a — affiche le titre Paramètres', () => {
    render(<Settings />)
    expect(screen.getByText('Paramètres')).toBeDefined()
  })

  it('T4.2b — affiche les 2 options de fournisseur LLM', () => {
    render(<Settings />)
    expect(screen.getByText('Ollama')).toBeDefined()
    expect(screen.getByText('LM Studio')).toBeDefined()
  })

  it('T4.2c — affiche les 3 profils Docker', () => {
    render(<Settings />)
    expect(screen.getByText('Apple Silicon (MPS)')).toBeDefined()
    expect(screen.getByText('NVIDIA GPU (CUDA)')).toBeDefined()
    expect(screen.getByText('CPU uniquement')).toBeDefined()
  })

  it('T4.2d — affiche le champ raccourci clavier', () => {
    render(<Settings />)
    const input = screen.getByPlaceholderText('ex : CommandOrControl+Shift+Space')
    expect(input).toBeDefined()
  })

  it('T4.2e — bouton Sauvegarder visible', () => {
    render(<Settings />)
    expect(screen.getByText('Sauvegarder')).toBeDefined()
  })

  it('T4.2f — clic Sauvegarder appelle window.api.invoke("config:set") avec model (AC2)', async () => {
    render(<Settings />)
    fireEvent.click(screen.getByText('Sauvegarder'))

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(
        'config:set',
        expect.objectContaining({
          llmProvider: 'ollama',
          dockerProfile: 'cpu',
          model: '',
        })
      )
    })
  })

  it('T4.2g — affiche confirmation après sauvegarde réussie', async () => {
    mockInvoke.mockResolvedValue({ success: true })
    render(<Settings />)
    fireEvent.click(screen.getByText('Sauvegarder'))

    await waitFor(() => {
      expect(screen.getByText('Paramètres sauvegardés ✓')).toBeDefined()
    })
  })

  it('T4.2h — affiche erreur si config:set échoue', async () => {
    // MODELS_LIST se déclenche au montage (Once #1), config:set consomme Once #2
    mockInvoke
      .mockResolvedValueOnce({ success: true })  // models:list au montage
      .mockResolvedValueOnce({ success: false, message: 'Erreur écriture fichier' })  // config:set
    render(<Settings />)
    fireEvent.click(screen.getByText('Sauvegarder'))

    await waitFor(() => {
      expect(screen.getByText('Erreur écriture fichier')).toBeDefined()
    })
  })

  it('T4.2i — affiche erreur si shortcut:register échoue et ne montre PAS "sauvegardé"', async () => {
    mockInvoke
      .mockResolvedValueOnce({ success: true })  // models:list au montage
      .mockResolvedValueOnce({ success: true }) // config:set réussit
      .mockResolvedValueOnce({ success: false, message: 'Raccourci invalide ou conflit système : BadShortcut' }) // shortcut:register échoue

    render(<Settings />)

    // Changer le raccourci pour que localShortcut !== globalShortcut
    const input = screen.getByPlaceholderText('ex : CommandOrControl+Shift+Space')
    fireEvent.change(input, { target: { value: 'BadShortcut' } })
    fireEvent.click(screen.getByText('Sauvegarder'))

    await waitFor(() => {
      expect(screen.getByText('Raccourci invalide ou conflit système : BadShortcut')).toBeDefined()
      expect(screen.queryByText('Paramètres sauvegardés ✓')).toBeNull()
    })
  })
})
