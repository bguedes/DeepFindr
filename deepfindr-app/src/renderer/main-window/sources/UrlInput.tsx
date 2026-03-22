/**
 * UrlInput — Saisie URL + sélection portée de crawl (Story 2.2, FR-02)
 * Valide l'URL côté renderer avant envoi IPC.
 */
import React, { useState } from 'react'
import { useT } from '../../../../lib/i18n'

interface UrlInputProps {
  onUrlSubmit: (url: string, depth: number) => void
  disabled?: boolean
}

const URL_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i

export function UrlInput({ onUrlSubmit, disabled = false }: UrlInputProps): React.ReactElement {
  const [url, setUrl] = useState('')
  const [depth, setDepth] = useState<1 | 2>(1)
  const [urlError, setUrlError] = useState<string | null>(null)
  const t = useT()

  const validate = (value: string): boolean => {
    if (!value.trim()) {
      setUrlError(t('url_required'))
      return false
    }
    if (!URL_REGEX.test(value.trim())) {
      setUrlError(t('url_invalid'))
      return false
    }
    setUrlError(null)
    return true
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (validate(url)) {
      onUrlSubmit(url.trim(), depth)
      setUrl('')
      setDepth(1)
    }
  }

  const handleUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUrl(e.target.value)
    if (urlError) setUrlError(null)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <div className="flex-1 flex flex-col gap-1">
          <input
            type="url"
            value={url}
            onChange={handleUrlChange}
            placeholder="https://docs.example.com"
            disabled={disabled}
            aria-label={t('url_aria')}
            aria-invalid={urlError !== null}
            className={`
              w-full px-3 py-2 rounded-md text-sm bg-slate-800 border text-slate-100
              placeholder-slate-500 outline-none
              focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30
              disabled:opacity-50 disabled:cursor-not-allowed
              ${urlError ? 'border-red-600' : 'border-slate-600'}
            `}
          />
          {urlError && (
            <span className="text-xs text-red-400" role="alert">
              {urlError}
            </span>
          )}
        </div>

        <select
          value={depth}
          onChange={(e) => setDepth(Number(e.target.value) as 1 | 2)}
          disabled={disabled}
          aria-label={t('url_depth_aria')}
          className="px-2 py-2 rounded-md text-sm bg-slate-800 border border-slate-600
            text-slate-300 outline-none focus:border-blue-500
            disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <option value={1}>{t('url_depth_this_page')}</option>
          <option value={2}>{t('url_depth_full_site')}</option>
        </select>

        <button
          type="submit"
          disabled={disabled || !url.trim()}
          className="px-4 py-2 rounded-md text-sm font-medium bg-blue-600 text-white
            hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed
            transition-colors"
        >
          {t('url_crawl')}
        </button>
      </div>
    </form>
  )
}
