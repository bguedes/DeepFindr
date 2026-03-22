/**
 * Tests — OnboardingWizard.tsx + Steps 1–6 (Stories 6.1 + 6.2)
 * Valide : navigation étapes, prerequisites, profil hardware, ingestion, test query, MCP optionnel, complétion.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react'
import { OnboardingWizard } from '../main-window/onboarding/OnboardingWizard'
import { Step1Prerequisites } from '../main-window/onboarding/Step1Prerequisites'
import { Step2Hardware } from '../main-window/onboarding/Step2Hardware'
import { Step3FirstSource } from '../main-window/onboarding/Step3FirstSource'
import { Step4TestQuery } from '../main-window/onboarding/Step4TestQuery'
import { Step5MCPSetup } from '../main-window/onboarding/Step5MCPSetup'
import { StepComplete } from '../main-window/onboarding/StepComplete'
import { useConfigStore } from '../../../stores/useConfigStore'
import { useServicesStore } from '../../../stores/useServicesStore'
import { mockInvoke, emitWindowApiEvent } from './setup'

// Mock sseClient — évite tout appel réseau
vi.mock('../../../lib/sseClient', () => ({
  streamQuery: vi.fn(),
}))

import { streamQuery } from '../../../lib/sseClient'
const mockStreamQuery = vi.mocked(streamQuery)

function resetStores(): void {
  useConfigStore.setState({
    hasCompletedOnboarding: false,
    dockerProfile: 'cpu',
  })
  useServicesStore.setState({ isStartupComplete: false })
}

describe('OnboardingWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStores()
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T10.a — AC1 : Affiche étape 1 au montage ────────────────────────────

  it('T10.a — affiche Step1 (Prérequis) au montage', () => {
    mockInvoke.mockResolvedValue({ docker: false, ollama: false })
    render(<OnboardingWizard />)
    // L'étape 1 est active (indicateur numérique dans la barre de progression)
    const step1Indicators = screen.getAllByText('1')
    expect(step1Indicators.length).toBeGreaterThan(0)
    // Plusieurs labels "Prérequis" peuvent exister (barre + titre step) — utiliser getAllByText
    const prereqElems = screen.getAllByText('Prérequis')
    expect(prereqElems.length).toBeGreaterThan(0)
    expect(screen.getByText('Profil')).toBeDefined()
  })

  // ─── T10.b — AC1 : Avancement step 1 → step 2 ───────────────────────────

  it('T10.b — avance à step 2 (Profil) après onNext depuis step 1', async () => {
    mockInvoke.mockResolvedValue({ docker: true, ollama: true })
    render(<OnboardingWizard />)

    // Attendre que la vérification se termine
    await waitFor(() => {
      expect(screen.getByLabelText('Continuer')).toBeDefined()
    })

    // Cliquer Continuer pour avancer
    const continuerBtn = screen.getByLabelText('Continuer')
    expect((continuerBtn as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(continuerBtn)

    // L'étape 2 doit apparaître
    await waitFor(() => {
      expect(screen.getByText('Profil Matériel')).toBeDefined()
    })
  })
})

describe('Step1Prerequisites', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T10.c — AC2 : Bouton Continuer disabled si prereqs manquants ─────────

  it('T10.c — bouton Continuer disabled si docker=false et ollama=false', async () => {
    mockInvoke.mockResolvedValue({ docker: false, ollama: false })

    render(<Step1Prerequisites onNext={vi.fn()} />)

    await waitFor(() => {
      const btn = screen.getByLabelText('Continuer')
      expect((btn as HTMLButtonElement).disabled).toBe(true)
    })
  })

  it('T10.c2 — bouton Continuer disabled si seulement ollama=false', async () => {
    mockInvoke.mockResolvedValue({ docker: true, ollama: false })

    render(<Step1Prerequisites onNext={vi.fn()} />)

    await waitFor(() => {
      const btn = screen.getByLabelText('Continuer')
      expect((btn as HTMLButtonElement).disabled).toBe(true)
    })
  })

  // ─── T10.d — AC2 : Bouton Continuer enabled si les deux prereqs ✅ ────────

  it('T10.d — bouton Continuer enabled si docker=true et ollama=true', async () => {
    mockInvoke.mockResolvedValue({ docker: true, ollama: true })

    render(<Step1Prerequisites onNext={vi.fn()} />)

    await waitFor(() => {
      const btn = screen.getByLabelText('Continuer')
      expect((btn as HTMLButtonElement).disabled).toBe(false)
    })
  })

  it('T10.d2 — appelle onNext quand Continuer cliqué avec prereqs OK', async () => {
    const onNext = vi.fn()
    mockInvoke.mockResolvedValue({ docker: true, ollama: true })

    render(<Step1Prerequisites onNext={onNext} />)

    await waitFor(() => {
      expect((screen.getByLabelText('Continuer') as HTMLButtonElement).disabled).toBe(false)
    })
    fireEvent.click(screen.getByLabelText('Continuer'))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('T10.d3 — affiche liens installation si prereqs manquants', async () => {
    mockInvoke.mockResolvedValue({ docker: false, ollama: false })

    render(<Step1Prerequisites onNext={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByText('Télécharger')).toBeDefined()
      expect(screen.getByText('Installer')).toBeDefined()
    })
  })

  it('T10.d4 — appelle wizard:check-prerequisites au montage', async () => {
    mockInvoke.mockResolvedValue({ docker: true, ollama: true })

    render(<Step1Prerequisites onNext={vi.fn()} />)

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('wizard:check-prerequisites')
    })
  })
})

describe('Step2Hardware', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useServicesStore.setState({ isStartupComplete: false })
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T10.e — AC3 : Affiche le profil détecté ──────────────────────────────

  it('T10.e — affiche le profil détecté (mps) après détection', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: { profile: 'mps' } })

    await act(async () => {
      render(<Step2Hardware onNext={vi.fn()} />)
    })

    // Phase 'selecting' : 'Apple Silicon (MPS)' apparaît dans le label détecté + le bouton profil
    const mpsElements = screen.getAllByText('Apple Silicon (MPS)')
    expect(mpsElements.length).toBeGreaterThan(0)
    expect(screen.getByText(/Détecté automatiquement/)).toBeDefined()
  })

  it('T10.e2 — appelle docker:detect-hardware au montage', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: { profile: 'cpu' } })

    render(<Step2Hardware onNext={vi.fn()} />)

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('docker:detect-hardware')
    })
  })

  it('T10.e3 — avance quand event services:startup-status ready reçu', async () => {
    const onNext = vi.fn()
    // detect-hardware puis docker:start
    mockInvoke
      .mockResolvedValueOnce({ success: true, data: { profile: 'cpu' } })
      .mockResolvedValue({ success: true })

    render(<Step2Hardware onNext={onNext} />)

    // Attendre la phase selecting
    await waitFor(() => {
      expect(screen.getByLabelText('Confirmer le profil matériel')).toBeDefined()
    })

    // Cliquer confirmer
    fireEvent.click(screen.getByLabelText('Confirmer le profil matériel'))

    // Émettre l'event ready
    await act(async () => {
      emitWindowApiEvent('services:startup-status', { phase: 'ready' })
    })

    expect(onNext).toHaveBeenCalledTimes(1)
  })
})

describe('Step3FirstSource', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T10.f — AC4 : Source prête après ingestion ───────────────────────────

  it('T10.f — appelle onNext quand status source devient ready', async () => {
    vi.useFakeTimers()
    const onNext = vi.fn()
    mockInvoke
      .mockResolvedValueOnce({ success: true, sourceId: 'src-123' })      // sources:ingest-url
      .mockResolvedValue([{ id: 'src-123', status: 'ready', name: 'Test' }]) // sources:list

    render(<Step3FirstSource onNext={onNext} />)

    fireEvent.change(screen.getByLabelText('URL de la source'), {
      target: { value: 'https://docs.example.com' },
    })

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Ingérer la source'))
    })

    // Avancer les timers pour déclencher le premier cycle de polling (2s)
    await act(async () => {
      vi.advanceTimersByTime(2100)
    })

    expect(onNext).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('T10.f2 — bouton Ingérer disabled si URL vide', () => {
    render(<Step3FirstSource onNext={vi.fn()} />)
    const btn = screen.getByLabelText('Ingérer la source')
    expect((btn as HTMLButtonElement).disabled).toBe(true)
  })

  it('T10.f3 — affiche erreur si ingestion échoue', async () => {
    mockInvoke.mockResolvedValueOnce({ success: false, message: 'URL invalide' })

    render(<Step3FirstSource onNext={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('URL de la source'), {
      target: { value: 'https://docs.example.com' },
    })
    fireEvent.click(screen.getByLabelText('Ingérer la source'))

    await waitFor(() => {
      expect(screen.getByText('URL invalide')).toBeDefined()
    })
  })
})

describe('Step4TestQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T10.g — AC5 : Bouton Terminer visible après streamQuery done ─────────

  it('T10.g — bouton Terminer visible après onDone depuis streamQuery', async () => {
    const onNext = vi.fn()
    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks, _mode) => {
      callbacks.onToken('Bonjour, voici la réponse.')
      callbacks.onDone()
    })

    render(<Step4TestQuery onNext={onNext} />)

    fireEvent.click(screen.getByLabelText('Envoyer la question'))

    await waitFor(() => {
      expect(screen.getByLabelText('Terminer le wizard')).toBeDefined()
    })
  })

  it('T10.g2 — appelle onNext quand Terminer est cliqué', async () => {
    const onNext = vi.fn()
    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks, _mode) => {
      callbacks.onToken('Réponse.')
      callbacks.onDone()
    })

    render(<Step4TestQuery onNext={onNext} />)
    fireEvent.click(screen.getByLabelText('Envoyer la question'))

    await waitFor(() => {
      expect(screen.getByLabelText('Terminer le wizard')).toBeDefined()
    })
    fireEvent.click(screen.getByLabelText('Terminer le wizard'))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('T10.g3 — appelle streamQuery avec mode "prep"', async () => {
    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks, _mode) => {
      callbacks.onDone()
    })

    render(<Step4TestQuery onNext={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Envoyer la question'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        expect.any(String),
        '',
        {},
        expect.objectContaining({ onDone: expect.any(Function) }),
        'prep'
      )
    })
  })
})

describe('StepComplete', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useConfigStore.setState({ hasCompletedOnboarding: false })
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T10.h — AC6 : setHasCompletedOnboarding(true) au montage ────────────

  it('T10.h — appelle setHasCompletedOnboarding(true) au montage', () => {
    render(<StepComplete />)
    expect(useConfigStore.getState().hasCompletedOnboarding).toBe(true)
  })

  it('T10.h2 — affiche le message de succès', () => {
    render(<StepComplete />)
    expect(screen.getByText(/DeepFindr est prêt/)).toBeDefined()
  })
})

// ══════════════════════════════════════════════════════════════════════════════
// Story 6.2 — Étape MCP optionnelle dans le wizard
// ══════════════════════════════════════════════════════════════════════════════

describe('OnboardingWizard — 6 étapes (Story 6.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStores()
  })

  afterEach(() => {
    cleanup()
  })

  // ─── T11.a — AC4 : barre de progression 6 étapes ─────────────────────────

  it('T11.a — affiche MCP et Prêt dans la barre de progression', () => {
    mockInvoke.mockResolvedValue({ docker: false, ollama: false })
    render(<OnboardingWizard />)
    expect(screen.getByText('MCP')).toBeDefined()
    expect(screen.getByText('Prêt')).toBeDefined()
  })
})

describe('Step5MCPSetup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  const defaultSetupInfo = {
    cursorConfigPath: '/home/user/.cursor/mcp.json',
    claudeDesktopConfigPath: '/home/user/Library/Claude/claude_desktop_config.json',
    hasTokenGenerated: false,
    instructions: {
      step1: 'Cliquez sur Générer',
      step2: 'Le fichier sera créé dans /home/user/.cursor/mcp.json',
      step3: 'Redémarrez Cursor IDE',
      step4: 'Vérifiez la connexion MCP',
    },
  }

  // ─── T11.b — AC1 : boutons Configurer et Passer affichés ─────────────────

  it('T11.b — affiche les boutons Configurer et Passer', async () => {
    mockInvoke.mockResolvedValue(defaultSetupInfo)

    render(<Step5MCPSetup onNext={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Configurer MCP')).toBeDefined()
      expect(screen.getByLabelText('Passer la configuration MCP')).toBeDefined()
    })
  })

  // ─── T11.c — AC3 : bouton Passer appelle onNext directement ─────────────

  it('T11.c — bouton Passer appelle onNext sans appeler mcp:generate-config', async () => {
    const onNext = vi.fn()
    mockInvoke.mockResolvedValue(defaultSetupInfo)

    render(<Step5MCPSetup onNext={onNext} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Passer la configuration MCP')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Passer la configuration MCP'))

    expect(onNext).toHaveBeenCalledTimes(1)
    expect(mockInvoke).not.toHaveBeenCalledWith('mcp:generate-config')
  })

  // ─── T11.d — AC2 : Configurer appelle mcp:generate-config et affiche résultat

  it('T11.d — Configurer appelle mcp:generate-config et affiche le chemin', async () => {
    const onNext = vi.fn()
    mockInvoke
      .mockResolvedValueOnce(defaultSetupInfo)
      .mockResolvedValueOnce({ success: true, configPath: '/home/user/.cursor/mcp.json' })

    render(<Step5MCPSetup onNext={onNext} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Configurer MCP')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Configurer MCP'))

    await waitFor(() => {
      expect(screen.getByLabelText('Continuer après MCP')).toBeDefined()
      expect(screen.getByText('/home/user/.cursor/mcp.json')).toBeDefined()
    })

    expect(mockInvoke).toHaveBeenCalledWith('mcp:generate-config')
  })

  // ─── T11.e — AC2 : affiche erreur si mcp:generate-config échoue ──────────

  it('T11.e — affiche erreur si mcp:generate-config retourne success:false', async () => {
    mockInvoke
      .mockResolvedValueOnce(defaultSetupInfo)
      .mockResolvedValueOnce({ success: false, error: 'safeStorage indisponible' })

    render(<Step5MCPSetup onNext={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Configurer MCP')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Configurer MCP'))

    await waitFor(() => {
      expect(screen.getByText('safeStorage indisponible')).toBeDefined()
    })
  })

  // ─── T11.e2 — AC3 : bouton Passer dans error phase appelle onNext ───────

  it('T11.e2 — bouton Passer dans error phase appelle onNext', async () => {
    const onNext = vi.fn()
    mockInvoke
      .mockResolvedValueOnce(defaultSetupInfo)
      .mockResolvedValueOnce({ success: false, error: 'safeStorage indisponible' })

    render(<Step5MCPSetup onNext={onNext} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Configurer MCP')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Configurer MCP'))

    await waitFor(() => {
      expect(screen.getByText('safeStorage indisponible')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Passer la configuration MCP'))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  // ─── T11.f — AC2 : bouton Continuer après MCP appelle onNext ─────────────

  it('T11.f — bouton Continuer après MCP appelle onNext', async () => {
    const onNext = vi.fn()
    mockInvoke
      .mockResolvedValueOnce(defaultSetupInfo)
      .mockResolvedValueOnce({ success: true, configPath: '/home/user/.cursor/mcp.json' })

    render(<Step5MCPSetup onNext={onNext} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Configurer MCP')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Configurer MCP'))

    await waitFor(() => {
      expect(screen.getByLabelText('Continuer après MCP')).toBeDefined()
    })

    fireEvent.click(screen.getByLabelText('Continuer après MCP'))

    expect(onNext).toHaveBeenCalledTimes(1)
  })
})
