/**
 * SourceCard — carte affichant les métadonnées d'une source indexée (Story 2.1, FR-05)
 */
import React from 'react'

import { Badge } from '../../shared/Badge'

export interface SourceData {
  id: string
  name: string
  type: string
  url: string | null
  ingested_at: string | null
  chunks_count: number
  quality_score: number | null
  tags: string[]
  status: string
  bucket_id: string | null
  bucket_name: string | null
  pages_crawled: number
  pages_detected: number
  failed_pages: number
  crawl_duration_s: number
  sections: { section: string; count: number }[] | null
}

interface SourceCardProps {
  source: SourceData
  onDelete?: (sourceId: string) => void
  onReingest?: (sourceId: string) => void
}

function statusBadgeVariant(status: string): 'green' | 'amber' | 'red' | 'slate' | 'blue' {
  if (status === 'ready') return 'green'
  if (status === 'ingesting' || status === 'crawling') return 'blue'
  if (status === 'error') return 'red'
  return 'slate'
}

function formatDate(isoString: string | null): string {
  if (!isoString) return '—'
  try {
    // Backend stores UTC datetimes without timezone suffix — append 'Z' to force correct interpretation
    const utcString = /[Z+\-]\d{2}:?\d{2}$/.test(isoString) ? isoString : `${isoString}Z`
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(utcString))
  } catch {
    return isoString
  }
}

function qualityLabel(score: number): string {
  if (score >= 8) return 'Excellent'
  if (score >= 6) return 'Good'
  if (score >= 4) return 'Average'
  return 'Low'
}

function qualityTooltip(score: number, type: string): string {
  const label = qualityLabel(score)
  const isUrl = type === 'url'
  const lines = [
    `Indexing quality: ${label} (${score}/10)`,
    '',
    isUrl
      ? '• Coverage (50%): pages crawled vs detected'
      : '• Valid chunks (60%): content above minimum length',
    isUrl
      ? '• Content density (30%): chunks with substantial content'
      : '• Search score (40%): vector similarity on a test query',
    isUrl
      ? '• Search score (20%): vector similarity on a test query'
      : '',
    '',
    score >= 7
      ? 'Good quality — RAG answers will be reliable.'
      : score >= 4
        ? 'Average quality — consider re-indexing with more content.'
        : 'Low quality — re-indexing recommended.',
  ]
  return lines.filter((l) => l !== undefined).join('\n')
}

export function SourceCard({ source, onDelete, onReingest }: SourceCardProps): React.ReactElement {
  const qualityColor =
    source.quality_score === null
      ? 'text-slate-500'
      : source.quality_score >= 7
      ? 'text-green-400'
      : source.quality_score >= 4
      ? 'text-amber-400'
      : 'text-red-400'

  return (
    <div className="flex items-start gap-3 p-4 rounded-lg bg-slate-800 border border-slate-700 hover:border-slate-600 transition-colors">
      {/* Type icon */}
      <div className={`flex-shrink-0 w-8 h-8 rounded flex items-center justify-center text-xs font-bold uppercase ${source.type === 'youtube' ? 'bg-red-900/50 text-red-400' : 'bg-slate-700 text-slate-300'}`}>
        {source.type === 'youtube' ? '▶' : source.type.slice(0, 3)}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-slate-100 font-medium truncate">{source.name}</p>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {(source.status === 'crawling' || source.status === 'ingesting') && (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500" />
              </span>
            )}
            <Badge variant={statusBadgeVariant(source.status)} className="flex-shrink-0">
              {source.status}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-4 mt-1">
          <span className="text-xs text-slate-500">{formatDate(source.ingested_at)}</span>
          {source.status === 'crawling' && source.pages_detected > 0 ? (
            <span className="text-xs text-indigo-400">
              {source.pages_crawled}/{source.pages_detected} pages crawled…
            </span>
          ) : source.status === 'crawling' && source.pages_crawled > 0 ? (
            <span className="text-xs text-indigo-400">
              {source.pages_crawled} pages crawled…
            </span>
          ) : (
            <span className="text-xs text-slate-500">
              {source.chunks_count} chunk{source.chunks_count !== 1 ? 's' : ''}
            </span>
          )}
          {source.quality_score !== null && (
            <span
              className={`text-xs font-medium tabular-nums cursor-help ${qualityColor}`}
              title={qualityTooltip(source.quality_score, source.type)}
            >
              ★ {source.quality_score}/10
            </span>
          )}
        </div>

        {source.type === 'url' && source.status === 'ready' && source.pages_crawled > 0 && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <span className="text-xs text-slate-400">
              <span className="text-slate-300 font-medium">{source.pages_crawled}</span> pages indexées
            </span>
            {source.failed_pages > 0 && (
              <span className="text-xs text-amber-400">
                <span className="font-medium">{source.failed_pages}</span> échouées
              </span>
            )}
            {source.crawl_duration_s > 0 && (
              <span className="text-xs text-slate-500">
                {source.crawl_duration_s < 60
                  ? `${source.crawl_duration_s}s`
                  : `${Math.floor(source.crawl_duration_s / 60)}m${source.crawl_duration_s % 60}s`}
              </span>
            )}
          </div>
        )}

        {source.sections && source.sections.length > 0 && source.status === 'ready' && (
          <div className="mt-2">
            <p className="text-xs text-slate-500 mb-1">Sections crawlées :</p>
            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
              {source.sections.slice(0, 15).map((s) => (
                <span
                  key={s.section}
                  className="px-1.5 py-0.5 rounded text-xs bg-indigo-900/30 text-indigo-300 border border-indigo-800/50"
                  title={`${s.count} page${s.count !== 1 ? 's' : ''}`}
                >
                  {s.section.split('/').pop()} ({s.count})
                </span>
              ))}
              {source.sections.length > 15 && (
                <span className="px-1.5 py-0.5 rounded text-xs bg-slate-700 text-slate-400">
                  +{source.sections.length - 15} autres
                </span>
              )}
            </div>
          </div>
        )}

        {source.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {source.tags.map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0.5 rounded text-xs bg-slate-700 text-slate-300 border border-slate-600"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {source.bucket_name && (
          <div className="mt-2">
            <span className="px-1.5 py-0.5 rounded text-xs bg-blue-900/40 text-blue-300 border border-blue-700">
              🪣 {source.bucket_name}
            </span>
          </div>
        )}

        {(onDelete ?? onReingest) && (
          <div className="flex gap-2 mt-3">
            {onReingest && source.url && source.type === 'url' && (
              <button
                onClick={() => onReingest(source.id)}
                disabled={source.status === 'crawling' || source.status === 'ingesting'}
                className="px-2.5 py-1 text-xs rounded bg-slate-700 hover:bg-slate-600 text-slate-300 border border-slate-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ↺ Re-index (full site)
              </button>
            )}
            {onDelete && (
              <button
                onClick={() => onDelete(source.id)}
                disabled={source.status === 'crawling' || source.status === 'ingesting'}
                className="px-2.5 py-1 text-xs rounded bg-red-900/40 hover:bg-red-800/60 text-red-400 border border-red-800 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ✕ Delete
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
