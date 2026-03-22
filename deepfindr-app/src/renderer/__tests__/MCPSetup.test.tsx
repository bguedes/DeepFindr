/**
 * Tests — MCPSetup.tsx (Story 5.2 — T5.3)
 * Valide : badge état token, bouton génération, affichage chemin après succès, message erreur
 * Pattern : window.api.invoke mocké via setup.ts (mockInvoke)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import MCPSetup from '../main-window/settings/MCPSetup'
import { mockInvoke } from './setup'

const fakeSetupInfo = {
  cursorConfigPath: '/fake/home/.cursor/mcp.json',
  claudeDesktopConfigPath: '/fake/home/Library/Application Support/Claude/claude_desktop_config.json',
  hasTokenGenerated: false,
  instructions: {
    step1: 'Cliquez sur "Générer la configuration"',
    step2: 'Le fichier sera créé dans : /fake/home/.cursor/mcp.json',
    step3: 'Redémarrez Cursor IDE',
    step4: 'Vérifiez la connexion MCP dans Cursor',
  },
}

describe('MCPSetup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('T5.3a — affiche "Pas encore configuré" si hasTokenGenerated false', async () => {
    mockInvoke.mockResolvedValue(fakeSetupInfo)

    render(<MCPSetup />)

    await waitFor(() => {
      expect(screen.getByText('Pas encore configuré')).toBeDefined()
    })
  })

  it('T5.3b — affiche "Token généré" si hasTokenGenerated true', async () => {
    mockInvoke.mockResolvedValue({ ...fakeSetupInfo, hasTokenGenerated: true })

    render(<MCPSetup />)

    await waitFor(() => {
      expect(screen.getByText('Token généré')).toBeDefined()
    })
  })

  it('T5.3c — appelle mcp:generate-config au clic sur le bouton', async () => {
    mockInvoke
      .mockResolvedValueOnce(fakeSetupInfo) // mcp:get-setup-instructions au montage
      .mockResolvedValueOnce({ success: true, configPath: '/fake/home/.cursor/mcp.json' }) // mcp:generate-config
      .mockResolvedValueOnce({ ...fakeSetupInfo, hasTokenGenerated: true }) // refresh après génération

    render(<MCPSetup />)

    await waitFor(() => screen.getByText('Générer la configuration pour Cursor'))

    fireEvent.click(screen.getByText('Générer la configuration pour Cursor'))

    await waitFor(() => {
      const calls = mockInvoke.mock.calls.map((c) => c[0])
      expect(calls).toContain('mcp:generate-config')
    })
  })

  it('T5.3d — affiche le chemin du fichier généré après succès', async () => {
    mockInvoke
      .mockResolvedValueOnce(fakeSetupInfo)
      .mockResolvedValueOnce({ success: true, configPath: '/fake/home/.cursor/mcp.json' })
      .mockResolvedValueOnce({ ...fakeSetupInfo, hasTokenGenerated: true })

    render(<MCPSetup />)

    await waitFor(() => screen.getByText('Générer la configuration pour Cursor'))
    fireEvent.click(screen.getByText('Générer la configuration pour Cursor'))

    await waitFor(() => {
      expect(screen.getByText('/fake/home/.cursor/mcp.json')).toBeDefined()
    })
  })

  it('T5.3e — affiche un message d\'erreur si la génération échoue', async () => {
    mockInvoke
      .mockResolvedValueOnce(fakeSetupInfo)
      .mockResolvedValueOnce({ success: false, error: 'safeStorage non disponible' })

    render(<MCPSetup />)

    await waitFor(() => screen.getByText('Générer la configuration pour Cursor'))
    fireEvent.click(screen.getByText('Générer la configuration pour Cursor'))

    await waitFor(() => {
      expect(screen.getByText('safeStorage non disponible')).toBeDefined()
    })
  })
})
