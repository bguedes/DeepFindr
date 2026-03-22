/**
 * Panneau de diagnostic des services (Story 1.4 — FR-29, FR-30)
 * Affiche Docker / Ollama / Qdrant / FastAPI avec actions correctives en langage humain.
 * Auto-restart pour containers Docker gérés uniquement (Qdrant, backend).
 */
import React, { useState } from 'react'
import { useServicesHealth } from '../../shared/hooks/useServicesHealth'
import { useT } from '../../../../lib/i18n'

const QDRANT_CONTAINER = 'deepfindr-qdrant'
const BACKEND_CONTAINER = 'deepfindr-backend'

interface ServiceRowProps {
  name: string
  ok: boolean
  errorMessage: string
  errorAction?: React.ReactNode
}

function ServiceRow({ name, ok, errorMessage, errorAction }: ServiceRowProps): React.ReactElement {
  const t = useT()
  return (
    <div className="flex flex-col gap-1 p-3 rounded-lg bg-slate-800 border border-slate-700">
      <div className="flex items-center gap-2">
        <span
          className={`text-base ${ok ? 'text-green-400' : 'text-red-400'}`}
          aria-label={ok ? t('services_available') : t('services_unavailable')}
        >
          {ok ? '✅' : '❌'}
        </span>
        <span className="text-sm font-medium text-slate-200">{name}</span>
      </div>
      {!ok && (
        <div className="mt-1 space-y-1">
          <p className="text-xs text-red-300">{errorMessage}</p>
          {errorAction}
        </div>
      )}
    </div>
  )
}

export function ServicesStatus(): React.ReactElement {
  const { status, restartingContainer, diagnose, restart } = useServicesHealth()
  const [restartError, setRestartError] = useState<string | null>(null)
  const t = useT()

  function handleRestart(containerName: string): void {
    setRestartError(null)
    restart(containerName)
      .then((success) => {
        if (!success) setRestartError(t('services_restart_failed'))
      })
      .catch(() => {
        setRestartError(t('services_restart_error'))
      })
  }

  function restartButton(containerName: string): React.ReactElement {
    const isRestarting = restartingContainer === containerName
    return (
      <button
        onClick={() => handleRestart(containerName)}
        disabled={isRestarting}
        className="mt-1 px-3 py-1 text-xs rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium"
      >
        {isRestarting ? t('services_restarting') : t('services_restart')}
      </button>
    )
  }

  return (
    <div className="p-4 rounded-lg border border-slate-700 bg-slate-900">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-200">{t('services_title')}</h3>
        <button
          onClick={() => diagnose()}
          disabled={status.isLoading}
          className="px-3 py-1 text-xs rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-slate-200"
        >
          {status.isLoading ? t('services_diagnosing') : t('services_diagnose')}
        </button>
      </div>

      {status.lastChecked === null ? (
        <p className="text-xs text-slate-500 text-center py-4">
          {t('services_hint')}
        </p>
      ) : (
        <div className="space-y-2">
          <ServiceRow
            name="Docker"
            ok={status.docker}
            errorMessage={t('services_error_docker')}
          />

          <ServiceRow
            name="Ollama"
            ok={status.ollama}
            errorMessage={t('services_error_ollama')}
            errorAction={
              <a
                href="https://ollama.ai"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-indigo-400 hover:text-indigo-300 underline"
              >
                {t('services_install_ollama')}
              </a>
            }
          />

          <ServiceRow
            name="Qdrant"
            ok={status.qdrant}
            errorMessage={t('services_error_qdrant')}
            errorAction={restartButton(QDRANT_CONTAINER)}
          />

          <ServiceRow
            name="FastAPI"
            ok={status.backend}
            errorMessage={t('services_error_backend')}
            errorAction={restartButton(BACKEND_CONTAINER)}
          />

          {restartError && (
            <p className="text-xs text-red-400 mt-1">{restartError}</p>
          )}
          <p className="text-xs text-slate-500 text-right mt-2">
            {t('services_last_checked')} {status.lastChecked.toLocaleTimeString()}
          </p>
        </div>
      )}
    </div>
  )
}
