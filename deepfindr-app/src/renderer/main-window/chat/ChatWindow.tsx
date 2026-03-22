/**
 * Main chat interface — FR-09 to FR-14
 * Token-by-token SSE streaming, confidence badge, session history.
 * Architecture: renderer → fetch direct → FastAPI (not via IPC Electron)
 * Story 3.5: source filtering via FilterPanel.
 */
import React, { useRef, useEffect, useState } from 'react'
import { useChatStore } from '../../../../stores/useChatStore'
import type { ConfidenceLevel, Source } from '../../../../stores/useChatStore'
import { useConversationsStore } from '../../../../stores/useConversationsStore'
import type { SavedConversation } from '../../../../stores/useConversationsStore'
import { useSourcesStore } from '../../../../stores/useSourcesStore'
import { useConfigStore } from '../../../../stores/useConfigStore'
import { streamQuery } from '../../../../lib/sseClient'
import { IPC_CHANNELS } from '../../../../lib/constants'
import { useT } from '../../../../lib/i18n'
import { MessageBubble } from './MessageBubble'
import { ClientProfile } from './ClientProfile'
import { FilterPanel } from './FilterPanel'
import type { ChatFilters } from './FilterPanel'
import { BucketMultiSelect } from './BucketMultiSelect'
import type { BucketItem } from './BucketMultiSelect'
import { Badge } from '../../shared/Badge'

