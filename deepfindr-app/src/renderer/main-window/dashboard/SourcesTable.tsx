/**
 * SourcesTable — liste des sources indexées dans le Dashboard (Story 2.4 AC1, Story 2.5 AC1-AC3)
 * Réutilise SourceCard ; ajoute boutons Tester, Supprimer, Réingérer et badge fraîcheur.
 */
import React from 'react'

import { useConfigStore } from '../../../../stores/useConfigStore'
import { SourceCard, SourceData } from '../sources/SourceCard'
import { Spinner } from '../../shared/Spinner'

const FILE_TYPES = new Set(['pdf', 'docx', 'pptx', 'md', 'youtube'])

function isStale(ingested_at: string | null, thresholdDays: number): boolean {
  if (!ingested_at) return false
  const utcString = /[Z+\-]\d{2}:?\d{2}$/.test(ingested_at) ? ingested_at : `${ingested_at}Z`
  const ageMs = Date.now() - new Date(utcString).getTime()
  return ageMs > thresholdDays * 24 * 60 * 60 * 1000
}

interface SourcesTableProps {
  sources: SourceData[]
  onTestQuery: (source: SourceData) => void
  onDelete: (source: SourceData) => void
  onReingest: (source: SourceData) => void
  loading?: boolean
  processingIds?: Set<string>
}

export function SourcesTable({ sources, onTestQuery, onDelete, onReingest, loading = false, processingIds = new Set() }: SourcesTableProps): React.ReactElement {
  const { stalenessThresholdDays } = useConfigStore()

  if (loading && sources.length === 0) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="md" />
      </div>
    )
  }

  if (sources.length === 0) {
    return (
      <p className="text-slate-500 text-sm text-center py-8">
        No indexed sources.{' '}
        <span className="text-slate-600">Start by indexing files in the Sources section.</span>
      </p>
    )
  }

  return (
    <div className="space-y-2">
      {sources.map((source) => {
        const stale = isStale(source.ingested_at, stalenessThresholdDays)
        const isFileType = FILE_TYPES.has(source.type)
        const isProcessing = processingIds.has(source.id)

        return (
          <div key={source.id} className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <SourceCard source={source} />
            </div>

            <div className="flex-shrink-0 flex flex-col gap-1 mt-1">
              {stale && (
                <span className="text-xs text-amber-400 border border-amber-700 rounded px-1.5 py-0.5 text-center">
                  ⚠ Refresh
                </span>
              )}

              <button
                onClick={() => onTestQuery(source)}
                className="text-xs text-slate-400 hover:text-slate-300 border border-slate-600 hover:border-slate-500 px-2 py-1 rounded transition-colors"
                aria-label={`Test source ${source.name}`}
              >
                Test
              </button>

              <button
                onClick={() => onReingest(source)}
                disabled={isFileType || isProcessing}
                className="text-xs text-slate-400 hover:text-slate-300 border border-slate-600 hover:border-slate-500 px-2 py-1 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label={`Re-index source ${source.name}`}
                title={isFileType ? 'Re-indexing not supported for local files' : isProcessing ? 'Operation in progress…' : undefined}
              >
                {isProcessing ? '…' : 'Re-index'}
              </button>

              <button
                onClick={() => onDelete(source)}
                disabled={isProcessing}
                className="text-xs text-red-400 hover:text-red-300 border border-red-800 hover:border-red-700 px-2 py-1 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label={`Delete source ${source.name}`}
                title={isProcessing ? 'Operation in progress…' : undefined}
              >
                {isProcessing ? '…' : 'Delete'}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
