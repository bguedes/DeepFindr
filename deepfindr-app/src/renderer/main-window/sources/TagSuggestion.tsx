/**
 * TagSuggestion — affiche les tags suggérés par le pipeline et permet leur sélection (Story 2.1, FR-06)
 * Les tags sélectionnés sont appliqués à la source via updateSourceTags (Story 2.5)
 * Pour l'instant : affichage informatif uniquement — sélection stockée localement
 */
import React, { useState } from 'react'

interface TagSuggestionProps {
  suggestedTags: string[]
  onTagsChange?: (selectedTags: string[]) => void
}

export function TagSuggestion({ suggestedTags, onTagsChange }: TagSuggestionProps): React.ReactElement | null {
  const [selected, setSelected] = useState<Set<string>>(new Set(suggestedTags))

  if (suggestedTags.length === 0) return null

  const toggleTag = (tag: string): void => {
    const next = new Set(selected)
    if (next.has(tag)) {
      next.delete(tag)
    } else {
      next.add(tag)
    }
    setSelected(next)
    onTagsChange?.(Array.from(next))
  }

  return (
    <div className="mt-2">
      <p className="text-xs text-slate-500 mb-1.5">Suggested tags</p>
      <div className="flex flex-wrap gap-1.5">
        {suggestedTags.map((tag) => {
          const isSelected = selected.has(tag)
          return (
            <button
              key={tag}
              onClick={() => toggleTag(tag)}
              className={`
                px-2 py-0.5 rounded-full text-xs font-medium transition-colors
                ${
                  isSelected
                    ? 'bg-indigo-600 text-white border border-indigo-500'
                    : 'bg-slate-700 text-slate-400 border border-slate-600 hover:border-slate-500 hover:text-slate-300'
                }
              `}
              aria-pressed={isSelected}
            >
              {tag}
            </button>
          )
        })}
      </div>
    </div>
  )
}
