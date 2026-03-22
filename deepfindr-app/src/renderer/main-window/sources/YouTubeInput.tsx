/**
 * YouTubeInput — YouTube video URL input for transcript indexing
 * Validates YouTube URL format before submitting.
 */
import React, { useState } from 'react'

interface YouTubeInputProps {
  onSubmit: (url: string) => void
  disabled?: boolean
}

const YT_REGEX = /^https?:\/\/(www\.)?(youtube\.com\/(watch\?.*v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/

function isYouTubeUrl(url: string): boolean {
  return YT_REGEX.test(url.trim())
}

export function YouTubeInput({ onSubmit, disabled = false }: YouTubeInputProps): React.ReactElement {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) {
      setError('Please enter a YouTube URL')
      return
    }
    if (!isYouTubeUrl(trimmed)) {
      setError('Invalid YouTube URL — paste a youtube.com or youtu.be link')
      return
    }
    setError(null)
    onSubmit(trimmed)
    setUrl('')
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <input
          type="url"
          value={url}
          onChange={(e) => { setUrl(e.target.value); if (error) setError(null) }}
          placeholder="https://www.youtube.com/watch?v=..."
          disabled={disabled}
          aria-label="YouTube video URL"
          aria-invalid={error !== null}
          className={`
            flex-1 px-3 py-2 rounded-md text-sm bg-slate-800 border text-slate-100
            placeholder-slate-500 outline-none
            focus:border-red-500 focus:ring-1 focus:ring-red-500/30
            disabled:opacity-50 disabled:cursor-not-allowed
            ${error ? 'border-red-600' : 'border-slate-600'}
          `}
        />
        <button
          type="submit"
          disabled={disabled || !url.trim()}
          className="px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white
            hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed
            transition-colors whitespace-nowrap"
        >
          Index
        </button>
      </div>
      {error && (
        <span className="text-xs text-red-400" role="alert">{error}</span>
      )}
    </form>
  )
}
