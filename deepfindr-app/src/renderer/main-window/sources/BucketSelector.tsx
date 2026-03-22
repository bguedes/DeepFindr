/**
 * BucketSelector — sélecteur de bucket pour l'ingestion (Story 7.2, AC1-AC3)
 * Charge la liste des buckets au montage via IPC BUCKETS_LIST.
 * Option par défaut "No bucket (global pool)" → value null.
 */
import React, { useEffect, useState } from 'react'

import { IPC_CHANNELS } from '../../../../lib/constants'
import { useT } from '../../../../lib/i18n'

interface BucketItem {
  id: string
  name: string
}

interface BucketListIpcResponse {
  success: boolean
  data?: BucketItem[]
}

interface BucketSelectorProps {
  value: string | null
  onChange: (bucketId: string | null) => void
  disabled?: boolean
}

export function BucketSelector({ value, onChange, disabled = false }: BucketSelectorProps): React.ReactElement {
  const [buckets, setBuckets] = useState<BucketItem[]>([])
  const t = useT()

  useEffect(() => {
    void (async () => {
      try {
        const result = (await window.api.invoke(IPC_CHANNELS.BUCKETS_LIST)) as BucketListIpcResponse
        if (result.success && result.data) {
          setBuckets(result.data.slice().sort((a, b) => a.name.localeCompare(b.name)))
        }
      } catch {
        // Si la liste échoue, on affiche uniquement l'option par défaut — pas bloquant
      }
    })()
  }, [])

  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      disabled={disabled}
      aria-label={t('bucket_select_aria')}
      className="text-sm bg-slate-700 border border-slate-600 text-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <option value="">{t('bucket_none')}</option>
      {buckets.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </select>
  )
}
