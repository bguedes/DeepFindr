/**
 * Config store — SEUL store persisté entre sessions (FR-34, FR-35)
 * Utilise zustand/middleware persist avec localStorage
 * version: 4 — single model (replaces liveModel + prepModel)
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DockerProfile } from '../lib/constants'
import type { Language } from '../lib/i18n'

export type LlmProvider = 'ollama' | 'lm-studio'
export type { DockerProfile }
export type { Language }

interface ConfigState {
  llmProvider: LlmProvider
  model: string            // Best available model — auto-selected, user-overridable
  dockerProfile: DockerProfile
  globalShortcut: string
  stalenessThresholdDays: number   // Seuil alerte fraîcheur sources (défaut 90j, FR-39)
  hasCompletedOnboarding: boolean  // Wizard premier lancement (FR-33)
  language: Language               // Langue d'affichage (défaut : anglais)

  // Actions
  setLlmProvider: (provider: LlmProvider) => void
  setModel: (model: string) => void
  setDockerProfile: (profile: DockerProfile) => void
  setGlobalShortcut: (shortcut: string) => void
  setStalenessThreshold: (days: number) => void
  setHasCompletedOnboarding: (value: boolean) => void
  setOnboardingComplete: () => void
  setLanguage: (language: Language) => void
  resetConfig: () => void
}

const DEFAULT_CONFIG = {
  llmProvider: 'ollama' as LlmProvider,
  model: '',
  dockerProfile: 'cpu' as DockerProfile,
  globalShortcut: 'CommandOrControl+Shift+Space',
  stalenessThresholdDays: 90,
  hasCompletedOnboarding: false,
  language: 'en' as Language
}

export const useConfigStore = create<ConfigState>()(
  persist(
    (set) => ({
      ...DEFAULT_CONFIG,

      setLlmProvider: (provider) => set({ llmProvider: provider }),
      setModel: (model) => set({ model }),
      setDockerProfile: (profile) => set({ dockerProfile: profile }),
      setGlobalShortcut: (shortcut) => set({ globalShortcut: shortcut }),
      setStalenessThreshold: (days) => set({ stalenessThresholdDays: days }),
      setHasCompletedOnboarding: (value) => set({ hasCompletedOnboarding: value }),
      setOnboardingComplete: () => set({ hasCompletedOnboarding: true }),
      setLanguage: (language) => set({ language }),
      resetConfig: () => set(DEFAULT_CONFIG)
    }),
    {
      name: 'deepfindr-config',  // localStorage key
      version: 4                 // Incrément : single model replaces live/prep
    }
  )
)