export default function ChatWindow(): React.ReactElement {
  const {
    messages,
    isStreaming,
    clientProfile,
    error,
    addMessage,
    updateLastMessage,
    setLastMessageComplete,
    setIsStreaming,
    setError,
    resetChat,
  } = useChatStore()

  const { conversations, saveConversation, deleteConversation, renameConversation } = useConversationsStore()
  const { sources, setSources } = useSourcesStore()
  const t = useT()

  const [question, setQuestion] = useState('')
  const [activeFilters, setActiveFilters] = useState<ChatFilters>({})
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false)
  const [selectedBucketIds, setSelectedBucketIds] = useState<string[]>([])
  const [availableBuckets, setAvailableBuckets] = useState<BucketItem[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // ESC cancels the current streaming request
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape' && isStreaming) {
        abortControllerRef.current?.abort()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isStreaming])

  useEffect(() => {
    if (sources.length === 0) {
      window.api.invoke(IPC_CHANNELS.SOURCES_LIST).then((result) => {
        if (result.success && Array.isArray(result.data)) {
          setSources(result.data as Source[])
        }
      }).catch(() => {})
    }
  }, [])

  const hasActiveFilters = Object.keys(activeFilters).some((k) => {
    const val = activeFilters[k as keyof ChatFilters]
    if (Array.isArray(val)) return val.length > 0
    return val !== undefined && val !== ''
  })

  function formatActiveFilters(filters: ChatFilters): string {
    const parts: string[] = []
    if (filters.type) parts.push(filters.type.toUpperCase())
    if (filters.source_id) {
      const src = sources.find((s) => s.id === filters.source_id)
      parts.push(src?.name ?? filters.source_id)
    }
    if (filters.tags?.length) parts.push(filters.tags.join(', '))
    if (filters.date_from) parts.push(`${t('chat_date_from')} ${filters.date_from.slice(0, 10)}`)
    return parts.join(' · ')
  }

  function handleNewChat(): void {
    if (messages.length > 0 && !isStreaming) {
      // Auto-save current conversation before clearing
      const id = saveConversation(messages)
      setActiveConversationId(id)
    }
    resetChat()
    setActiveConversationId(null)
    setActiveFilters({})
    setSelectedBucketIds([])
    setIsFilterPanelOpen(false)
  }

  function handleLoadConversation(conv: SavedConversation): void {
    if (isStreaming) return
    useChatStore.setState({ messages: conv.messages, isStreaming: false, error: null })
    setActiveConversationId(conv.id)
  }

  function handleSaveCurrent(): void {
    if (messages.length === 0 || isStreaming) return
    if (activeConversationId) {
      // Update existing
      const { updateConversation } = useConversationsStore.getState()
      updateConversation(activeConversationId, messages)
    } else {
      const id = saveConversation(messages)
      setActiveConversationId(id)
    }
  }

  function handleDeleteConversation(id: string, e: React.MouseEvent): void {
    e.stopPropagation()
    deleteConversation(id)
    if (activeConversationId === id) {
      setActiveConversationId(null)
    }
  }

  function handleStartRename(conv: SavedConversation, e: React.MouseEvent): void {
    e.stopPropagation()
    setRenamingId(conv.id)
    setRenameValue(conv.title)
  }

  function handleRenameSubmit(id: string): void {
    if (renameValue.trim()) {
      renameConversation(id, renameValue.trim())
    }
    setRenamingId(null)
  }

  async function handleSubmit(): Promise<void> {
    const trimmed = question.trim()
    if (!trimmed || isStreaming) return

    setError(null)
    setQuestion('')

    addMessage({
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    })

    addMessage({
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      isStreaming: true,
    })

    setIsStreaming(true)
    const abortController = new AbortController()
    abortControllerRef.current = abortController

    let accumulated = ''
    let pendingSources: Source[] = []
    let pendingConfidenceLevel: ConfidenceLevel = 'llm_general'

    await streamQuery(trimmed, clientProfile, activeFilters, {
      onToken: (content) => {
        accumulated += content
        updateLastMessage(accumulated)
      },
      onSources: (sources) => {
        pendingSources = sources
      },
      onConfidence: (level) => {
        pendingConfidenceLevel = level
      },
      onDone: () => {
        setLastMessageComplete(pendingConfidenceLevel, pendingSources)
        setIsStreaming(false)
        // Auto-update saved conversation if one is active
        if (activeConversationId) {
          const msgs = useChatStore.getState().messages
          useConversationsStore.getState().updateConversation(activeConversationId, msgs)
        }
      },
      onError: (message) => {
        setError(message)
        setIsStreaming(false)
        if (!accumulated) {
          useChatStore.setState((state) => ({
            messages: state.messages.filter(
              (m) => !(m.role === 'assistant' && m.isStreaming)
            ),
          }))
        } else {
          setLastMessageComplete('llm_general', [])
        }
      },
    }, 'live', selectedBucketIds, abortController.signal, useConfigStore.getState().model)
    abortControllerRef.current = null
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSubmit()
    }
  }

  function formatDate(iso: string): string {
    const d = new Date(iso)
    const now = new Date()
    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000)
    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays}d ago`
    return d.toLocaleDateString('en', { month: 'short', day: 'numeric' })
  }

  return (
    <div className="flex h-full">

      {/* ── Conversations sidebar ─────────────────────────────────────── */}
      <div className="w-52 flex-shrink-0 bg-slate-850 border-r border-slate-700 flex flex-col bg-slate-800/50">
        <div className="p-3 border-b border-slate-700">
          <button
            onClick={handleNewChat}
            disabled={isStreaming}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 transition-colors"
          >
            <span>＋</span> New chat
          </button>
        </div>

        {/* Save current button */}
        {messages.length > 0 && !isStreaming && (
          <div className="px-3 pt-2">
            <button
              onClick={handleSaveCurrent}
              className="w-full flex items-center justify-center gap-1 px-2 py-1 text-xs rounded border border-slate-600 text-slate-400 hover:text-slate-200 hover:border-slate-500 transition-colors"
            >
              <span>💾</span> Save conversation
            </button>
          </div>
        )}

        {/* Conversation list */}
        <div className="flex-1 overflow-y-auto py-2">
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500 text-center px-3 py-4">No saved conversations</p>
          ) : (
            <ul className="space-y-0.5 px-2">
              {conversations.map((conv) => (
                <li key={conv.id}>
                  {renamingId === conv.id ? (
                    <input
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => handleRenameSubmit(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameSubmit(conv.id)
                        if (e.key === 'Escape') setRenamingId(null)
                      }}
                      className="w-full px-2 py-1 text-xs rounded bg-slate-700 border border-indigo-500 text-slate-200 outline-none"
                    />
                  ) : (
                    <button
                      onClick={() => handleLoadConversation(conv)}
                      className={`w-full text-left px-2 py-1.5 rounded text-xs group transition-colors ${
                        activeConversationId === conv.id
                          ? 'bg-indigo-600/30 text-slate-100'
                          : 'text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="line-clamp-2 flex-1 leading-snug">{conv.title}</span>
                        <div className="flex-shrink-0 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <span
                            role="button"
                            onClick={(e) => handleStartRename(conv, e)}
                            className="p-0.5 hover:text-slate-100 cursor-pointer"
                            title="Rename"
                          >✎</span>
                          <span
                            role="button"
                            onClick={(e) => handleDeleteConversation(conv.id, e)}
                            className="p-0.5 hover:text-red-400 cursor-pointer"
                            title="Delete"
                          >✕</span>
                        </div>
                      </div>
                      <span className="text-slate-500 text-[10px]">{formatDate(conv.updatedAt)}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* ── Main chat area ────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 min-w-0 bg-slate-900">

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-indigo-900/50 border border-indigo-700 flex items-center justify-center text-2xl">
                💬
              </div>
              <div>
                <p className="text-slate-200 font-medium">{t('chat_empty_title')}</p>
                <p className="text-slate-500 text-sm mt-1">{t('chat_empty_subtitle')}</p>
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Error banner */}
        {error && (
          <div className="mx-4 mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-950/60 border border-red-800 text-red-400 text-xs">
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              className="shrink-0 text-red-500 hover:text-red-300"
              aria-label={t('chat_error_close')}
            >
              ✕
            </button>
          </div>
        )}

        {/* Input area */}
        <div className="border-t border-slate-700 bg-slate-900 px-4 pt-3 pb-3 space-y-2">

          {/* Collapsible options: profile + filters */}
          {isFilterPanelOpen && (
            <div className="space-y-2 pb-1">
              <ClientProfile />
              <FilterPanel
                filters={activeFilters}
                onFiltersChange={setActiveFilters}
                sources={sources}
              />
            </div>
          )}

          {/* Active filter / profile badges */}
          <div className="flex flex-wrap gap-1.5">
            {clientProfile !== '' && (
              <Badge variant="slate">
                👤 {clientProfile.slice(0, 30)}{clientProfile.length > 30 ? '…' : ''}
              </Badge>
            )}
            {hasActiveFilters && (
              <Badge variant="blue">
                🔍 {formatActiveFilters(activeFilters)}
              </Badge>
            )}
          </div>

          {/* Bucket selector */}
          <BucketMultiSelect
            selectedIds={selectedBucketIds}
            onChange={setSelectedBucketIds}
            onBucketsLoaded={setAvailableBuckets}
            disabled={isStreaming}
          />

          {/* Main input row */}
          <div className="flex gap-2 items-end">
            <button
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              title={t('chat_filters')}
              className={`px-3 py-2.5 text-xs rounded-lg border transition-colors shrink-0 ${
                isFilterPanelOpen || hasActiveFilters || clientProfile !== ''
                  ? 'bg-indigo-900/50 border-indigo-600 text-indigo-300'
                  : 'bg-slate-800 border-slate-600 text-slate-400 hover:border-slate-500'
              }`}
            >
              ⚙️
            </button>

            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isStreaming}
              placeholder={t('chat_placeholder')}
              aria-label={t('chat_placeholder')}
              rows={2}
              className="flex-1 resize-none px-3 py-2.5 text-sm rounded-lg bg-slate-800 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
            />

            {isStreaming ? (
              <button
                onClick={() => abortControllerRef.current?.abort()}
                title="Stop (ESC)"
                className="px-5 py-2.5 text-sm rounded-lg bg-red-700 hover:bg-red-600 text-white font-medium transition-colors shrink-0"
              >
                ■ Stop
              </button>
            ) : (
              <button
                onClick={() => void handleSubmit()}
                disabled={!question.trim()}
                className="px-5 py-2.5 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                aria-label={t('chat_send')}
              >
                {t('chat_send')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
