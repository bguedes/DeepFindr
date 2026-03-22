/**
 * KBMetrics — métriques globales de la base de connaissances (Story 2.4, AC2)
 * Calcule localement depuis la liste des sources passée en props.
 */
import React from 'react'

import { SourceData } from '../sources/SourceCard'
import { Spinner } from '../../shared/Spinner'

interface KBMetricsProps {
  sources: SourceData[]
  loading?: boolean
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const utcString = /[Z+\-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`
  const d = new Date(utcString)
  return (
    `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getFullYear()}` +
    ` ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
  )
}

export function KBMetrics({ sources, loading = false }: KBMetricsProps): React.ReactElement {
  const totalSources = sources.length
  const totalChunks = sources.reduce((acc, s) => acc + s.chunks_count, 0)
  const totalPages = sources.reduce((acc, s) => acc + (s.pages_crawled ?? 0), 0)
  const lastIngested = sources.length > 0 ? sources[0].ingested_at : null

  const metrics = [
    { label: 'Sources indexées', value: loading ? null : totalSources.toString() },
    { label: 'Pages indexées', value: loading ? null : totalPages > 0 ? totalPages.toString() : '—' },
    { label: 'Chunks totaux', value: loading ? null : totalChunks.toString() },
    { label: 'Dernière ingestion', value: loading ? null : formatDate(lastIngested) },
  ]

  return (
    <div className="grid grid-cols-4 gap-4">
      {metrics.map((m) => (
        <div
          key={m.label}
          className="bg-slate-800 border border-slate-700 rounded-lg p-4 flex flex-col gap-1"
        >
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{m.label}</p>
          {m.value === null ? (
            <div className="flex items-center h-7">
              <Spinner size="sm" />
            </div>
          ) : (
            <p className="text-xl font-semibold text-slate-100 truncate">{m.value}</p>
          )}
        </div>
      ))}
    </div>
  )
}
