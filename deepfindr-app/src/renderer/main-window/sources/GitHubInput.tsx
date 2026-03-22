/**
 * GitHubInput — saisie et validation d'une URL de dépôt GitHub public (Story 2.3, FR-02)
 * Valide : format https://github.com/owner/repo
 * Soumet : appelle onSubmit(repoUrl) puis reset le champ
 */
import React, { useState } from 'react'
import { useT } from '../../../../lib/i18n'

const GITHUB_REPO_REGEX = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+$/i

interface GitHubInputProps {
  onSubmit: (repoUrl: string) => void
  disabled?: boolean
}

export function GitHubInput({ onSubmit, disabled = false }: GitHubInputProps): React.ReactElement {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const t = useT()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()

    if (!GITHUB_REPO_REGEX.test(trimmed)) {
      setError(t('github_invalid'))
      return
    }

    setError(null)
    onSubmit(trimmed)
    setUrl('')
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          type="url"
          aria-label={t('github_aria')}
          placeholder="https://github.com/owner/repo"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            if (error) setError(null)
          }}
          disabled={disabled}
          className="flex-1 px-3 py-2 text-sm bg-slate-700 border border-slate-600 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-slate-400 disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          disabled={disabled || url.trim() === ''}
          className="px-4 py-2 text-sm font-medium bg-slate-600 hover:bg-slate-500 text-slate-100 rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {t('github_index')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </form>
  )
}
