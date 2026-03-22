/**
 * FloatChat — interface chat compacte pour la fenêtre flottante (Story 4.2)
 * Mode live (7B) automatique, streaming SSE, badge confiance + sources réduits.
 * Fenêtre 480×320 : pas de profil client ni de filtres — mode live uniquement.
 */
import React, { useRef, useEffect, useState } from 'react'
import { useFloatChatStore } from '../../../stores/useFloatChatStore'
import type { ConfidenceLevel, Source } from '../../../stores/useChatStore'
import { streamQuery } from '../../../lib/sseClient'
import { useConfigStore } from '../../../stores/useConfigStore'
import { Badge } from '../shared/Badge'

function formatDateShort(isoString: string): string {
  try {
    const utcString = /[Z+\-]\d{2}:?\d{2}$/.test(isoString) ? isoString : `${isoString}Z`
    const d = new Date(utcString)
    return d.toLocaleDateString('en-US', { day: '2-digit', month: '2-digit' })
  } catch {
    return ''
  }
}

export function FloatChat(): React.ReactElement {
  const {
    messages,
    isStreaming,
    error,
    addMessage,
    updateLastMessage,
    setLastMessageComplete,
    setIsStreaming,
    setError,
  } = useFloatChatStore()

  const [question, setQuestion] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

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

    let accumulated = ''
    let pendingSources: Source[] = []
    let pendingConfidenceLevel: ConfidenceLevel = 'llm_general'

    await streamQuery(trimmed, '', {}, {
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
      },
      onError: (message) => {
        setError(message)
        setIsStreaming(false)
        if (!accumulated) {
          useFloatChatStore.setState((state) => ({
            messages: state.messages.filter(
              (m) => !(m.role === 'assistant' && m.isStreaming)
            ),
          }))
        } else {
          setLastMessageComplete('llm_general', [])
        }
      },
    }, 'live', [], undefined, useConfigStore.getState().model)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!e.shiftKey) {
        void handleSubmit()
      }
    }
  }

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      {/* Zone messages scrollable */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-2">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500 text-center mt-4">Ask your first question…</p>
        ) : (
          <>
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className="flex flex-col max-w-[90%]">
                  <div
                    className={`px-2 py-1.5 rounded-lg text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      msg.role === 'user'
                        ? 'bg-slate-700 text-slate-100'
                        : 'bg-slate-800 text-slate-200 border border-slate-700'
                    }`}
                  >
                    {msg.content}
                    {msg.isStreaming && (
                      <span className="inline-block w-0.5 h-3 bg-slate-400 ml-0.5 animate-pulse align-middle" />
                    )}
                  </div>
                  {msg.role === 'assistant' && !msg.isStreaming && msg.confidenceLevel && (
                    <div className="mt-1 space-y-0.5">
                      {msg.confidenceLevel === 'rag_sourced' ? (
                        <Badge variant="green">✅ Sourced</Badge>
                      ) : (
                        <Badge variant="orange">⚠️ LLM</Badge>
                      )}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="space-y-0.5">
                          {msg.sources.slice(0, 2).map((src, i) => (
                            <div key={src.url || String(i)} className="flex items-center gap-1 text-xs text-slate-500">
                              <span>•</span>
                              <span className="truncate max-w-[160px]">
                                {(src.title || src.url || 'Source').slice(0, 25)}
                              </span>
                              {src.ingestedAt && (
                                <span className="shrink-0 text-slate-600">({formatDateShort(src.ingestedAt)})</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Bandeau erreur */}
      {error && (
        <div className="mx-2 mb-1 flex items-center justify-between gap-1 px-2 py-1 rounded bg-red-950/60 border border-red-800 text-red-400 text-xs">
          <span className="truncate">{error}</span>
          <button
            onClick={() => setError(null)}
            className="shrink-0 text-red-500 hover:text-red-300"
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      {/* Zone saisie */}
      <div className="border-t border-slate-700 px-2 py-1.5 flex gap-1.5 items-end">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isStreaming}
          placeholder="Your question…"
          aria-label="Question float"
          rows={1}
          className="flex-1 resize-none px-2 py-1.5 text-xs rounded-lg bg-slate-900 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <button
          onClick={() => void handleSubmit()}
          disabled={isStreaming || !question.trim()}
          className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          aria-label="Send"
        >
          {isStreaming ? '…' : 'Send'}
        </button>
      </div>
    </div>
  )
}
