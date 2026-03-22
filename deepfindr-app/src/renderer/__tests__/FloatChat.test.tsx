/**
 * Tests — FloatChat.tsx (Story 4.2)
 * Valide : placeholder, submit mode live, streaming, badge confiance, erreur, disabled pendant streaming.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { FloatChat } from '../float-window/FloatChat'
import { useFloatChatStore } from '../../../stores/useFloatChatStore'

// Mock sseClient — évite tout appel réseau
vi.mock('../../../lib/sseClient', () => ({
  streamQuery: vi.fn(),
}))

import { streamQuery } from '../../../lib/sseClient'
const mockStreamQuery = vi.mocked(streamQuery)

function resetStore(): void {
  useFloatChatStore.getState().resetFloatChat()
}

describe('FloatChat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  afterEach(() => {
    cleanup()
  })

  it('T5.2a — affiche placeholder quand aucun message', () => {
    render(<FloatChat />)
    expect(screen.getByText('Posez votre première question…')).toBeDefined()
  })

  it('T5.2b — submit appelle streamQuery avec mode "live" comme 5ème argument (AC4)', async () => {
    mockStreamQuery.mockResolvedValueOnce(undefined)

    render(<FloatChat />)
    const textarea = screen.getByLabelText('Question float')
    fireEvent.change(textarea, { target: { value: 'Qu\'est-ce que OCI ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'Qu\'est-ce que OCI ?',
        '',
        {},
        expect.objectContaining({
          onToken: expect.any(Function),
          onDone: expect.any(Function),
        }),
        'live'
      )
    })
  })

  it('T5.2c — streaming affiche les tokens via onToken (AC1)', async () => {
    mockStreamQuery.mockImplementation(
      async (_q, _p, _f, callbacks, _mode) => {
        callbacks.onToken('Bonjour')
        callbacks.onToken(' Oracle')
        callbacks.onDone()
      }
    )

    render(<FloatChat />)
    const textarea = screen.getByLabelText('Question float')
    fireEvent.change(textarea, { target: { value: 'Question ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(screen.getByText('Bonjour Oracle')).toBeDefined()
    })
  })

  it('T5.2d — badge ✅ Sourcé affiché après onDone avec rag_sourced (AC3)', async () => {
    mockStreamQuery.mockImplementation(
      async (_q, _p, _f, callbacks, _mode) => {
        callbacks.onToken('Réponse sourcée')
        callbacks.onConfidence('rag_sourced', 0.9)
        callbacks.onDone()
      }
    )

    render(<FloatChat />)
    fireEvent.change(screen.getByLabelText('Question float'), { target: { value: 'Question ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(screen.getByText('✅ Sourcé')).toBeDefined()
    })
  })

  it('T5.2e — erreur affichée via onError (AC1)', async () => {
    mockStreamQuery.mockImplementation(
      async (_q, _p, _f, callbacks, _mode) => {
        callbacks.onError('Service LLM indisponible')
      }
    )

    render(<FloatChat />)
    fireEvent.change(screen.getByLabelText('Question float'), { target: { value: 'Question ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(screen.getByText('Service LLM indisponible')).toBeDefined()
    })
  })

  it('T5.2g — badge ⚠️ LLM affiché après onDone avec llm_general (AC3)', async () => {
    mockStreamQuery.mockImplementation(
      async (_q, _p, _f, callbacks, _mode) => {
        callbacks.onToken('Réponse LLM')
        callbacks.onConfidence('llm_general', 0.3)
        callbacks.onDone()
      }
    )

    render(<FloatChat />)
    fireEvent.change(screen.getByLabelText('Question float'), { target: { value: 'Question ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(screen.getByText('⚠️ LLM')).toBeDefined()
    })
  })

  it('T5.2f — textarea et bouton Envoyer disabled pendant streaming (AC1)', () => {
    useFloatChatStore.setState({ isStreaming: true })
    render(<FloatChat />)

    const textarea = screen.getByLabelText('Question float')
    const button = screen.getByLabelText('Envoyer')

    // disabled attribute présent
    expect((textarea as HTMLTextAreaElement).disabled).toBe(true)
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })
})
