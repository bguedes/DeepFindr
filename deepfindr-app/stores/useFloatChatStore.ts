/**
 * Float chat store — messages et streaming pour la fenêtre flottante (Story 4.2)
 * Store distinct de useChatStore : la float window est un renderer process indépendant.
 * Réutilise les types ChatMessage, Source, ConfidenceLevel depuis useChatStore.
 */
import { create } from 'zustand'
import type { ChatMessage, Source, ConfidenceLevel } from './useChatStore'

interface FloatChatState {
  messages: ChatMessage[]
  isStreaming: boolean
  error: string | null

  addMessage: (message: ChatMessage) => void
  updateLastMessage: (content: string) => void
  setLastMessageComplete: (confidenceLevel: ConfidenceLevel, sources: Source[]) => void
  setIsStreaming: (streaming: boolean) => void
  setError: (error: string | null) => void
  resetFloatChat: () => void
}

export const useFloatChatStore = create<FloatChatState>((set) => ({
  messages: [],
  isStreaming: false,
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

  setIsStreaming: (streaming) => set({ isStreaming: streaming }),
  setError: (error) => set({ error }),
  resetFloatChat: () => set({ messages: [], isStreaming: false, error: null }),
}))
