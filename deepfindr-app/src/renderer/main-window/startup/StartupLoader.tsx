/**
 * StartupLoader — écran de chargement bloquant durant la séquence de démarrage (FR-28)
 * Déclenche services:health-check au montage, écoute les events services:startup-status.
 * Bloque l'interface principale jusqu'à phase 'ready'.
 */
import React, { useEffect, useState } from 'react'
import { useServicesStore } from '../../../../stores/useServicesStore'
import { useConfigStore } from '../../../../stores/useConfigStore'
import { useT, type TranslationKey } from '../../../../lib/i18n'

type ServiceName = 'Docker' | 'Ollama' | 'Qdrant' | 'FastAPI'

const SERVICES: ServiceName[] = ['Docker', 'Ollama', 'Qdrant', 'FastAPI']

const SERVICE_DISPLAY_NAMES: Record<ServiceName, string> = {
  Docker: 'Docker',
  Ollama: 'LLM Provider',
  Qdrant: 'Qdrant',
  FastAPI: 'FastAPI'
}

const PHASE_TO_SERVICE: Record<string, ServiceName | undefined> = {
  'checking-docker': 'Docker',
  'checking-ollama': 'Ollama',
  'checking-qdrant': 'Qdrant',
  'checking-fastapi': 'FastAPI'
}

interface StartupStatusEvent {
  phase: string
  service?: string
  error?: string
  lmStudioAvailable?: boolean
  fastApiAvailable?: boolean
  activeLlmProvider?: 'ollama' | 'lm-studio'
}

export function StartupLoader(): React.ReactElement {
  const {
    setStartupComplete,
    setStartupError,
    resetServicesStatus,
    setDockerStatus,
    setOllamaStatus,
    setLmStudioStatus,
    setQdrantStatus,
    setFastApiStatus
  } = useServicesStore()
  const { setLlmProvider } = useConfigStore()
  const t = useT()

  const [currentService, setCurrentService] = useState<ServiceName | null>(null)
  const [completedServices, setCompletedServices] = useState<Set<ServiceName>>(new Set())
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null)
  const [retrying, setRetrying] = useState(false)

  function triggerHealthCheck(): void {
    window.api.invoke('services:health-check').catch(() => {})
  }

  useEffect(() => {
    triggerHealthCheck()

    const handler = (...args: unknown[]): void => {
      const data = args[0] as StartupStatusEvent

      if (data.phase === 'ready') {
        setCompletedServices(new Set(SERVICES))
        setCurrentService(null)
        setDockerStatus('running')
        const provider = data.activeLlmProvider ?? 'ollama'
        setLlmProvider(provider)
        setOllamaStatus(provider === 'ollama' ? 'running' : 'stopped')
        setLmStudioStatus(data.lmStudioAvailable ? 'running' : 'stopped')
        setQdrantStatus('running')
        setFastApiStatus(data.fastApiAvailable ? 'running' : 'stopped')
        setStartupComplete(true)
      } else if (data.phase === 'error') {
        const key = (data.error ?? 'startup_error_docker') as TranslationKey
        setErrorKey(key)
        setStartupError(t(key))
        setCurrentService(null)
      } else {
        const service = PHASE_TO_SERVICE[data.phase]
        if (service) {
          const prevIndex = SERVICES.indexOf(service) - 1
          if (prevIndex >= 0) {
            const prevService = SERVICES[prevIndex]
            setCompletedServices((prev) => new Set([...prev, prevService]))
          }
          setCurrentService(service)
        }
      }
    }

    const wrapper = window.api.on('services:startup-status', handler)
    return () => window.api.off('services:startup-status', wrapper)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function handleRetry(): void {
    setErrorKey(null)
    setCurrentService(null)
    setCompletedServices(new Set())
    setRetrying(true)
    resetServicesStatus()
    triggerHealthCheck()
    setRetrying(false)
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-900 text-slate-100 p-8">
      <h1 className="text-xl font-bold mb-2 text-indigo-400">DeepFindr</h1>
      <p className="text-slate-400 mb-8 text-sm">{t('startup_verifying')}</p>

      <div className="space-y-3 w-full max-w-sm mb-8">
        {SERVICES.map((service) => {
          const isDone = completedServices.has(service)
          const isActive = currentService === service

          return (
            <div key={service} className="flex items-center gap-3 p-3 rounded-lg bg-slate-800">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                  isDone
                    ? 'bg-green-500 text-white'
                    : isActive
                      ? 'bg-indigo-500 text-white animate-pulse'
                      : 'bg-slate-600 text-slate-400'
                }`}
              >
                {isDone ? '✓' : isActive ? '…' : '○'}
              </span>
              <span
                className={`text-sm ${
                  isDone ? 'text-green-400' : isActive ? 'text-slate-100 font-medium' : 'text-slate-500'
                }`}
              >
                {SERVICE_DISPLAY_NAMES[service]}
              </span>
              {isActive && <span className="ml-auto text-xs text-slate-500">checking…</span>}
            </div>
          )
        })}
      </div>

      {errorKey && (
        <div className="w-full max-w-sm">
          <div className="p-4 bg-red-900/50 border border-red-700 rounded-lg text-sm text-red-200 mb-3">
            {t(errorKey)}
            {errorKey === 'startup_error_llm' && (
              <div className="mt-2 space-y-1">
                <a
                  href="https://ollama.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-indigo-400 hover:text-indigo-300 underline"
                >
                  {t('startup_install_ollama')}
                </a>
                <a
                  href="https://lmstudio.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-indigo-400 hover:text-indigo-300 underline"
                >
                  {t('startup_install_lmstudio')}
                </a>
              </div>
            )}
          </div>
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg text-sm font-medium"
          >
            {retrying ? t('startup_retrying') : t('startup_retry')}
          </button>
        </div>
      )}
    </div>
  )
}
