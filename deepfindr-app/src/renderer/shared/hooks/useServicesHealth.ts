/**
 * Hook de diagnostic des services à la demande (Story 1.4 — FR-29, FR-30)
 * Responsabilité : appels IPC docker:status / docker:restart + état local
 * NE remplace PAS useServicesStore (démarrage) — coexiste pour le diagnostic interactif
 */
import { useState, useCallback } from 'react'

export interface ServicesHealthStatus {
  docker: boolean
  ollama: boolean
  qdrant: boolean
  backend: boolean
  isLoading: boolean
  lastChecked: Date | null
}

const initialStatus: ServicesHealthStatus = {
  docker: false,
  ollama: false,
  qdrant: false,
  backend: false,
  isLoading: false,
  lastChecked: null
}

export function useServicesHealth() {
  const [status, setStatus] = useState<ServicesHealthStatus>(initialStatus)
  const [restartingContainer, setRestartingContainer] = useState<string | null>(null)

  const diagnose = useCallback(async (): Promise<void> => {
    setStatus((prev) => ({ ...prev, isLoading: true }))
    const result = await window.api.invoke('docker:status')
    if (result.success) {
      setStatus({
        docker: result.data.docker,
        ollama: result.data.ollama,
        qdrant: result.data.qdrant,
        backend: result.data.backend,
        isLoading: false,
        lastChecked: new Date()
      })
    } else {
      setStatus((prev) => ({ ...prev, isLoading: false, lastChecked: new Date() }))
    }
  }, [])

  const restart = useCallback(
    async (containerName: string): Promise<boolean> => {
      setRestartingContainer(containerName)
      try {
        const result = await window.api.invoke('docker:restart', { containerName })
        if (result.success) {
          await diagnose()
        }
        return result.success as boolean
      } finally {
        setRestartingContainer(null)
      }
    },
    [diagnose]
  )

  return { status, restartingContainer, diagnose, restart }
}
