/**
 * ExportImport — export and import the full knowledge base as a .dfexport file
 * Export: sources metadata + Qdrant vectors → gzip JSON → native save dialog
 * Import: open file dialog → POST to backend → sources + vectors imported
 */
import React, { useState } from 'react'
import { IPC_CHANNELS } from '../../../../lib/constants'

type ExportState = 'idle' | 'loading' | 'success' | 'error'
type ImportState = 'idle' | 'loading' | 'success' | 'error'

interface ImportResult {
  buckets_imported: number
  sources_imported: number
  sources_skipped: number
  vectors_imported: number
}

interface ExportIpcResult {
  success: boolean
  canceled?: boolean
  filePath?: string
  sizeKb?: number
  error?: string
}

interface ImportIpcResult {
  success: boolean
  canceled?: boolean
  data?: ImportResult
  error?: string
}

export function ExportImport(): React.ReactElement {
  const [exportState, setExportState] = useState<ExportState>('idle')
  const [exportInfo, setExportInfo] = useState<{ filePath: string; sizeKb: number } | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  const [importState, setImportState] = useState<ImportState>('idle')
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  const handleExport = async (): Promise<void> => {
    setExportState('loading')
    setExportInfo(null)
    setExportError(null)
    try {
      const res = (await window.api.invoke(IPC_CHANNELS.EXPORT_DATA)) as ExportIpcResult
      if (res.canceled) { setExportState('idle'); return }
      if (res.success && res.filePath && res.sizeKb !== undefined) {
        setExportState('success')
        setExportInfo({ filePath: res.filePath, sizeKb: res.sizeKb })
      } else {
        setExportState('error')
        setExportError(res.error ?? 'Export failed')
      }
    } catch (err) {
      setExportState('error')
      setExportError(err instanceof Error ? err.message : 'Unknown error')
    }
  }

  const handleImport = async (): Promise<void> => {
    setImportState('loading')
    setImportResult(null)
    setImportError(null)
    try {
      const res = (await window.api.invoke(IPC_CHANNELS.IMPORT_DATA)) as ImportIpcResult
      if (res.canceled) { setImportState('idle'); return }
      if (res.success && res.data) {
        setImportState('success')
        setImportResult(res.data)
      } else {
        setImportState('error')
        setImportError(res.error ?? 'Import failed')
      }
    } catch (err) {
      setImportState('error')
      setImportError(err instanceof Error ? err.message : 'Unknown error')
    }
  }

  return (
    <div className="bg-slate-800/50 rounded-lg border border-slate-700 p-4 flex flex-col gap-4">
      <h3 className="text-sm font-semibold text-slate-200">Import / Export</h3>
      <p className="text-xs text-slate-400">
        Transfer your entire knowledge base (sources, vectors, buckets) to another machine
        running DeepFindr. The export file includes all indexed content.
      </p>

      <div className="grid grid-cols-2 gap-3">
        {/* Export */}
        <div className="flex flex-col gap-2">
          <button
            onClick={() => void handleExport()}
            disabled={exportState === 'loading'}
            className="flex items-center justify-center gap-2 px-3 py-2 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium transition-colors"
          >
            {exportState === 'loading' ? (
              <>
                <span className="animate-spin text-base">⟳</span>
                Exporting…
              </>
            ) : (
              <>↑ Export knowledge base</>
            )}
          </button>
          {exportState === 'success' && exportInfo && (
            <div className="text-xs text-green-400 bg-green-900/20 border border-green-800 rounded px-2 py-1.5 leading-relaxed">
              <p className="font-medium">Export complete</p>
              <p className="text-green-500 truncate mt-0.5">{exportInfo.filePath.split('/').pop()}</p>
              <p className="text-green-600">{exportInfo.sizeKb > 1024
                ? `${(exportInfo.sizeKb / 1024).toFixed(1)} MB`
                : `${exportInfo.sizeKb} KB`}
              </p>
            </div>
          )}
          {exportState === 'error' && exportError && (
            <p className="text-xs text-red-400 bg-red-900/20 border border-red-800 rounded px-2 py-1.5">
              {exportError}
            </p>
          )}
        </div>

        {/* Import */}
        <div className="flex flex-col gap-2">
          <button
            onClick={() => void handleImport()}
            disabled={importState === 'loading'}
            className="flex items-center justify-center gap-2 px-3 py-2 text-sm rounded-lg bg-slate-600 hover:bg-slate-500 disabled:opacity-50 text-slate-100 font-medium transition-colors"
          >
            {importState === 'loading' ? (
              <>
                <span className="animate-spin text-base">⟳</span>
                Importing…
              </>
            ) : (
              <>↓ Import knowledge base</>
            )}
          </button>
          {importState === 'success' && importResult && (
            <div className="text-xs text-green-400 bg-green-900/20 border border-green-800 rounded px-2 py-1.5 leading-relaxed">
              <p className="font-medium">Import complete</p>
              <p className="text-green-500">
                {importResult.sources_imported} source{importResult.sources_imported !== 1 ? 's' : ''} imported
                {importResult.sources_skipped > 0 && `, ${importResult.sources_skipped} skipped (already exist)`}
              </p>
              <p className="text-green-600">
                {importResult.vectors_imported.toLocaleString()} vectors
                {importResult.buckets_imported > 0 && ` · ${importResult.buckets_imported} bucket${importResult.buckets_imported !== 1 ? 's' : ''}`}
              </p>
            </div>
          )}
          {importState === 'error' && importError && (
            <p className="text-xs text-red-400 bg-red-900/20 border border-red-800 rounded px-2 py-1.5">
              {importError}
            </p>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-600">
        Export includes only sources with status <span className="text-slate-500 font-mono">ready</span>.
        On import, sources already present (same URL or hash) are skipped automatically.
      </p>
    </div>
  )
}
