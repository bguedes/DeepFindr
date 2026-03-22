import React, { useState, useRef, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { ChatMessage } from '../../../../stores/useChatStore'
import { ConfidenceBadge } from './ConfidenceBadge'
import { SourceCitations } from './SourceCitations'
import { IPC_CHANNELS } from '../../../../lib/constants'

interface MessageBubbleProps {
  message: ChatMessage
}

/**
 * Bulle de message — user (droite) ou assistant (gauche)
 * Affiche le badge de confiance, les sources et le menu d'export pour les messages assistant.
 */
export const MessageBubble: React.FC<MessageBubbleProps> = ({ message }) => {
  const isUser = message.role === 'user'
  const [copied, setCopied] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [exportStatus, setExportStatus] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close menu on outside click
  useEffect(() => {
    if (!exportMenuOpen) return
    function handleClick(e: MouseEvent): void {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [exportMenuOpen])

  function handleCopy(): void {
    navigator.clipboard.writeText(message.content).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  async function handleExport(type: 'markdown' | 'pdf' | 'drive'): Promise<void> {
    setExportMenuOpen(false)
    const sources = (message.sources ?? []).map((s) => ({ title: s.title, url: s.url }))
    const filename = `deepfindr-response-${new Date().toISOString().slice(0, 10)}.md`

    let channel: string
    let payload: Record<string, unknown>
    if (type === 'markdown') {
      channel = IPC_CHANNELS.CHAT_EXPORT_MARKDOWN
      payload = { content: message.content, sources }
    } else if (type === 'pdf') {
      channel = IPC_CHANNELS.CHAT_EXPORT_PDF
      payload = { content: message.content, sources }
    } else {
      channel = IPC_CHANNELS.CHAT_EXPORT_DRIVE
      payload = { content: message.content, sources, filename }
    }

    setExportStatus('Exporting…')
    try {
      const result = await window.api.invoke(channel, payload) as { success: boolean; canceled?: boolean; error?: string; fileName?: string }
      if (result.canceled) { setExportStatus(null); return }
      if (!result.success) {
        setExportStatus(`Error: ${result.error ?? 'Export failed'}`)
      } else {
        setExportStatus(type === 'drive' ? `Uploaded: ${result.fileName}` : 'Exported!')
      }
    } catch (err) {
      setExportStatus('Export failed')
    }
    setTimeout(() => setExportStatus(null), 3000)
  }

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      <div className={`max-w-[80%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
        <div
          className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${
            isUser
              ? 'bg-slate-700 text-slate-100 rounded-br-sm'
              : 'bg-slate-800 text-slate-200 rounded-bl-sm border border-slate-700'
          }`}
        >
          {message.isStreaming && !message.content ? (
            <span className="flex items-center gap-2 text-slate-400 italic">
              <span className="flex gap-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:300ms]" />
              </span>
              Analyzing…
            </span>
          ) : isUser ? (
            <span className="whitespace-pre-wrap">{message.content}</span>
          ) : (
            <div className="prose prose-sm prose-invert max-w-none
              prose-p:my-1.5 prose-p:leading-relaxed
              prose-headings:text-slate-100 prose-headings:font-semibold prose-headings:mt-3 prose-headings:mb-1
              prose-h1:text-base prose-h2:text-base prose-h3:text-sm
              prose-strong:text-slate-100
              prose-code:text-indigo-300 prose-code:bg-slate-900 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs prose-code:before:content-none prose-code:after:content-none
              prose-pre:bg-slate-900 prose-pre:border prose-pre:border-slate-700 prose-pre:rounded-lg prose-pre:text-xs
              prose-ul:my-1.5 prose-ul:pl-4 prose-ol:my-1.5 prose-ol:pl-4
              prose-li:my-0.5
              prose-table:text-xs prose-table:border-collapse
              prose-th:bg-slate-700 prose-th:text-slate-100 prose-th:px-2 prose-th:py-1 prose-th:border prose-th:border-slate-600
              prose-td:px-2 prose-td:py-1 prose-td:border prose-td:border-slate-600
              prose-blockquote:border-indigo-500 prose-blockquote:text-slate-400 prose-blockquote:italic
              prose-hr:border-slate-600">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {message.content}
              </ReactMarkdown>
              {message.isStreaming && (
                <span className="inline-block w-0.5 h-3.5 bg-slate-400 ml-0.5 animate-pulse align-middle" />
              )}
            </div>
          )}
        </div>

        {!isUser && !message.isStreaming && message.content && (
          <div className="mt-1.5 px-1 space-y-1">
            <div className="flex items-center gap-2">
              <ConfidenceBadge confidenceLevel={message.confidenceLevel} />

              {/* Copy button */}
              <button
                onClick={handleCopy}
                title="Copy response"
                className="flex items-center gap-1 px-2 py-0.5 text-xs rounded text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition-colors"
              >
                {copied ? <><span>✓</span><span>Copied</span></> : <><span>⎘</span><span>Copy</span></>}
              </button>

              {/* Export dropdown */}
              <div className="relative ml-auto" ref={menuRef}>
                <button
                  onClick={() => setExportMenuOpen((v) => !v)}
                  title="Export response"
                  className="flex items-center gap-1 px-2 py-0.5 text-xs rounded text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition-colors"
                >
                  <span>↓</span><span>Export</span>
                </button>
                {exportMenuOpen && (
                  <div className="absolute bottom-full right-0 mb-1 w-44 rounded-lg bg-slate-800 border border-slate-600 shadow-xl z-50 overflow-hidden">
                    <button
                      onClick={() => handleExport('markdown')}
                      className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition-colors"
                    >
                      📄 Markdown (.md)
                    </button>
                    <button
                      onClick={() => handleExport('pdf')}
                      className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition-colors"
                    >
                      🖨 PDF
                    </button>
                    <div className="border-t border-slate-700" />
                    <button
                      onClick={() => handleExport('drive')}
                      className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition-colors"
                    >
                      ☁ Google Drive
                    </button>
                  </div>
                )}
              </div>
            </div>

            {exportStatus && (
              <p className={`text-xs px-1 ${exportStatus.startsWith('Error') ? 'text-red-400' : 'text-green-400'}`}>
                {exportStatus}
              </p>
            )}

            <SourceCitations sources={message.sources ?? []} />
          </div>
        )}
      </div>
    </div>
  )
}
