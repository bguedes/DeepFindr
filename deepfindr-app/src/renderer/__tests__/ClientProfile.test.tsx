/**
 * Tests — ClientProfile.tsx (Story 3.3)
 * Valide : input vide par défaut, onChange, bouton Effacer conditionnel.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { ClientProfile } from '../main-window/chat/ClientProfile'
import { useChatStore } from '../../../stores/useChatStore'

describe('ClientProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useChatStore.getState().setClientProfile('')
  })

  afterEach(() => {
    cleanup()
  })

  it('T4.1 — affiche input vide et bouton Effacer absent par défaut (AC1)', () => {
    render(<ClientProfile />)
    const input = screen.getByLabelText('Profil client') as HTMLInputElement
    expect(input.value).toBe('')
    expect(screen.queryByLabelText('Effacer le profil client')).toBeNull()
  })

  it('T4.2 — onChange appelle setClientProfile avec la valeur saisie (AC1)', () => {
    render(<ClientProfile />)
    const input = screen.getByLabelText('Profil client')
    fireEvent.change(input, { target: { value: 'DSI industrie' } })
    expect(useChatStore.getState().clientProfile).toBe('DSI industrie')
  })

  it('T4.3 — bouton Effacer visible si profil non vide (AC1)', () => {
    useChatStore.getState().setClientProfile('banque')
    render(<ClientProfile />)
    expect(screen.getByLabelText('Effacer le profil client')).toBeDefined()
  })

  it('T4.4 — clic bouton Effacer appelle setClientProfile("") (AC1)', () => {
    useChatStore.getState().setClientProfile('banque régionale')
    render(<ClientProfile />)
    fireEvent.click(screen.getByLabelText('Effacer le profil client'))
    expect(useChatStore.getState().clientProfile).toBe('')
  })
})
