/**
 * SourceManager — gestion complète des sources (Stories 2.1–2.2, FR-01 à FR-08)
 * Orchestrateur : DropZone + UrlInput → ingestion IPC → IngestionProgress → SourceCard list
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { IPC_CHANNELS } from '../../../../lib/constants'
import { useT } from '../../../../lib/i18n'
import { useSourcesStore } from '../../../../stores/useSourcesStore'
import { Spinner } from '../../shared/Spinner'
import { BucketSelector } from './BucketSelector'
import { DropZone } from './DropZone'
import { GitHubInput } from './GitHubInput'
import { IngestionProgress, IngestionResult, IngestionStatus } from './IngestionProgress'
import { SourceCard, SourceData } from './SourceCard'
import { TagSuggestion } from './TagSuggestion'
import { UrlInput } from './UrlInput'
import { YouTubeInput } from './YouTubeInput'

interface IngestionItem {
  id: string
  fileName: string
  filePath: string
  status: IngestionStatus
  result?: IngestionResult
  errorMessage?: string
}

interface IngestIpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: {
    source_id: string
    name: string
    type: string
    chunks_count: number
    quality_score: number
    ingested_at: string
    suggested_tags: string[]
    already_exists: boolean
  }
}

interface IngestUrlIpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: {
    source_id: string
    name: string
    type: string
    chunks_count: number
    pages_crawled: number
    pages_detected: number
    quality_score: number
    ingested_at: string
    suggested_tags: string[]
    already_exists: boolean
    test_query: string
  }
}

interface UrlIngestionItem {
  id: string
  url: string
  depth: number
  status: IngestionStatus
  result?: IngestionResult & { pagesCount?: number; testQuery?: string }
  errorMessage?: string
}

interface GitHubIngestionItem {
  id: string
  repoUrl: string
  status: IngestionStatus
  result?: IngestionResult & { filesCount?: number }
  errorMessage?: string
}

interface YouTubeIngestionItem {
  id: string
  url: string
  status: IngestionStatus
  result?: IngestionResult
  errorMessage?: string
}

interface IngestGitHubIpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: {
    source_id: string
    name: string
    type: string
    files_indexed: number
    chunks_count: number
    quality_score: number
    ingested_at: string
    suggested_tags: string[]
    already_exists: boolean
  }
}

interface ListIpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: SourceData[]
}

export default function SourceManager(): React.ReactElement {
  const t = useT()
  const { isIngesting } = useSourcesStore()
  const [sources, setSources] = useState<SourceData[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [ingestions, setIngestions] = useState<IngestionItem[]>([])
  const [urlIngestions, setUrlIngestions] = useState<UrlIngestionItem[]>([])
  const [githubIngestions, setGithubIngestions] = useState<GitHubIngestionItem[]>([])
  const [youtubeIngestions, setYoutubeIngestions] = useState<YouTubeIngestionItem[]>([])
  const [selectedBucketId, setSelectedBucketId] = useState<string | null>(null)
  const mountedRef = useRef(true)

  // Load source list on mount
  useEffect(() => {
    mountedRef.current = true
    void loadSources()
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Poll sources list every 4s while any URL ingestion is crawling in background
  useEffect(() => {
    const hasCrawling = urlIngestions.some((i) => i.status === 'crawling')
    if (!hasCrawling) return

    const interval = setInterval(async () => {
      if (!mountedRef.current) return
      const result = (await window.api.invoke(IPC_CHANNELS.SOURCES_LIST)) as ListIpcResponse
      if (!mountedRef.current || !result.success || !result.data) return

      setSources(result.data)

      // Update crawling items whose source is now ready or errored
      setUrlIngestions((prev) =>
        prev.map((item) => {
          if (item.status !== 'crawling' || !item.result?.sourceId) return item
          const src = result.data!.find((s) => s.id === item.result!.sourceId)
          if (!src) return item
          if (src.status === 'ready') {
            return {
              ...item,
              status: 'success' as const,
              result: {
                ...item.result,
                chunksCount: src.chunks_count,
                qualityScore: src.quality_score ?? 0,
              },
            }
          }
          if (src.status === 'error') {
            return { ...item, status: 'error' as const, errorMessage: 'Crawl failed — see backend logs' }
          }
          return item
        })
      )
    }, 4000)

    return () => clearInterval(interval)
  }, [urlIngestions])

  const loadSources = useCallback(async () => {
    setLoadingList(true)
    setListError(null)
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.SOURCES_LIST)) as ListIpcResponse
      if (!mountedRef.current) return
      if (result.success && result.data) {
        setSources(result.data)
      } else {
        setListError(result.message ?? t('sources_error_loading'))
      }
    } catch {
      if (!mountedRef.current) return
      // Ne pas afficher l'erreur réseau brute — ServicesStatus indique déjà si le backend est arrêté
    } finally {
      if (mountedRef.current) setLoadingList(false)
    }
  }, [])

  const handleFilesSelected = useCallback(
    async (filePaths: string[]) => {
      // Add all files as "ingesting" immediately
      const newItems: IngestionItem[] = filePaths.map((fp) => ({
        id: `${Date.now()}-${fp}`,
        fileName: fp.split('/').pop() ?? fp,
        filePath: fp,
        status: 'ingesting',
      }))
      setIngestions((prev) => [...newItems, ...prev])

      // Snapshot bucket selection at time of ingestion (stable across async loop)
      const bucketId = selectedBucketId

      // Ingest sequentially to avoid overloading Docling
      for (const item of newItems) {
        try {
          const result = (await window.api.invoke('sources:ingest', {
            filePath: item.filePath,
            bucketId: bucketId,
          })) as IngestIpcResponse

          if (!mountedRef.current) return

          if (result.success && result.data) {
            const ingResult: IngestionResult = {
              sourceId: result.data.source_id,
              name: result.data.name,
              type: result.data.type,
              chunksCount: result.data.chunks_count,
              qualityScore: result.data.quality_score,
              suggestedTags: result.data.suggested_tags,
              alreadyExists: result.data.already_exists,
            }
            setIngestions((prev) =>
              prev.map((i) =>
                i.id === item.id
                  ? {
                      ...i,
                      status: result.data!.already_exists ? 'duplicate' : 'success',
                      result: ingResult,
                    }
                  : i
              )
            )
          } else {
            setIngestions((prev) =>
              prev.map((i) =>
                i.id === item.id
                  ? { ...i, status: 'error', errorMessage: result.message ?? t('sources_error_ingest') }
                  : i
              )
            )
          }
        } catch (err) {
          if (!mountedRef.current) return
          setIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? {
                    ...i,
                    status: 'error',
                    errorMessage: err instanceof Error ? err.message : t('sources_error_network'),
                  }
                : i
            )
          )
        }
      }

      // Refresh list after all ingestions
      void loadSources()
    },
    [loadSources, selectedBucketId]
  )

  const handleUrlSubmit = useCallback(
    async (url: string, depth: number) => {
      const item: UrlIngestionItem = {
        id: `url-${Date.now()}-${url}`,
        url,
        depth,
        status: 'ingesting',
      }
      setUrlIngestions((prev) => [item, ...prev])

      try {
        const result = (await window.api.invoke(IPC_CHANNELS.SOURCES_INGEST_URL, {
          url,
          depth,
          bucketId: selectedBucketId,
        })) as IngestUrlIpcResponse

        if (!mountedRef.current) return

        if (result.success && result.data) {
          const data = result.data
          const ingResult: IngestionResult & { pagesCount?: number; testQuery?: string } = {
            sourceId: data.source_id,
            name: data.name,
            type: data.type,
            chunksCount: data.chunks_count,
            qualityScore: data.quality_score,
            suggestedTags: data.suggested_tags,
            alreadyExists: data.already_exists,
            pagesCount: data.pages_crawled,
            testQuery: data.test_query,
          }
          // Background mode: chunks_count=0 and not already_exists → crawling in progress
          const isBackground = !data.already_exists && data.chunks_count === 0
          setUrlIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? {
                    ...i,
                    status: data.already_exists ? 'duplicate' : isBackground ? 'crawling' : 'success',
                    result: ingResult,
                  }
                : i
            )
          )
          void loadSources()
        } else {
          setUrlIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? { ...i, status: 'error', errorMessage: result.message ?? t('sources_error_crawl') }
                : i
            )
          )
        }
      } catch (err) {
        if (!mountedRef.current) return
        setUrlIngestions((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  status: 'error',
                  errorMessage: err instanceof Error ? err.message : 'Network error',
                }
              : i
          )
        )
      }
    },
    [loadSources, selectedBucketId]
  )

  const handleGitHubSubmit = useCallback(
    async (repoUrl: string) => {
      const item: GitHubIngestionItem = {
        id: `gh-${Date.now()}-${repoUrl}`,
        repoUrl,
        status: 'ingesting',
      }
      setGithubIngestions((prev) => [item, ...prev])

      try {
        const result = (await window.api.invoke('sources:ingest-github', {
          repoUrl,
          bucketId: selectedBucketId,
        })) as IngestGitHubIpcResponse

        if (!mountedRef.current) return

        if (result.success && result.data) {
          const ingResult: IngestionResult & { filesCount?: number } = {
            sourceId: result.data.source_id,
            name: result.data.name,
            type: result.data.type,
            chunksCount: result.data.chunks_count,
            qualityScore: result.data.quality_score,
            suggestedTags: result.data.suggested_tags,
            alreadyExists: result.data.already_exists,
            filesCount: result.data.files_indexed,
          }
          setGithubIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? {
                    ...i,
                    status: result.data!.already_exists ? 'duplicate' : 'success',
                    result: ingResult,
                  }
                : i
            )
          )
        } else {
          setGithubIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? { ...i, status: 'error', errorMessage: result.message ?? t('sources_error_github') }
                : i
            )
          )
        }
      } catch (err) {
        if (!mountedRef.current) return
        setGithubIngestions((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  status: 'error',
                  errorMessage: err instanceof Error ? err.message : 'Network error',
                }
              : i
          )
        )
      }

      void loadSources()
    },
    [loadSources, selectedBucketId]
  )

  const handleDelete = useCallback(
    async (sourceId: string) => {
      try {
        await window.api.invoke(IPC_CHANNELS.SOURCES_DELETE, { sourceId })
        setSources((prev) => prev.filter((s) => s.id !== sourceId))
      } catch {
        // ignore — source list will reflect truth on next refresh
      }
    },
    []
  )

  const handleReingest = useCallback(
    async (sourceId: string) => {
      const source = sources.find((s) => s.id === sourceId)
      if (!source?.url) return
      // Delete then re-ingest at depth 1 (single page) or full site based on original
      try {
        await window.api.invoke(IPC_CHANNELS.SOURCES_DELETE, { sourceId })
        setSources((prev) => prev.filter((s) => s.id !== sourceId))
        void handleUrlSubmit(source.url, 2)
      } catch {
        // ignore
      }
    },
    [sources, handleUrlSubmit]
  )

  const handleYouTubeSubmit = useCallback(
    async (url: string) => {
      const item: YouTubeIngestionItem = {
        id: `yt-${Date.now()}-${url}`,
        url,
        status: 'ingesting',
      }
      setYoutubeIngestions((prev) => [item, ...prev])

      try {
        const result = (await window.api.invoke(IPC_CHANNELS.SOURCES_INGEST_YOUTUBE, {
          url,
          bucketId: selectedBucketId,
        })) as { success: boolean; message?: string; data?: {
          source_id: string; name: string; type: string
          chunks_count: number; quality_score: number
          ingested_at: string; suggested_tags: string[]; already_exists: boolean
        }}

        if (!mountedRef.current) return

        if (result.success && result.data) {
          const d = result.data
          setYoutubeIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? {
                    ...i,
                    status: d.already_exists ? 'duplicate' : 'success',
                    result: {
                      sourceId: d.source_id,
                      name: d.name,
                      type: d.type,
                      chunksCount: d.chunks_count,
                      qualityScore: d.quality_score,
                      suggestedTags: d.suggested_tags,
                      alreadyExists: d.already_exists,
                    },
                  }
                : i
            )
          )
        } else {
          setYoutubeIngestions((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? { ...i, status: 'error', errorMessage: result.message ?? 'YouTube indexing failed' }
                : i
            )
          )
        }
      } catch (err) {
        if (!mountedRef.current) return
        setYoutubeIngestions((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? { ...i, status: 'error', errorMessage: err instanceof Error ? err.message : 'Network error' }
              : i
          )
        )
      }

      void loadSources()
    },
    [loadSources, selectedBucketId]
  )

  // Block new ingestion if local state is active OR if global store detects crawling in backend
  const hasActiveIngestions =
    isIngesting ||
    ingestions.some((i) => i.status === 'ingesting') ||
    urlIngestions.some((i) => i.status === 'ingesting' || i.status === 'crawling') ||
    githubIngestions.some((i) => i.status === 'ingesting') ||
    youtubeIngestions.some((i) => i.status === 'ingesting')

  return (
    <div className="flex flex-col h-full p-6 gap-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-slate-100">{t('sources_title')}</h2>
        <button
          onClick={() => void loadSources()}
          disabled={loadingList}
          className="text-xs text-slate-400 hover:text-slate-300 disabled:opacity-50 flex items-center gap-1.5"
          aria-label={t('sources_refresh')}
        >
          {loadingList ? <Spinner size="sm" /> : '↻'} {t('sources_refresh')}
        </button>
      </div>

      {/* Global crawling banner — visible on return even after navigation */}
      {isIngesting && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-indigo-950/60 border border-indigo-700/50">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-indigo-500" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-indigo-200 font-medium">Indexing in progress…</p>
            <p className="text-xs text-indigo-400 mt-0.5">
              Crawling and embedding running in background. Forms are disabled until complete.
              Real-time updates in the source list below.
            </p>
          </div>
        </div>
      )}

      {/* Bucket selector */}
      <div className="flex items-center gap-3">
        <label className="text-xs text-slate-500 uppercase tracking-wide font-medium whitespace-nowrap">
          {t('sources_bucket_label')}
        </label>
        <BucketSelector
          value={selectedBucketId}
          onChange={setSelectedBucketId}
          disabled={hasActiveIngestions}
        />
      </div>

      {/* Drop zone — fichiers locaux */}
      <DropZone onFilesSelected={handleFilesSelected} disabled={hasActiveIngestions} />

      {/* URL input — ingestion web */}
      <div className="flex flex-col gap-2">
        <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{t('sources_index_url')}</p>
        <UrlInput onUrlSubmit={handleUrlSubmit} disabled={hasActiveIngestions} />
      </div>

      {/* GitHub input — ingestion repo public */}
      <div className="flex flex-col gap-2">
        <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{t('sources_index_github')}</p>
        <GitHubInput onSubmit={handleGitHubSubmit} disabled={hasActiveIngestions} />
      </div>

      {/* YouTube input — transcript indexing */}
      <div className="flex flex-col gap-2">
        <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">INDEX A YOUTUBE VIDEO</p>
        <YouTubeInput onSubmit={handleYouTubeSubmit} disabled={hasActiveIngestions} />
      </div>

      {/* Ingestion progress items — fichiers */}
      {ingestions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{t('sources_files_progress')}</p>
          {ingestions.map((item) => (
            <div key={item.id}>
              <IngestionProgress
                fileName={item.fileName}
                status={item.status}
                result={item.result}
                errorMessage={item.errorMessage}
              />
              {item.status === 'success' && item.result && item.result.suggestedTags.length > 0 && (
                <div className="px-3 pb-3 bg-slate-800 border-x border-b border-slate-700 rounded-b-md -mt-1">
                  <TagSuggestion suggestedTags={item.result.suggestedTags} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* URL ingestion progress */}
      {urlIngestions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{t('sources_urls_progress')}</p>
          {urlIngestions.map((item) => (
            <div key={item.id}>
              <IngestionProgress
                fileName={item.url}
                status={item.status}
                result={item.result}
                errorMessage={item.errorMessage}
              />
              {item.status === 'success' && item.result && (
                <div className="px-3 pb-3 bg-slate-800 border-x border-b border-slate-700 rounded-b-md -mt-1 space-y-2">
                  {item.result.pagesCount !== undefined && (
                    <p className="text-xs text-slate-500">
                      {item.result.pagesCount} page{item.result.pagesCount !== 1 ? 's' : ''} crawled
                      {' · '}
                      {item.result.chunksCount} chunks
                    </p>
                  )}
                  {item.result.testQuery && (
                    <p className="text-xs text-slate-400 italic truncate">
                      {t('sources_test_query_label')} {item.result.testQuery}
                    </p>
                  )}
                  {item.result.suggestedTags.length > 0 && (
                    <TagSuggestion suggestedTags={item.result.suggestedTags} />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* GitHub ingestion progress */}
      {githubIngestions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{t('sources_github_progress')}</p>
          {githubIngestions.map((item) => (
            <div key={item.id}>
              <IngestionProgress
                fileName={item.repoUrl}
                status={item.status}
                result={item.result}
                errorMessage={item.errorMessage}
              />
              {item.status === 'success' && item.result && (
                <div className="px-3 pb-3 bg-slate-800 border-x border-b border-slate-700 rounded-b-md -mt-1 space-y-2">
                  {item.result.filesCount !== undefined && (
                    <p className="text-xs text-slate-500">
                      {item.result.filesCount} file{item.result.filesCount !== 1 ? 's' : ''} indexed
                      {' · '}
                      {item.result.chunksCount} chunks
                    </p>
                  )}
                  {item.result.suggestedTags.length > 0 && (
                    <TagSuggestion suggestedTags={item.result.suggestedTags} />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* YouTube ingestion progress */}
      {youtubeIngestions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">YouTube indexing</p>
          {youtubeIngestions.map((item) => (
            <div key={item.id}>
              <IngestionProgress
                fileName={item.url}
                status={item.status}
                result={item.result}
                errorMessage={item.errorMessage}
              />
              {item.status === 'success' && item.result && item.result.suggestedTags.length > 0 && (
                <div className="px-3 pb-3 bg-slate-800 border-x border-b border-slate-700 rounded-b-md -mt-1">
                  <TagSuggestion suggestedTags={item.result.suggestedTags} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Source list */}
      <div className="flex-1 flex flex-col min-h-0">
        <p className="text-xs text-slate-500 uppercase tracking-wide font-medium mb-3">
          {t('sources_indexed')}
          {sources.length > 0 && (
            <span className="ml-2 text-slate-400 normal-case">({sources.length})</span>
          )}
        </p>

        {loadingList && sources.length === 0 && (
          <div className="flex items-center justify-center flex-1">
            <Spinner size="md" />
          </div>
        )}

        {listError && (
          <div className="p-3 rounded-md bg-red-900/20 border border-red-800 text-red-400 text-sm">
            {listError}
          </div>
        )}

        {!loadingList && !listError && sources.length === 0 && (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-slate-500 text-sm text-center">
              {t('sources_empty')}<br />
              <span className="text-slate-600">{t('sources_empty_hint')}</span>
            </p>
          </div>
        )}

        {sources.length > 0 && (
          <div className="space-y-2 overflow-y-auto pr-1">
            {sources.map((source) => (
              <SourceCard
                key={source.id}
                source={source}
                onDelete={handleDelete}
                onReingest={handleReingest}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
