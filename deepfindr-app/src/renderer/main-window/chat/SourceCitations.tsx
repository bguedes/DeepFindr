import React from 'react'
import type { Source } from '../../../../stores/useChatStore'

interface SourceCitationsProps {
  sources: Source[]
}

function formatDate(isoString: string): string {
  try {
    const utcString = /[Z+\-]\d{2}:?\d{2}$/.test(isoString) ? isoString : `${isoString}Z`
    const d = new Date(utcString)
    return d.toLocaleDateString('en-US', { day: '2-digit', month: '2-digit', year: 'numeric' })
  } catch {
    return isoString
  }
}

function isValidUrl(str: string): boolean {
  try {
    new URL(str)
    return true
  } catch {
    return false
  }
}

/**
 * Liste compacte des sources utilisées pour une réponse RAG (FR-12)
 * Affiche titre + date d'ingestion, lien cliquable si URL valide.
 */
export const SourceCitations: React.FC<SourceCitationsProps> = ({ sources }) => {
  if (!sources || sources.length === 0) return null

  return (
    <div className="mt-2 space-y-0.5">
      <p className="text-xs text-slate-500 font-medium mb-1">Sources:</p>
      {sources.map((source, i) => {
        const label = source.title || source.url || 'Unknown source'
        const dateLabel = source.ingestedAt ? formatDate(source.ingestedAt) : ''
        return (
          <div key={source.url || source.title || String(i)} className="flex items-center gap-1 text-xs text-slate-400">
            <span className="text-slate-600">•</span>
            {isValidUrl(source.url) ? (
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-200 underline underline-offset-2 truncate max-w-xs"
              >
                {label}
              </a>
            ) : (
              <span className="truncate max-w-xs">{label}</span>
            )}
            {dateLabel && <span className="text-slate-600 shrink-0">({dateLabel})</span>}
          </div>
        )
      })}
    </div>
  )
}
