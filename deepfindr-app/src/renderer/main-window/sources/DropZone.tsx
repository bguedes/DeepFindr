/**
 * DropZone — drag & drop + file picker pour ingestion fichiers locaux (Story 2.1, FR-01)
 * Sécurité IPC (NFR-S5) : accès filesystem via dialog:open-file uniquement (Main Process)
 * Formats acceptés : PDF, DOCX, PPTX, MD
 */
import React, { useCallback, useState } from 'react'

import { Button } from '../../shared/Button'
import { useT } from '../../../../lib/i18n'

interface DropZoneProps {
  onFilesSelected: (filePaths: string[]) => void
  disabled?: boolean
}

const ACCEPTED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/markdown',
  'text/x-markdown',
]

const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.md']

export function DropZone({ onFilesSelected, disabled = false }: DropZoneProps): React.ReactElement {
  const [isDragOver, setIsDragOver] = useState(false)
  const [dropError, setDropError] = useState<string | null>(null)
  const t = useT()

  const handleOpenFilePicker = useCallback(async () => {
    const result = (await window.api.invoke('dialog:open-file', {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions: ['pdf', 'docx', 'pptx', 'md'] },
      ],
    })) as { success: boolean; data?: { canceled: boolean; filePaths: string[] } }

    if (result.success && result.data && !result.data.canceled && result.data.filePaths.length > 0) {
      onFilesSelected(result.data.filePaths)
    }
  }, [onFilesSelected])

  const handleDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (disabled) return
      e.preventDefault()
      e.stopPropagation()
      setIsDragOver(true)
    },
    [disabled]
  )

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (disabled) return
      e.preventDefault()
      e.stopPropagation()
      setIsDragOver(false)

      const files = Array.from(e.dataTransfer.files)
      const validFiles = files.filter((f) => {
        const ext = '.' + f.name.split('.').pop()?.toLowerCase()
        return ACCEPTED_EXTENSIONS.includes(ext) || ACCEPTED_MIME_TYPES.includes(f.type)
      })

      if (validFiles.length > 0) {
        setDropError(null)
        const filePaths = validFiles.map((f) => (f as File & { path: string }).path)
        onFilesSelected(filePaths)
      } else if (files.length > 0) {
        setDropError(t('dropzone_format_error'))
      }
    },
    [disabled, onFilesSelected, t]
  )

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`
        relative flex flex-col items-center justify-center gap-3 p-8 rounded-lg border-2 border-dashed
        transition-colors cursor-pointer
        ${disabled ? 'opacity-50 cursor-not-allowed border-slate-700 bg-slate-800/30' : ''}
        ${!disabled && isDragOver ? 'border-indigo-500 bg-indigo-900/20' : ''}
        ${!disabled && !isDragOver ? 'border-slate-600 bg-slate-800/50 hover:border-slate-500 hover:bg-slate-800' : ''}
      `}
      onClick={disabled ? undefined : handleOpenFilePicker}
      role="button"
      aria-label={t('dropzone_aria')}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          void handleOpenFilePicker()
        }
      }}
    >
      <div className="text-4xl text-slate-500">
        {isDragOver ? '📥' : '📄'}
      </div>
      <div className="text-center">
        <p className="text-slate-300 text-sm font-medium">
          {isDragOver ? t('dropzone_drag_active') : t('dropzone_default')}
        </p>
        <p className="text-slate-500 text-xs mt-1">PDF, DOCX, PPTX, MD</p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          void handleOpenFilePicker()
        }}
      >
        {t('dropzone_choose')}
      </Button>
      {dropError && (
        <p className="text-xs text-red-400 mt-1" role="alert">
          {dropError}
        </p>
      )}
    </div>
  )
}
