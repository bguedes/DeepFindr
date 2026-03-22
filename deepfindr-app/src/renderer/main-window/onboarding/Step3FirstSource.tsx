/**
 * Step3FirstSource — First source ingestion (AC4 Story 6.1)
 * URL input → sources:ingest-url (depth 1) → polling sources:list every 2s → onNext() when ready.
 */
import React, { useState, useRef, useEffect } from 'react'
import { useT } from '../../../../lib/i18n'

interface Props {
  onNext: () => void
  onSkip: () => void
}

type IngestPhase = 'idle' | 'ingesting' | 'error'

interface SourceItem {
  id: string
  status: string
  name?: string
}

export function Step3FirstSource({ onNext, onSkip }: Props): React.ReactElement {
  const [url, setUrl] = useState('')
  const [phase, setPhase] = useState<IngestPhase>('idle')
  const [error, setError] = useState<string | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const t = useT()

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current)
      }
    }
  }, [])

  function startPolling(sourceId: string): void {
    intervalRef.current = setInterval(() => {
      void (async () => {
        try {
          const sources = await (window.api.invoke('sources:list') as Promise<SourceItem[]>)
          const source = sources.find((s) => s.id === sourceId)
          if (!source) return
          if (source.status === 'ready') {
            if (intervalRef.current !== null) clearInterval(intervalRef.current)
            onNext()
          } else if (source.status === 'error') {
            if (intervalRef.current !== null) clearInterval(intervalRef.current)
            setError(t('wizard_source_ingest_error'))
            setPhase('error')
          }
        } catch {
          // ignore transient polling errors
        }
      })()
    }, 2000)
  }

  async function handleIngest(): Promise<void> {
    if (!url.trim() || phase === 'ingesting') return
    setPhase('ingesting')
    setError(null)

    try {
      const res = await (
        window.api.invoke('sources:ingest-url', { url: url.trim(), depth: 1 }) as Promise<{
          success: boolean
          sourceId?: string
          message?: string
          error?: string
        }>
      )
      if (!res.success) {
        setError(res.message ?? res.error ?? t('wizard_source_ingest_error'))
        setPhase('error')
        return
      }
      if (res.sourceId) {
        startPolling(res.sourceId)
      } else {
        onNext()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('wizard_source_error_generic'))
      setPhase('error')
    }
  }

  const isIngesting = phase === 'ingesting'

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold mb-1">{t('wizard_source_title')}</h2>
        <p className="text-sm text-slate-400">{t('wizard_source_desc')}</p>
      </div>

      <div className="space-y-2">
        <label htmlFor="source-url" className="block text-xs text-slate-400 font-medium">
          {t('wizard_source_url_label')}
        </label>
        <input
          id="source-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={isIngesting}
          placeholder="https://docs.example.com"
          aria-label={t('wizard_source_url_aria')}
          className="w-full px-3 py-2 text-sm rounded-lg bg-slate-800 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
        />
      </div>

      {phase === 'ingesting' && (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <span className="inline-block w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
          {t('wizard_source_ingesting')}
        </div>
      )}

      {error && (
        <div className="space-y-3">
          <div className="p-3 bg-red-900/50 border border-red-700 rounded-lg text-sm text-red-200">
            {error}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => void handleIngest()}
              disabled={!url.trim()}
              className="flex-1 py-2.5 px-4 bg-slate-700 hover:bg-slate-600 disabled:opacity-40 rounded-lg text-sm font-medium"
              aria-label={t('wizard_source_retry_aria')}
            >
              {t('wizard_source_retry')}
            </button>
            <button
              onClick={onSkip}
              className="flex-1 py-2.5 px-4 bg-slate-600 hover:bg-slate-500 rounded-lg text-sm font-medium"
            >
              {t('wizard_source_skip')}
            </button>
          </div>
        </div>
      )}

      {phase !== 'error' && (
        <div className="flex gap-3">
          <button
            onClick={() => void handleIngest()}
            disabled={!url.trim() || isIngesting}
            className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-lg text-sm font-medium"
            aria-label={t('wizard_source_index_aria')}
          >
            {isIngesting ? t('wizard_source_ingesting') : t('wizard_source_index')}
          </button>
          <button
            onClick={onSkip}
            disabled={isIngesting}
            className="flex-1 py-2.5 px-4 bg-slate-700 hover:bg-slate-600 disabled:opacity-40 rounded-lg text-sm font-medium"
          >
            {t('wizard_source_skip')}
          </button>
        </div>
      )}
    </div>
  )
}
