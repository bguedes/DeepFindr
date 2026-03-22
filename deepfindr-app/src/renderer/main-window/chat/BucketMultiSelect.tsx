/**
 * BucketMultiSelect — sélecteur multi-bucket pour le chat (Story 7.4)
 * Charge la liste des buckets au montage via IPC BUCKETS_LIST.
 * Toggle buttons pattern (même pattern que les tags dans FilterPanel.tsx).
 * Chargement silencieux en cas d'erreur IPC.
 */
import React, { useEffect, useRef, useState } from 'react'
import { IPC_CHANNELS } from '../../../../lib/constants'

export interface BucketItem {
  id: string
  name: string
}

interface BucketListIpcResponse {
  success: boolean
  data?: BucketItem[]
}

interface BucketMultiSelectProps {
  selectedIds: string[]
  onChange: (ids: string[]) => void
  onBucketsLoaded?: (buckets: BucketItem[]) => void
  disabled?: boolean
}

export function BucketMultiSelect({
  selectedIds,
  onChange,
  onBucketsLoaded,
  disabled = false,
}: BucketMultiSelectProps): React.ReactElement | null {
  const [buckets, setBuckets] = useState<BucketItem[]>([])

  // Ref pour toujours appeler la version la plus récente du callback sans re-déclencher l'effet
  const onBucketsLoadedRef = useRef(onBucketsLoaded)
  onBucketsLoadedRef.current = onBucketsLoaded

  useEffect(() => {
    void (async () => {
      try {
        const result = (await window.api.invoke(
          IPC_CHANNELS.BUCKETS_LIST
        )) as BucketListIpcResponse
        if (result.success && result.data) {
          const sorted = result.data.slice().sort((a, b) => a.name.localeCompare(b.name))
          setBuckets(sorted)
          onBucketsLoadedRef.current?.(sorted)
        }
      } catch {
        // Silencieux si la liste échoue (AC7)
      }
    })()
  }, [])

  if (buckets.length === 0) return null

  function toggleBucket(bucketId: string): void {
    const updated = selectedIds.includes(bucketId)
      ? selectedIds.filter((id) => id !== bucketId)
      : [...selectedIds, bucketId]
    onChange(updated)
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="text-slate-400 text-xs font-medium">Buckets</label>
      <div className="flex flex-wrap gap-1">
        {buckets.map((b) => (
          <button
            key={b.id}
            onClick={() => toggleBucket(b.id)}
            disabled={disabled}
            aria-label={`Bucket ${b.name}`}
            aria-pressed={selectedIds.includes(b.id)}
            className={`px-2 py-0.5 rounded-full text-xs border transition-colors ${
              selectedIds.includes(b.id)
                ? 'bg-blue-700 border-blue-500 text-white'
                : 'bg-slate-900 border-slate-600 text-slate-400 hover:border-slate-400'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {b.name}
          </button>
        ))}
      </div>
    </div>
  )
}
