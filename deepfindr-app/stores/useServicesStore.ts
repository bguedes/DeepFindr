/**
 * Services health store — statut de chaque service requis (FR-28, FR-29)
 * Logique de mise à jour : Story 1.3 (startup sequence) + Story 1.4 (watchdog)
 */
import { create } from 'zustand'

type ServiceStatus = 'unknown' | 'running' | 'stopped' | 'error'

interface ServicesState {
  dockerStatus: ServiceStatus
  ollamaStatus: ServiceStatus
  lmStudioStatus: ServiceStatus
  qdrantStatus: ServiceStatus
  fastApiStatus: ServiceStatus
  isStartupComplete: boolean
  startupError: string | null

  // Actions (verbe obligatoire — naming convention architecture)
  setDockerStatus: (status: ServiceStatus) => void
  setOllamaStatus: (status: ServiceStatus) => void
  setLmStudioStatus: (status: ServiceStatus) => void
  setQdrantStatus: (status: ServiceStatus) => void
  setFastApiStatus: (status: ServiceStatus) => void
  setStartupComplete: (complete: boolean) => void
  setStartupError: (error: string | null) => void
  resetServicesStatus: () => void
}

const initialState = {
  dockerStatus: 'unknown' as ServiceStatus,
  ollamaStatus: 'unknown' as ServiceStatus,
  lmStudioStatus: 'unknown' as ServiceStatus,
  qdrantStatus: 'unknown' as ServiceStatus,
  fastApiStatus: 'unknown' as ServiceStatus,
  isStartupComplete: false,
  startupError: null
}

export const useServicesStore = create<ServicesState>((set) => ({
  ...initialState,

  setDockerStatus: (status) => set({ dockerStatus: status }),
  setOllamaStatus: (status) => set({ ollamaStatus: status }),
  setLmStudioStatus: (status) => set({ lmStudioStatus: status }),
  setQdrantStatus: (status) => set({ qdrantStatus: status }),
  setFastApiStatus: (status) => set({ fastApiStatus: status }),
  setStartupComplete: (complete) => set({ isStartupComplete: complete }),
  setStartupError: (error) => set({ startupError: error }),
  resetServicesStatus: () => set(initialState)
}))
