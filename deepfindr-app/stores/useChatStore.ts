/**
 * Chat store — messages, streaming, profil client (FR-09–14, FR-41)
 * Logique RAG : Story 3.1. UI streaming : Story 3.2. Profil client : Story 3.3.
 */
import { create } from 'zustand'

export interface Source {
  title: string
  url: string
  ingestedAt: string
}

export type ConfidenceLevel = 'rag_sourced' | 'llm_general'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  confidenceLevel?: ConfidenceLevel
  sources?: Source[]
  createdAt: string    // ISO 8601
  isStreaming?: boolean
}

interface ChatState {
  messages: ChatMessage[]
  isStreaming: boolean
  clientProfile: string     // Profil client ponctuel (DÉCISION-2 : pas de Mission persistante)
  error: string | null

  // Actions
  addMessage: (message: ChatMessage) => void
  updateLastMessage: (content: string) => void
  setLastMessageComplete: (confidenceLevel: ConfidenceLevel, sources: Source[]) => void
  setClientProfile: (profile: string) => void
  setIsStreaming: (streaming: boolean) => void
  setError: (error: string | null) => void
  resetChat: () => void
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  isStreaming: false,
  clientProfile: '',
  error: null,

  addMessage: (message) =>
    set((state) => ({ messages: [...state.messages, message] })),

  updateLastMessage: (content) =>
    set((state) => {
      const messages = [...state.messages]
      const last = messages[messages.length - 1]
      if (last && last.role === 'assistant') {
        messages[messages.length - 1] = { ...last, content }
      }
      return { messages }
    }),

  setLastMessageComplete: (confidenceLevel, sources) =>
    set((state) => {
      const messages = [...state.messages]
      const last = messages[messages.length - 1]
      if (last && last.role === 'assistant') {
        messages[messages.length - 1] = { ...last, confidenceLevel, sources, isStreaming: false }
      }
      return { messages, isStreaming: false }
    }),

  setClientProfile: (profile) => set({ clientProfile: profile }),
  setIsStreaming: (streaming) => set({ isStreaming: streaming }),
  setError: (error) => set({ error }),
  resetChat: () => set({ messages: [], isStreaming: false, error: null })
}))
