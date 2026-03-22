/**
 * Dashboard — FR-37 à FR-40 (Stories 2.4, 2.5)
 * Orchestrateur : KBMetrics + SourcesTable + TestQuery + ServicesStatus
 * Story 1.4 : panneau de diagnostic ServicesStatus conservé.
 * Story 2.5 : suppression et réingestion des sources.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { IPC_CHANNELS } from '../../../../lib/constants'
import { useT } from '../../../../lib/i18n'
import { SourceData } from '../sources/SourceCard'
import BucketManager from './BucketManager'
import { ExportImport } from './ExportImport'
import { KBMetrics } from './KBMetrics'
import { ServicesStatus } from './ServicesStatus'
import { SourcesTable } from './SourcesTable'
import { TestQuery } from './TestQuery'

interface ListIpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: SourceData[]
}

interface ActionIpcResponse {
  success: boolean
  error?: string
  message?: string
}

type DashboardTab = 'sources' | 'buckets' | 'transfer'

export default function Dashboard(): React.ReactElement {
  const t = useT()
  const [activeTab, setActiveTab] = useState<DashboardTab>('sources')
  const [sources, setSources] = useState<SourceData[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [reingestError, setReingestError] = useState<string | null>(null)
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set())
  const [testQuerySource, setTestQuerySource] = useState<SourceData | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    void loadSources()
    return () => {
      mountedRef.current = false
    }
  }, [])

  const loadSources = useCallback(async () => {
    setLoading(true)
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
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  // Poll every 4s while any source is actively crawling/ingesting to show live progress.
  // Use a derived boolean as dep — only changes when crawling state starts/stops, not on every poll.
  const hasActiveSources = sources.some((s) => s.status === 'crawling' || s.status === 'ingesting')
  useEffect(() => {
    if (!hasActiveSources) return
    const interval = setInterval(() => { void loadSources() }, 4000)
    return () => clearInterval(interval)
  }, [hasActiveSources, loadSources])

  const handleTestQuery = useCallback((source: SourceData) => {
    setTestQuerySource(source)
  }, [])

  const handleCloseTestQuery = useCallback(() => {
    setTestQuerySource(null)
  }, [])

  const handleDelete = useCallback(async (source: SourceData) => {
    if (processingIds.has(source.id)) return
    setDeleteError(null)
    setProcessingIds((prev) => new Set(prev).add(source.id))
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.SOURCES_DELETE, { sourceId: source.id })) as ActionIpcResponse
      if (!mountedRef.current) return
      if (result.success) {
        void loadSources()
      } else {
        setDeleteError(result.message ?? 'Deletion failed')
      }
    } catch (err) {
      if (mountedRef.current) {
        setDeleteError(err instanceof Error ? err.message : 'Network error')
      }
    } finally {
      if (mountedRef.current) {
        setProcessingIds((prev) => { const next = new Set(prev); next.delete(source.id); return next })
      }
    }
  }, [loadSources, processingIds])

  const handleReingest = useCallback(async (source: SourceData) => {
    if (processingIds.has(source.id)) return
    setReingestError(null)
    setProcessingIds((prev) => new Set(prev).add(source.id))
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.SOURCES_REINGEST, { sourceId: source.id })) as ActionIpcResponse
      if (!mountedRef.current) return
      if (result.success) {
        void loadSources()
      } else {
        setReingestError(result.message ?? 'Re-indexing failed')
      }
    } catch (err) {
      if (mountedRef.current) {
        setReingestError(err instanceof Error ? err.message : 'Network error')
      }
    } finally {
      if (mountedRef.current) {
        setProcessingIds((prev) => { const next = new Set(prev); next.delete(source.id); return next })
      }
    }
  }, [loadSources, processingIds])

  return (
    <div className="flex flex-col h-full p-6 gap-6 overflow-y-auto">
      <h2 className="text-xl font-semibold text-slate-100">Dashboard</h2>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-700 -mb-2">
        {(['sources', 'buckets', 'transfer'] as DashboardTab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              activeTab === tab
                ? 'bg-slate-800 text-slate-100 border border-b-0 border-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab === 'sources' ? t('dashboard_tab_sources') : tab === 'buckets' ? t('dashboard_tab_buckets') : 'Transfer'}
          </button>
        ))}
      </div>

      {activeTab === 'buckets' ? (
        <BucketManager />
      ) : activeTab === 'transfer' ? (
        <ExportImport />
      ) : (
        <>
      <ServicesStatus />

      <KBMetrics sources={sources} loading={loading} />

      {listError && (
        <div className="p-3 rounded-md bg-red-900/20 border border-red-800 text-red-400 text-sm">
          {listError}
        </div>
      )}

      {deleteError && (
        <div className="p-3 rounded-md bg-red-900/20 border border-red-800 text-red-400 text-sm">
          {t('dashboard_delete_failed')}: {deleteError}
        </div>
      )}

      {reingestError && (
        <div className="p-3 rounded-md bg-amber-900/20 border border-amber-800 text-amber-400 text-sm">
          {t('dashboard_reingest_failed')}: {reingestError}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">
          {t('dashboard_indexed_sources')}
          {sources.length > 0 && (
            <span className="ml-2 text-slate-400 normal-case">({sources.length})</span>
          )}
        </p>
        <SourcesTable
          sources={sources}
          onTestQuery={handleTestQuery}
          onDelete={handleDelete}
          onReingest={handleReingest}
          loading={loading}
          processingIds={processingIds}
        />
      </div>

      {testQuerySource && (
        <TestQuery source={testQuerySource} onClose={handleCloseTestQuery} />
      )}
        </>
      )}
    </div>
  )
}
