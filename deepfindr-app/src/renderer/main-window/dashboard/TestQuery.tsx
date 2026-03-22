/**
 * TestQuery — panel de test inline pour valider l'indexation d'une source (Story 2.4, AC3)
 * Soumet une question → recherche vectorielle Qdrant filtrée → affiche les chunks retrouvés.
 */
import React, { useState } from 'react'

import { IPC_CHANNELS } from '../../../../lib/constants'
import { SourceData } from '../sources/SourceCard'
import { Spinner } from '../../shared/Spinner'

interface TestQueryResult {
  text: string
  score: number
  file_path: string | null
}

interface TestQueryIpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: {
    results: TestQueryResult[]
    source_name: string
  }
}

interface TestQueryProps {
  source: SourceData
  onClose: () => void
}

type Status = 'idle' | 'loading' | 'success' | 'error'

export function TestQuery({ source, onClose }: TestQueryProps): React.ReactElement {
  const [question, setQuestion] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [results, setResults] = useState<TestQueryResult[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!question.trim()) return

    setStatus('loading')
    setResults([])
    setErrorMessage(null)

    try {
      const response = (await window.api.invoke(IPC_CHANNELS.SOURCES_TEST_QUERY, {
        sourceId: source.id,
        question: question.trim(),
      })) as TestQueryIpcResponse

      if (response.success && response.data) {
        setResults(response.data.results)
        setStatus('success')
      } else {
        setErrorMessage(response.message ?? 'Test query failed')
        setStatus('error')
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error')
      setStatus('error')
    }
  }

  const sourceName = source.name.length > 40 ? source.name.slice(0, 40) + '…' : source.name

  return (
    <div className="rounded-lg bg-slate-800 border border-slate-600 p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-200">
          Test — <span className="text-slate-400 font-normal">{sourceName}</span>
        </p>
        <button
          onClick={onClose}
          className="text-xs text-slate-500 hover:text-slate-300 px-2 py-0.5 rounded border border-slate-600 hover:border-slate-500 transition-colors"
        >
          Close
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-2">
        <input
          type="text"
          aria-label="Test question"
          placeholder="Ask a question about this source..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={status === 'loading'}
          className="flex-1 bg-slate-700 border border-slate-600 rounded px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-400 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={question.trim() === '' || status === 'loading'}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-600 hover:bg-slate-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm text-slate-100 rounded transition-colors"
        >
          {status === 'loading' && <Spinner size="sm" />}
          Test
        </button>
      </form>

      {status === 'error' && errorMessage && (
        <div role="alert" className="text-xs text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
          {errorMessage}
        </div>
      )}

      {status === 'success' && results.length === 0 && (
        <p className="text-xs text-slate-500 italic">
          No results — this source may not contain information on this topic.
        </p>
      )}

      {status === 'success' && results.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">
            {results.length} result{results.length > 1 ? 's' : ''} found
          </p>
          {results.map((r, i) => (
            <div key={`${r.score}-${i}`} className="bg-slate-700/50 border border-slate-600 rounded p-3 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">
                  Relevance: {Math.round(r.score * 100)}%
                </span>
                {r.file_path && (
                  <span className="text-xs text-slate-500 truncate max-w-[200px]">{r.file_path}</span>
                )}
              </div>
              <p className="text-xs text-slate-300 line-clamp-3">
                {r.text.length > 200 ? r.text.slice(0, 200) + '…' : r.text || '—'}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
