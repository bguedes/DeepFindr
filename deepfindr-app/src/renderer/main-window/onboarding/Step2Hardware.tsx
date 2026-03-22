/**
 * Step2Hardware — Hardware profile detection & Docker startup (AC3 Story 6.1)
 */
import React, { useState, useEffect } from 'react'
import { useConfigStore } from '../../../../stores/useConfigStore'
import { useServicesStore } from '../../../../stores/useServicesStore'
import { useT } from '../../../../lib/i18n'
import type { DockerProfile } from '../../../../stores/useConfigStore'

interface Props {
  onNext: () => void
}

type Phase = 'detecting' | 'selecting' | 'starting' | 'error'

type ServiceName = 'Docker' | 'LLM Provider' | 'Qdrant' | 'FastAPI'

const SERVICES: ServiceName[] = ['Docker', 'LLM Provider', 'Qdrant', 'FastAPI']

const PHASE_TO_SERVICE: Record<string, ServiceName | undefined> = {
  'checking-docker': 'Docker',
  'checking-ollama': 'LLM Provider',
  'checking-qdrant': 'Qdrant',
  'checking-fastapi': 'FastAPI',
}

function Spinner(): React.ReactElement {
  return (
    <span className="inline-block w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
  )
}

export function Step2Hardware({ onNext }: Props): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('detecting')
  const [detected, setDetected] = useState<DockerProfile>('cpu')
  const [selected, setSelected] = useState<DockerProfile>('cpu')
  const [error, setError] = useState<string | null>(null)
  const [currentService, setCurrentService] = useState<ServiceName | null>(null)
  const [completedServices, setCompletedServices] = useState<Set<ServiceName>>(new Set())

  const { setDockerProfile, llmProvider } = useConfigStore()
  const { setStartupComplete } = useServicesStore()
  const t = useT()

  const PROFILES: Record<DockerProfile, { label: string; description: string }> = {
    mps: {
      label: t('settings_mps_label'),
      description: t('settings_mps_desc'),
    },
    cuda: {
      label: t('settings_cuda_label'),
      description: t('settings_cuda_desc'),
    },
    cpu: {
      label: t('settings_cpu_label'),
      description: t('settings_cpu_desc'),
    },
  }

  useEffect(() => {
    ;(
      window.api.invoke('docker:detect-hardware') as Promise<{
        success: boolean
        data: { profile: DockerProfile }
      }>
    )
      .then((res) => {
        if (res.success && res.data?.profile) {
          setDetected(res.data.profile)
          setSelected(res.data.profile)
        }
        setPhase('selecting')
      })
      .catch(() => {
        setPhase('selecting')
      })
  }, [])

  useEffect(() => {
    const handler = (...args: unknown[]): void => {
      const data = args[0] as { phase: string; error?: string; fastApiAvailable?: boolean }

      if (data.phase === 'ready') {
        setCompletedServices(new Set(SERVICES))
        setCurrentService(null)
        setStartupComplete(true)
        onNext()
      } else if (data.phase === 'error') {
        setError(data.error ?? t('wizard_hw_error_start'))
        setPhase('error')
      } else {
        const service = PHASE_TO_SERVICE[data.phase]
        if (service) {
          const prevIndex = SERVICES.indexOf(service) - 1
          if (prevIndex >= 0) {
            setCompletedServices((prev) => new Set([...prev, SERVICES[prevIndex]]))
          }
          setCurrentService(service)
        }
      }
    }

    const wrapper = window.api.on('services:startup-status', handler)
    return () => window.api.off('services:startup-status', wrapper)
  }, [onNext, setStartupComplete]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleConfirm(): Promise<void> {
    setPhase('starting')
    setError(null)
    setCurrentService(null)
    setCompletedServices(new Set())
    setDockerProfile(selected)

    try {
      const res = await (
        window.api.invoke('docker:start', { profile: selected, llmProvider, force: true }) as Promise<{
          success: boolean
          error?: string
          message?: string
        }>
      )
      if (!res.success) {
        setError(res.message ?? res.error ?? t('wizard_hw_error_start'))
        setPhase('error')
        return
      }
      window.api.invoke('services:health-check').catch(() => {})
    } catch (err) {
      setError(err instanceof Error ? err.message : t('wizard_hw_error_docker'))
      setPhase('error')
    }
  }

  if (phase === 'detecting') {
    return (
      <div className="flex items-center justify-center w-full max-w-md py-8 gap-3">
        <Spinner />
        <span className="text-slate-400 text-sm">{t('wizard_hw_detecting')}</span>
      </div>
    )
  }

  if (phase === 'starting') {
    return (
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h2 className="text-xl font-bold mb-1">{t('wizard_hw_starting_title')}</h2>
          <p className="text-sm text-slate-400">
            {t('wizard_hw_profile_label')}{' '}
            <strong className="text-slate-200">{PROFILES[selected].label}</strong>
          </p>
        </div>
        <div className="space-y-2">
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
                  {service}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className="w-full max-w-md space-y-4">
        <h2 className="text-xl font-bold text-center">{t('wizard_hw_error_title')}</h2>
        <div className="p-3 bg-red-900/50 border border-red-700 rounded-lg text-sm text-red-200">
          {error}
        </div>
        <button
          onClick={() => setPhase('selecting')}
          className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium"
        >
          {t('wizard_hw_retry')}
        </button>
      </div>
    )
  }

  // Phase 'selecting'
  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold mb-1">{t('wizard_hw_title')}</h2>
        <p className="text-sm text-slate-400">
          {t('wizard_hw_auto_detected')}{' '}
          <strong className="text-slate-200">{PROFILES[detected].label}</strong>
        </p>
      </div>

      <div className="space-y-2">
        {(Object.entries(PROFILES) as [DockerProfile, (typeof PROFILES)[DockerProfile]][]).map(
          ([key, info]) => (
            <button
              key={key}
              onClick={() => setSelected(key)}
              aria-pressed={selected === key}
              className={`w-full text-left p-4 rounded-lg border-2 transition-colors ${
                selected === key
                  ? 'border-indigo-500 bg-indigo-950/40'
                  : 'border-slate-700 hover:border-slate-500'
              }`}
            >
              <div className="font-semibold text-sm">{info.label}</div>
              <div className="text-xs text-slate-400 mt-0.5">{info.description}</div>
            </button>
          )
        )}
      </div>

      <button
        onClick={() => void handleConfirm()}
        className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium"
        aria-label={t('wizard_hw_confirm_aria')}
      >
        {t('wizard_hw_confirm')}
      </button>
    </div>
  )
}
