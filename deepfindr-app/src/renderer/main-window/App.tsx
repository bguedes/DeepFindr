import React, { Suspense, useEffect, useRef, useState } from 'react'
import { Routes, Route, Navigate, NavLink } from 'react-router-dom'
import { useConfigStore } from '../../../stores/useConfigStore'
import { useServicesStore } from '../../../stores/useServicesStore'
import { useSourcesStore } from '../../../stores/useSourcesStore'
import { IPC_CHANNELS } from '../../../lib/constants'
import { useT } from '../../../lib/i18n'
import { OnboardingWizard } from './onboarding/OnboardingWizard'
import { StartupLoader } from './startup/StartupLoader'
import logoSrc from './assets/logo.svg'

// Lazy loading par route — code splitting (architecture pattern)
const ChatWindow = React.lazy(() => import('./chat/ChatWindow'))
const SourceManager = React.lazy(() => import('./sources/SourceManager'))
const Dashboard = React.lazy(() => import('./dashboard/Dashboard'))
const Settings = React.lazy(() => import('./settings/Settings'))

export default function App(): React.ReactElement {
  const { hasCompletedOnboarding, dockerProfile, llmProvider, model, setLlmProvider, setModel } = useConfigStore()
  const { isStartupComplete } = useServicesStore()
  const { isIngesting, setIsIngesting } = useSourcesStore()
  const t = useT()
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [crawlingCount, setCrawlingCount] = useState(0)

  // Global polling — detects crawling sources in backend, updates isIngesting for the whole app
  useEffect(() => {
    if (!isStartupComplete) return

    async function checkCrawling(): Promise<void> {
      try {
        const result = await window.api.invoke(IPC_CHANNELS.SOURCES_LIST) as {
          success: boolean
          data?: Array<{ status: string; chunks_count: number }>
        }
        if (!result.success || !result.data) return
        const crawling = result.data.filter((s) => s.status === 'crawling' || s.status === 'ingesting')
        setIsIngesting(crawling.length > 0)
        setCrawlingCount(crawling.length)
      } catch {
        // Backend unavailable — ignore
      }
    }

    void checkCrawling()
    pollingRef.current = setInterval(() => void checkCrawling(), 5000)
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
    }
  }, [isStartupComplete])

  const navItems = [
    { to: '/chat', label: t('nav_chat'), icon: '💬' },
    { to: '/sources', label: t('nav_sources'), icon: '📚' },
    { to: '/dashboard', label: t('nav_dashboard'), icon: '📊' },
    { to: '/settings', label: t('nav_settings'), icon: '⚙️' }
  ]

  // Démarrage silencieux au redémarrage (AC #3 Story 1.2)
  useEffect(() => {
    if (hasCompletedOnboarding && dockerProfile) {
      window.api.invoke('docker:start', { profile: dockerProfile, llmProvider }).catch(() => {})
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-detect LLM provider and auto-select models at startup if none configured
  useEffect(() => {
    if (!isStartupComplete) return
    async function autoDetectModels(): Promise<void> {
      try {
        // Check which providers are running
        const prereqs = await window.api.invoke('wizard:check-prerequisites') as {
          ollama: boolean
          lmStudio: boolean
        }
        // Pick provider: LM Studio preferred (more configurable) — Ollama as fallback
        let detectedProvider = llmProvider
        if (prereqs.lmStudio) detectedProvider = 'lm-studio'
        else if (prereqs.ollama) detectedProvider = 'ollama'
        // Neither running → keep existing provider choice

        if (detectedProvider !== llmProvider) setLlmProvider(detectedProvider)

        // Auto-select best model if none configured
        if (!model) {
          const result = await window.api.invoke('models:list', { provider: detectedProvider }) as {
            success: boolean
            data?: { models: string[]; best_model: string }
          }
          if (result.success && result.data && result.data.models.length > 0) {
            setModel(result.data.best_model || result.data.models[0])
          }
        }
      } catch {
        // Ignore — models can be configured manually in Settings
      }
    }
    void autoDetectModels()
  }, [isStartupComplete]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!hasCompletedOnboarding) {
    return <OnboardingWizard />
  }

  if (!isStartupComplete) {
    return <StartupLoader />
  }

  return (
    <div className="flex h-screen bg-slate-900 text-slate-100">
      {/* Sidebar Navigation */}
      <nav className="w-48 flex-shrink-0 bg-slate-800 border-r border-slate-700 flex flex-col">
        <div className="p-4 border-b border-slate-700">
          <div className="flex items-center gap-2">
            <img src={logoSrc} alt="DeepFindr" className="w-14 h-14 object-contain" />
            <h1 className="font-bold text-indigo-400 tracking-wide" style={{ fontSize: '16px' }}>DeepFindr</h1>
          </div>
        </div>
        <ul className="flex-1 py-2">
          {navItems.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                    isActive
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:bg-slate-700 hover:text-slate-100'
                  }`
                }
              >
                <span>{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {/* Pulsing dot when indexation is running and this is the Sources nav item */}
                {item.to === '/sources' && isIngesting && (
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500" />
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>

        {/* Global crawling status banner at bottom of sidebar */}
        {isIngesting && (
          <div className="p-3 border-t border-slate-700 bg-slate-900/50">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500" />
              </span>
              <p className="text-xs text-indigo-300 leading-snug">
                Indexing in progress
                {crawlingCount > 0 && ` (${crawlingCount})`}…
              </p>
            </div>
            <p className="text-[10px] text-slate-500 mt-1 leading-snug">
              New indexing blocked until complete
            </p>
          </div>
        )}
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-hidden flex flex-col">
        <Suspense
          fallback={
            <div className="flex items-center justify-center h-full text-slate-400">
              {t('app_loading')}
            </div>
          }
          className="flex-1 overflow-hidden"
        >
          <Routes>
            <Route path="/" element={<Navigate to="/chat" replace />} />
            <Route path="/chat" element={<ChatWindow />} />
            <Route path="/sources" element={<SourceManager />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  )
}
