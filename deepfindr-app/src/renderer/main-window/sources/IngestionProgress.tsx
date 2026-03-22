/**
 * IngestionProgress — affiche l'état d'ingestion d'un fichier en cours (Story 2.1, FR-02)
 * États : ingesting (spinner) → success (quality_score + chunks) → error (message)
 */
import React from 'react'

import { Spinner } from '../../shared/Spinner'
import { useT } from '../../../../lib/i18n'

export type IngestionStatus = 'ingesting' | 'crawling' | 'success' | 'error' | 'duplicate'

export interface IngestionResult {
  sourceId: string
  name: string
  type: string
  chunksCount: number
  qualityScore: number
  suggestedTags: string[]
  alreadyExists: boolean
}

interface IngestionProgressProps {
  fileName: string
  status: IngestionStatus
  result?: IngestionResult
  errorMessage?: string
}

function QualityBar({ score }: { score: number }): React.ReactElement {
  const pct = Math.round((score / 10) * 100)
  const color =
    score >= 7 ? 'bg-green-500' : score >= 4 ? 'bg-amber-500' : 'bg-red-500'

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-slate-400 tabular-nums w-8 text-right">{score}/10</span>
    </div>
  )
}

export function IngestionProgress({
  fileName,
  status,
  result,
  errorMessage,
}: IngestionProgressProps): React.ReactElement {
  const t = useT()

  return (
    <div className="flex items-start gap-3 p-3 rounded-md bg-slate-800 border border-slate-700">
      <div className="mt-0.5">
        {(status === 'ingesting' || status === 'crawling') && <Spinner size="sm" />}
        {status === 'success' && <span className="text-green-400 text-base">✓</span>}
        {status === 'duplicate' && <span className="text-amber-400 text-base">⊙</span>}
        {status === 'error' && <span className="text-red-400 text-base">✗</span>}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-200 truncate font-medium">{fileName}</p>

        {status === 'ingesting' && (
          <p className="text-xs text-slate-400 mt-0.5">{t('ingestion_in_progress')}</p>
        )}

        {status === 'crawling' && (
          <p className="text-xs text-indigo-400 mt-0.5">
            Crawling in background — indexing in progress (may take several minutes)…
          </p>
        )}

        {status === 'duplicate' && result && (
          <p className="text-xs text-amber-400 mt-0.5">{t('ingestion_duplicate')}</p>
        )}

        {status === 'success' && result && (
          <div className="mt-1.5 space-y-1">
            <p className="text-xs text-slate-400">
              {result.chunksCount} chunk{result.chunksCount !== 1 ? 's' : ''} · {result.type.toUpperCase()}
            </p>
            <QualityBar score={result.qualityScore} />
          </div>
        )}

        {status === 'error' && (
          <p className="text-xs text-red-400 mt-0.5">{errorMessage ?? t('ingestion_error')}</p>
        )}
      </div>
    </div>
  )
}
