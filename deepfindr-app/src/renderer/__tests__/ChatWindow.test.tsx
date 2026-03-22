/**
 * Tests — ChatWindow.tsx (Story 3.2 + Story 3.3 + Story 3.5)
 * Valide : placeholder, historique, streaming, badges de confiance, input désactivé, profil client, filtres.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react'
import ChatWindow from '../main-window/chat/ChatWindow'
import { useChatStore } from '../../../stores/useChatStore'
import { useSourcesStore } from '../../../stores/useSourcesStore'

// Mock sseClient — évite tout appel réseau
vi.mock('../../../lib/sseClient', () => ({
  streamQuery: vi.fn(),
}))

// Mock useSourcesStore — évite l'appel IPC SOURCES_LIST au montage
vi.mock('../../../stores/useSourcesStore', () => ({
  useSourcesStore: vi.fn(() => ({
    sources: [],
    setSources: vi.fn(),
  })),
}))

import { streamQuery } from '../../../lib/sseClient'
import { mockInvoke } from './setup'
import { IPC_CHANNELS } from '../../../lib/constants'
const mockStreamQuery = vi.mocked(streamQuery)

function resetStore(): void {
  useChatStore.getState().resetChat()
  useChatStore.getState().setClientProfile('')
}

describe('ChatWindow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
    // Mock BUCKETS_LIST pour éviter les warnings (BucketMultiSelect chargé au montage)
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) {
        return Promise.resolve({ success: true, data: [] })
      }
      return Promise.resolve({ success: true })
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('T7.1 — affiche placeholder quand aucun message', () => {
    render(<ChatWindow />)
    expect(screen.getByText('Posez votre première question...')).toBeDefined()
  })

  it('T7.2 — affiche les messages de l\'historique (AC4)', () => {
    useChatStore.setState({
      messages: [
        { id: '1', role: 'user', content: 'Bonjour', createdAt: '2026-01-01T00:00:00Z' },
        { id: '2', role: 'assistant', content: 'Réponse OCI', createdAt: '2026-01-01T00:00:01Z' },
      ],
    })
    render(<ChatWindow />)
    expect(screen.getByText('Bonjour')).toBeDefined()
    expect(screen.getByText('Réponse OCI')).toBeDefined()
  })

  it('T7.3 — soumission question appelle streamQuery (AC1)', async () => {
    mockStreamQuery.mockResolvedValueOnce(undefined)

    render(<ChatWindow />)
    const textarea = screen.getByLabelText('Question')
    fireEvent.change(textarea, { target: { value: 'Qu\'est-ce que OCI ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'Qu\'est-ce que OCI ?',
        expect.any(String),
        {},
        expect.objectContaining({
          onToken: expect.any(Function),
          onDone: expect.any(Function),
        }),
        'prep',
        []
      )
    })
  })

  it('T7.4 — badge vert affiché pour réponse rag_sourced (AC2)', () => {
    useChatStore.setState({
      messages: [
        {
          id: '1',
          role: 'assistant',
          content: 'Réponse sourcée',
          createdAt: '2026-01-01T00:00:00Z',
          confidenceLevel: 'rag_sourced',
          isStreaming: false,
        },
      ],
    })
    render(<ChatWindow />)
    expect(screen.getByText('✅ Sourcé')).toBeDefined()
  })

  it('T7.5 — badge orange affiché pour réponse llm_general (AC3)', () => {
    useChatStore.setState({
      messages: [
        {
          id: '1',
          role: 'assistant',
          content: 'Réponse LLM',
          createdAt: '2026-01-01T00:00:00Z',
          confidenceLevel: 'llm_general',
          isStreaming: false,
        },
      ],
    })
    render(<ChatWindow />)
    expect(screen.getByText(/Raisonnement LLM/)).toBeDefined()
  })

  it('T7.6 — textarea et bouton désactivés pendant streaming', () => {
    useChatStore.setState({ isStreaming: true })
    render(<ChatWindow />)
    const textarea = screen.getByLabelText('Question') as HTMLTextAreaElement
    const button = screen.getByLabelText('Envoyer') as HTMLButtonElement
    expect(textarea.disabled).toBe(true)
    expect(button.disabled).toBe(true)
  })

  // ── Story 3.3 — Tests profil client ──────────────────────────────────────

  it('T3.1 — affiche champ profil client (AC1)', () => {
    render(<ChatWindow />)
    expect(screen.getByLabelText('Profil client')).toBeDefined()
  })

  it('T3.2 — profil client conservé et passé à streamQuery pour plusieurs questions (AC3)', async () => {
    // Mock qui appelle onDone immédiatement pour libérer isStreaming
    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks) => {
      callbacks.onDone()
    })

    useChatStore.getState().setClientProfile('banque régionale')
    render(<ChatWindow />)
    const textarea = screen.getByLabelText('Question')

    // Question 1
    fireEvent.change(textarea, { target: { value: 'Question 1' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))
    await waitFor(() => expect(mockStreamQuery).toHaveBeenCalledTimes(1))
    expect(mockStreamQuery).toHaveBeenLastCalledWith(
      'Question 1',
      'banque régionale',
      {},
      expect.any(Object),
      'prep',
      []
    )

    // Question 2 — profil toujours actif
    await waitFor(() => expect(useChatStore.getState().isStreaming).toBe(false))
    fireEvent.change(textarea, { target: { value: 'Question 2' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))
    await waitFor(() => expect(mockStreamQuery).toHaveBeenCalledTimes(2))
    expect(mockStreamQuery).toHaveBeenLastCalledWith(
      'Question 2',
      'banque régionale',
      {},
      expect.any(Object),
      'prep',
      []
    )
  })

  it('T3.3 — clic ✕ efface le profil client (AC1)', () => {
    useChatStore.getState().setClientProfile('test')
    render(<ChatWindow />)
    const clearBtn = screen.getByLabelText('Effacer le profil client')
    fireEvent.click(clearBtn)
    expect(useChatStore.getState().clientProfile).toBe('')
  })

  it('T3.4 — streamQuery appelé avec profil client saisi (AC1)', async () => {
    mockStreamQuery.mockResolvedValueOnce(undefined)

    render(<ChatWindow />)
    const profileInput = screen.getByLabelText('Profil client')
    fireEvent.change(profileInput, { target: { value: 'banque régionale' } })

    const textarea = screen.getByLabelText('Question')
    fireEvent.change(textarea, { target: { value: 'OCI ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'OCI ?',
        'banque régionale',
        {},
        expect.any(Object),
        'prep',
        []
      )
    })
  })

  // ── Story 3.5 — Tests filtrage des sources ───────────────────────────────

  it('T5.1 — bouton filtres toggle le panel FilterPanel (AC1)', () => {
    render(<ChatWindow />)
    const btn = screen.getByLabelText('Filtres')

    // Panel absent au départ
    expect(screen.queryByLabelText('Filtrer par source')).toBeNull()

    // Clic → panel visible
    fireEvent.click(btn)
    expect(screen.getByLabelText('Filtrer par source')).toBeDefined()

    // Reclic → panel masqué
    fireEvent.click(btn)
    expect(screen.queryByLabelText('Filtrer par source')).toBeNull()
  })

  it('T5.2 — streamQuery appelé avec filtres actifs (AC2)', async () => {
    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks) => {
      callbacks.onDone()
    })

    render(<ChatWindow />)

    // Ouvrir le panel et sélectionner type "pdf"
    fireEvent.click(screen.getByLabelText('Filtres'))
    const typeSelect = screen.getByLabelText('Filtrer par type')
    fireEvent.change(typeSelect, { target: { value: 'pdf' } })

    // Soumettre une question
    const textarea = screen.getByLabelText('Question')
    fireEvent.change(textarea, { target: { value: 'Documents PDF ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'Documents PDF ?',
        expect.any(String),
        expect.objectContaining({ type: 'pdf' }),
        expect.any(Object),
        'prep',
        []
      )
    })
  })

  it('T5.3 — streamQuery appelé avec filtres vides après reset (AC4)', async () => {
    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks) => {
      callbacks.onDone()
    })

    render(<ChatWindow />)

    // Activer un filtre
    fireEvent.click(screen.getByLabelText('Filtres'))
    fireEvent.change(screen.getByLabelText('Filtrer par type'), { target: { value: 'pdf' } })

    // Attendre que le badge filtre actif soit visible
    await waitFor(() => {
      expect(screen.getByText(/Filtré/)).toBeDefined()
    })

    // Réinitialiser les filtres
    fireEvent.click(screen.getByLabelText('Réinitialiser tous les filtres'))

    // Soumettre une question — filtres doivent être vides
    const textarea = screen.getByLabelText('Question')
    fireEvent.change(textarea, { target: { value: 'Question sans filtre' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'Question sans filtre',
        expect.any(String),
        {},
        expect.any(Object),
        'prep',
        []
      )
    })
  })

  it('T5.4 — badge "Filtré" visible quand filtre type actif (AC3)', async () => {
    render(<ChatWindow />)

    // Pas de badge au départ
    expect(screen.queryByText(/Filtré/)).toBeNull()

    // Activer filtre type
    fireEvent.click(screen.getByLabelText('Filtres'))
    fireEvent.change(screen.getByLabelText('Filtrer par type'), { target: { value: 'pdf' } })

    await waitFor(() => {
      expect(screen.getByText(/Filtré/)).toBeDefined()
    })
  })

  // ── Story 7.4 — Tests sélecteur buckets chat ──────────────────────────────

  it('T4.3 — bucket sélectionné → streamQuery appelé avec bucket_ids=[bucketId] (AC3)', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) {
        return Promise.resolve({ success: true, data: [{ id: 'b1', name: 'Python' }] })
      }
      return Promise.resolve({ success: true })
    })

    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks) => {
      callbacks.onDone()
    })

    render(<ChatWindow />)

    // Attendre le chargement des buckets
    await waitFor(() => {
      expect(screen.getByLabelText('Bucket Python')).toBeDefined()
    })

    // Sélectionner le bucket
    fireEvent.click(screen.getByLabelText('Bucket Python'))

    // Soumettre une question
    const textarea = screen.getByLabelText('Question')
    fireEvent.change(textarea, { target: { value: 'Question Python ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'Question Python ?',
        expect.any(String),
        {},
        expect.any(Object),
        'prep',
        ['b1']
      )
    })
  })

  it('T4.4 — aucun bucket sélectionné → streamQuery appelé avec bucket_ids=[] (AC2)', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) {
        return Promise.resolve({ success: true, data: [{ id: 'b1', name: 'Python' }] })
      }
      return Promise.resolve({ success: true })
    })

    mockStreamQuery.mockImplementation(async (_q, _p, _f, callbacks) => {
      callbacks.onDone()
    })

    render(<ChatWindow />)

    // Attendre chargement des buckets (sans sélectionner)
    await waitFor(() => {
      expect(screen.getByLabelText('Bucket Python')).toBeDefined()
    })

    // Soumettre sans sélectionner
    const textarea = screen.getByLabelText('Question')
    fireEvent.change(textarea, { target: { value: 'Question globale ?' } })
    fireEvent.click(screen.getByLabelText('Envoyer'))

    await waitFor(() => {
      expect(mockStreamQuery).toHaveBeenCalledWith(
        'Question globale ?',
        expect.any(String),
        {},
        expect.any(Object),
        'prep',
        []
      )
    })
  })

  it('T4.5 — badge 🪣 visible quand bucket sélectionné (AC4)', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) {
        return Promise.resolve({ success: true, data: [{ id: 'b1', name: 'Python' }] })
      }
      return Promise.resolve({ success: true })
    })

    render(<ChatWindow />)

    // Pas de badge au départ
    expect(screen.queryByText(/🪣/)).toBeNull()

    // Attendre chargement et sélectionner
    await waitFor(() => {
      expect(screen.getByLabelText('Bucket Python')).toBeDefined()
    })
    fireEvent.click(screen.getByLabelText('Bucket Python'))

    await waitFor(() => {
      expect(screen.getByText(/🪣/)).toBeDefined()
    })
  })

  it('T4.6 — boutons bucket désactivés pendant streaming (AC6)', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) {
        return Promise.resolve({ success: true, data: [{ id: 'b1', name: 'Python' }] })
      }
      return Promise.resolve({ success: true })
    })

    useChatStore.setState({ isStreaming: true })
    render(<ChatWindow />)

    await waitFor(() => {
      expect(screen.getByLabelText('Bucket Python')).toBeDefined()
    })

    const bucketBtn = screen.getByLabelText('Bucket Python') as HTMLButtonElement
    expect(bucketBtn.disabled).toBe(true)
  })
})
