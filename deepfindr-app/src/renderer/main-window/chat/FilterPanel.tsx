/**
 * Panneau de filtres RAG — Story 3.5
 * Permet de filtrer par source, type, tags, et plage de dates d'ingestion.
 */
import React from 'react'
import type { Source } from '../../../../stores/useSourcesStore'

export interface ChatFilters {
  type?: string       // 'pdf' | 'url' | 'github' | 'md' | 'docx' | 'pptx'
  source_id?: string  // id de source spécifique
  tags?: string[]     // filtre tags (OR)
  date_from?: string  // ISO 8601
  date_to?: string    // ISO 8601
}

interface FilterPanelProps {
  filters: ChatFilters
  onFiltersChange: (filters: ChatFilters) => void
  sources: Source[]
}

const DOC_TYPES = ['pdf', 'url', 'github', 'md', 'docx', 'pptx'] as const

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  onFiltersChange,
  sources,
}) => {
  // Tags disponibles dédupliqués depuis les sources
  const availableTags = [...new Set(sources.flatMap((s) => s.tags))].sort()

  const hasActiveFilters =
    !!filters.type ||
    !!filters.source_id ||
    (filters.tags?.length ?? 0) > 0 ||
    !!filters.date_from ||
    !!filters.date_to

  function toggleTag(tag: string): void {
    const current = filters.tags ?? []
    const updated = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag]
    onFiltersChange({ ...filters, tags: updated.length > 0 ? updated : undefined })
  }

  return (
    <div className="border border-slate-700 rounded-lg bg-slate-800 px-4 py-3 flex flex-col gap-3 text-sm">
      {/* Section Source */}
      <div className="flex flex-col gap-1">
        <label className="text-slate-400 text-xs font-medium">Source</label>
        <select
          value={filters.source_id ?? ''}
          onChange={(e) =>
            onFiltersChange({ ...filters, source_id: e.target.value || undefined })
          }
          className="bg-slate-900 border border-slate-600 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none focus:border-indigo-500"
          aria-label="Filter by source"
        >
          <option value="">— All sources —</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Section Type */}
      <div className="flex flex-col gap-1">
        <label className="text-slate-400 text-xs font-medium">Document type</label>
        <select
          value={filters.type ?? ''}
          onChange={(e) =>
            onFiltersChange({ ...filters, type: e.target.value || undefined })
          }
          className="bg-slate-900 border border-slate-600 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none focus:border-indigo-500"
          aria-label="Filter by type"
        >
          <option value="">— All types —</option>
          {DOC_TYPES.map((t) => (
            <option key={t} value={t}>
              {t.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {/* Section Tags */}
      {availableTags.length > 0 && (
        <div className="flex flex-col gap-1">
          <label className="text-slate-400 text-xs font-medium">Tags</label>
          <div className="flex flex-wrap gap-1">
            {availableTags.map((tag) => {
              const active = filters.tags?.includes(tag) ?? false
              return (
                <button
                  key={tag}
                  onClick={() => toggleTag(tag)}
                  className={`px-2 py-0.5 rounded-full text-xs border transition-colors ${
                    active
                      ? 'bg-indigo-700 border-indigo-500 text-white'
                      : 'bg-slate-900 border-slate-600 text-slate-400 hover:border-slate-400'
                  }`}
                  aria-label={`Tag ${tag}`}
                >
                  {tag}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Section Date d'ingestion */}
      <div className="flex flex-col gap-1">
        <label className="text-slate-400 text-xs font-medium">Indexing date</label>
        <div className="flex gap-2 items-center">
          <input
            type="date"
            value={filters.date_from?.slice(0, 10) ?? ''}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                date_from: e.target.value ? `${e.target.value}T00:00:00Z` : undefined,
              })
            }
            className="flex-1 bg-slate-900 border border-slate-600 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none focus:border-indigo-500"
            aria-label="Depuis"
          />
          <span className="text-slate-500 text-xs">→</span>
          <input
            type="date"
            value={filters.date_to?.slice(0, 10) ?? ''}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                date_to: e.target.value ? `${e.target.value}T23:59:59Z` : undefined,
              })
            }
            className="flex-1 bg-slate-900 border border-slate-600 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none focus:border-indigo-500"
            aria-label="Until"
          />
        </div>
      </div>

      {/* Bouton reset */}
      {hasActiveFilters && (
        <button
          onClick={() => onFiltersChange({})}
          className="self-start text-xs text-indigo-400 hover:text-indigo-300 underline"
          aria-label="Reset all filters"
        >
          Reset all filters
        </button>
      )}
    </div>
  )
}
