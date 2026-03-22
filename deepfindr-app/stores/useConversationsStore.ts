/**
 * Conversations store — historique persisté des threads Q&A (like Perplexity threads)
 * Persisted via localStorage. Each conversation = a named list of messages.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ChatMessage } from './useChatStore'

export interface SavedConversation {
  id: string
  title: string          // First user message (truncated) or user-defined name
  messages: ChatMessage[]
  createdAt: string      // ISO 8601
  updatedAt: string      // ISO 8601
}

interface ConversationsState {
  conversations: SavedConversation[]

  saveConversation: (messages: ChatMessage[], title?: string) => string // returns id
  updateConversation: (id: string, messages: ChatMessage[]) => void
  renameConversation: (id: string, title: string) => void
  deleteConversation: (id: string) => void
}

export const useConversationsStore = create<ConversationsState>()(
  persist(
    (set, get) => ({
      conversations: [],

      saveConversation: (messages, title) => {
        const id = crypto.randomUUID()
        const firstUserMsg = messages.find((m) => m.role === 'user')?.content ?? 'Conversation'
        const autoTitle = title ?? (firstUserMsg.length > 60 ? firstUserMsg.slice(0, 60) + '…' : firstUserMsg)
        const now = new Date().toISOString()
        const conversation: SavedConversation = {
          id,
          title: autoTitle,
          messages,
          createdAt: now,
          updatedAt: now,
        }
        set((state) => ({
          conversations: [conversation, ...state.conversations],
        }))
        return id
      },

      updateConversation: (id, messages) =>
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === id ? { ...c, messages, updatedAt: new Date().toISOString() } : c
          ),
        })),

      renameConversation: (id, title) =>
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c
          ),
        })),

      deleteConversation: (id) =>
        set((state) => ({
          conversations: state.conversations.filter((c) => c.id !== id),
        })),
    }),
    {
      name: 'deepfindr-conversations',
      version: 1,
    }
  )
)
