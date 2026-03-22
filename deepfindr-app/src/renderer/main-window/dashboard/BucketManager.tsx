/**
 * BucketManager — CRUD buckets thématiques (Story 7.1)
 * AC1 : liste, AC2 : création, AC3 : renommage, AC4 : suppression, AC5 : validation, AC6 : unicité
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { IPC_CHANNELS } from '../../../../lib/constants'

interface BucketData {
  id: string
  name: string
  created_at: string
}

interface IpcResponse {
  success: boolean
  error?: string
  message?: string
  data?: BucketData | BucketData[]
}

export default function BucketManager(): React.ReactElement {
  const [buckets, setBuckets] = useState<BucketData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [newBucketName, setNewBucketName] = useState('')
  const [newBucketError, setNewBucketError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [editingError, setEditingError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    void loadBuckets()
    return () => { mountedRef.current = false }
  }, [])

  const loadBuckets = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.BUCKETS_LIST)) as IpcResponse
      if (!mountedRef.current) return
      if (result.success && Array.isArray(result.data)) {
        setBuckets(result.data as BucketData[])
      } else {
        // Erreur silencieuse au chargement — on affiche juste la liste vide
        setBuckets([])
      }
    } catch {
      if (mountedRef.current) setBuckets([])
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  const handleCreate = useCallback(async () => {
    const name = newBucketName.trim()
    if (!name) {
      setNewBucketError('Name cannot be empty')
      return
    }
    if (name.length > 64) {
      setNewBucketError('Name cannot exceed 64 characters')
      return
    }
    setNewBucketError(null)
    setCreating(true)
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.BUCKETS_CREATE, { name })) as IpcResponse
      if (!mountedRef.current) return
      if (result.success) {
        setNewBucketName('')
        void loadBuckets()
      } else {
        setNewBucketError(result.message ?? 'Creation failed')
      }
    } catch {
      if (mountedRef.current) setNewBucketError('Network error')
    } finally {
      if (mountedRef.current) setCreating(false)
    }
  }, [newBucketName, loadBuckets])

  const handleStartEdit = useCallback((bucket: BucketData) => {
    setEditingId(bucket.id)
    setEditingName(bucket.name)
    setEditingError(null)
  }, [])

  const handleCancelEdit = useCallback(() => {
    setEditingId(null)
    setEditingName('')
    setEditingError(null)
  }, [])

  const handleSaveEdit = useCallback(async (bucketId: string) => {
    const name = editingName.trim()
    if (!name) {
      setEditingError('Name cannot be empty')
      return
    }
    if (name.length > 64) {
      setEditingError('Name cannot exceed 64 characters')
      return
    }
    setEditingError(null)
    setSavingId(bucketId)
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.BUCKETS_RENAME, { bucketId, name })) as IpcResponse
      if (!mountedRef.current) return
      if (result.success) {
        setEditingId(null)
        void loadBuckets()
      } else {
        setEditingError(result.message ?? 'Rename failed')
      }
    } catch {
      if (mountedRef.current) setEditingError('Network error')
    } finally {
      if (mountedRef.current) setSavingId(null)
    }
  }, [editingName, loadBuckets])

  const handleDelete = useCallback(async (bucket: BucketData) => {
    if (!window.confirm(`Delete bucket "${bucket.name}"?`)) return
    try {
      const result = (await window.api.invoke(IPC_CHANNELS.BUCKETS_DELETE, { bucketId: bucket.id })) as IpcResponse
      if (!mountedRef.current) return
      if (result.success) {
        void loadBuckets()
      } else {
        setError(result.message ?? 'Deletion failed')
      }
    } catch {
      if (mountedRef.current) setError('Network error')
    }
  }, [loadBuckets])

  const handleNewBucketKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') void handleCreate()
  }, [handleCreate])

  const handleEditKeyDown = useCallback((e: React.KeyboardEvent, bucketId: string) => {
    if (e.key === 'Enter') void handleSaveEdit(bucketId)
    if (e.key === 'Escape') handleCancelEdit()
  }, [handleSaveEdit, handleCancelEdit])

  return (
    <div className="flex flex-col gap-4">

      {/* Formulaire création */}
      <div className="bg-slate-800/50 rounded-lg border border-slate-700 p-4">
        <h3 className="text-sm font-semibold text-slate-200 mb-3">New bucket</h3>
        <div className="flex gap-2">
          <input
            type="text"
            value={newBucketName}
            onChange={(e) => { setNewBucketName(e.target.value); setNewBucketError(null) }}
            onKeyDown={handleNewBucketKeyDown}
            placeholder="Bucket name (e.g. Python, OCI, Architecture)"
            maxLength={64}
            className="flex-1 px-3 py-2 text-sm rounded-lg bg-slate-900 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            aria-label="New bucket name"
          />
          <button
            onClick={() => void handleCreate()}
            disabled={creating}
            className="px-4 py-2 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium"
          >
            {creating ? 'Creating…' : 'Create'}
          </button>
        </div>
        {newBucketError && (
          <p className="mt-2 text-xs text-red-400">{newBucketError}</p>
        )}
      </div>

      {/* Erreur globale */}
      {error && (
        <div className="p-3 rounded-md bg-red-900/20 border border-red-800 text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Liste des buckets */}
      <div className="bg-slate-800/50 rounded-lg border border-slate-700">
        {loading && (
          <p className="p-4 text-sm text-slate-400">Loading…</p>
        )}

        {!loading && buckets.length === 0 && (
          <p className="p-4 text-sm text-slate-400">No buckets yet — create one above.</p>
        )}

        {!loading && buckets.length > 0 && (
          <ul className="divide-y divide-slate-700">
            {buckets.map((bucket) => (
              <li key={bucket.id} className="flex items-center gap-3 px-4 py-3">
                {editingId === bucket.id ? (
                  /* Mode édition inline */
                  <div className="flex flex-1 flex-col gap-1">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => { setEditingName(e.target.value); setEditingError(null) }}
                        onKeyDown={(e) => handleEditKeyDown(e, bucket.id)}
                        maxLength={64}
                        autoFocus
                        className="flex-1 px-3 py-1.5 text-sm rounded-lg bg-slate-900 border border-indigo-500 text-slate-200 focus:outline-none"
                        aria-label={`Renommer le bucket ${bucket.name}`}
                      />
                      <button
                        onClick={() => void handleSaveEdit(bucket.id)}
                        disabled={savingId === bucket.id}
                        className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white"
                      >
                        {savingId === bucket.id ? '…' : 'OK'}
                      </button>
                      <button
                        onClick={handleCancelEdit}
                        className="px-3 py-1.5 text-xs rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                    {editingError && (
                      <p className="text-xs text-red-400">{editingError}</p>
                    )}
                  </div>
                ) : (
                  /* Mode affichage */
                  <>
                    <span className="flex-1 text-sm text-slate-200 font-medium">{bucket.name}</span>
                    <button
                      onClick={() => handleStartEdit(bucket)}
                      title="Renommer"
                      className="p-1.5 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-200"
                      aria-label={`Renommer ${bucket.name}`}
                    >
                      ✏️
                    </button>
                    <button
                      onClick={() => void handleDelete(bucket)}
                      title="Supprimer"
                      className="p-1.5 rounded hover:bg-red-900/40 text-slate-400 hover:text-red-400"
                      aria-label={`Supprimer ${bucket.name}`}
                    >
                      🗑️
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
