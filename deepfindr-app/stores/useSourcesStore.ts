/**
 * Sources store — gestion de la base de connaissances (FR-01–08, FR-37–40)
 * Logique d'ingestion : Stories 2.1–2.3. Dashboard : Story 2.4. Suppression : Story 2.5.
 */
import { create } from 'zustand'

export interface Source {
  id: string
  name: string
  type: 'pdf' | 'url' | 'github' | 'docx' | 'pptx' | 'md' | 'youtube'
  url?: string
  ingestedAt: string      // ISO 8601
  chunksCount: number
  qualityScore: number    // 0–10, calculé selon Story 2.1 note
  tags: string[]
  status: 'pending' | 'ingesting' | 'crawling' | 'ready' | 'error' | 'stale'
}

interface SourcesState {
  sources: Source[]
  isLoading: boolean
  isIngesting: boolean
  error: string | null

  // Actions
  addSource: (source: Source) => void
  removeSource: (sourceId: string) => void
  updateSourceStatus: (sourceId: string, status: Source['status']) => void
  setSources: (sources: Source[]) => void
  setIsLoading: (loading: boolean) => void
  setIsIngesting: (ingesting: boolean) => void
  setError: (error: string | null) => void
  resetSources: () => void
}

export const useSourcesStore = create<SourcesState>((set) => ({
  sources: [],
  isLoading: false,
  isIngesting: false,
  error: null,

  addSource: (source) =>
    set((state) => ({ sources: [...state.sources, source] })),

  removeSource: (sourceId) =>
    set((state) => ({ sources: state.sources.filter((s) => s.id !== sourceId) })),

  updateSourceStatus: (sourceId, status) =>
    set((state) => ({
      sources: state.sources.map((s) => (s.id === sourceId ? { ...s, status } : s))
    })),

  setSources: (sources) => set({ sources }),
  setIsLoading: (loading) => set({ isLoading: loading }),
  setIsIngesting: (ingesting) => set({ isIngesting: ingesting }),
  setError: (error) => set({ error }),
  resetSources: () => set({ sources: [], isLoading: false, isIngesting: false, error: null })
}))
