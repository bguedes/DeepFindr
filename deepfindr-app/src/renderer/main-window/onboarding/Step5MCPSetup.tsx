/**
 * Step5MCPSetup — Optional MCP configuration (AC1, AC2, AC3 — Story 6.2)
 * Offers mcp:generate-config or skip directly to StepComplete.
 */
import React, { useState, useEffect } from 'react'
import { useT } from '../../../../lib/i18n'

interface Props {
  onNext: () => void
}

type McpPhase = 'loading' | 'idle' | 'configuring' | 'success' | 'error'

interface SetupInstructions {
  cursorConfigPath: string
  claudeDesktopConfigPath: string
  hasTokenGenerated: boolean
  instructions: {
    step1: string
    step2: string
    step3: string
    step4: string
  }
}

function Spinner(): React.ReactElement {
  return (
    <span className="inline-block w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
  )
}

export function Step5MCPSetup({ onNext }: Props): React.ReactElement {
  const [phase, setPhase] = useState<McpPhase>('loading')
  const [setupInfo, setSetupInfo] = useState<SetupInstructions | null>(null)
  const [configPath, setConfigPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const t = useT()

  useEffect(() => {
    ;(window.api.invoke('mcp:get-setup-instructions') as Promise<SetupInstructions>)
      .then((info) => {
        setSetupInfo(info)
        setPhase('idle')
      })
      .catch(() => {
        setPhase('idle')
      })
  }, [])

  async function handleConfigure(): Promise<void> {
    setPhase('configuring')
    setError(null)
    try {
      const res = await (
        window.api.invoke('mcp:generate-config') as Promise<{
          success: boolean
          configPath?: string
          error?: string
        }>
      )
      if (res.success) {
        setConfigPath(res.configPath ?? setupInfo?.cursorConfigPath ?? null)
        setPhase('success')
      } else {
        setError(res.error ?? t('wizard_mcp_error_generic'))
        setPhase('error')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('wizard_mcp_error_docker'))
      setPhase('error')
    }
  }

  if (phase === 'loading') {
    return (
      <div className="flex items-center justify-center w-full max-w-md py-8 gap-3">
        <Spinner />
        <span className="text-slate-400 text-sm">{t('wizard_mcp_loading')}</span>
      </div>
    )
  }

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold mb-1">{t('wizard_mcp_title')}</h2>
        <p className="text-sm text-slate-400">{t('wizard_mcp_desc')}</p>
      </div>

      {phase === 'idle' && (
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-slate-800 border border-slate-700 text-sm text-slate-300 space-y-2">
            <p>{t('wizard_mcp_configure_desc')}</p>
            {setupInfo?.hasTokenGenerated && (
              <p className="text-xs text-green-400">{t('wizard_mcp_token_ready')}</p>
            )}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => void handleConfigure()}
              className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium"
              aria-label={t('wizard_mcp_configure')}
            >
              {t('wizard_mcp_configure')}
            </button>
            <button
              onClick={onNext}
              className="flex-1 py-2.5 px-4 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium"
              aria-label={t('wizard_mcp_skip')}
            >
              {t('wizard_mcp_skip')}
            </button>
          </div>
        </div>
      )}

      {phase === 'configuring' && (
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-3 py-4">
            <Spinner />
            <span className="text-slate-400 text-sm">{t('wizard_mcp_generating')}</span>
          </div>
          <button
            onClick={onNext}
            className="w-full py-2.5 px-4 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium"
            aria-label={t('wizard_mcp_skip')}
          >
            {t('wizard_mcp_skip')}
          </button>
        </div>
      )}

      {phase === 'success' && (
        <div className="space-y-4">
          <div className="p-3 bg-green-900/40 border border-green-700 rounded-lg text-sm text-green-200">
            {t('wizard_mcp_success')}
          </div>

          {configPath && (
            <div className="space-y-1">
              <p className="text-xs text-slate-400 font-medium">{t('wizard_mcp_config_file')}</p>
              <code className="block text-xs text-slate-200 bg-slate-800 px-3 py-2 rounded-lg break-all">
                {configPath}
              </code>
            </div>
          )}

          {!setupInfo && (
            <p className="text-xs text-slate-400">{t('wizard_mcp_restart_cursor')}</p>
          )}

          {setupInfo && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400 font-medium">{t('wizard_mcp_next_steps')}</p>
              <ol className="space-y-1.5 text-sm text-slate-300 list-decimal list-inside">
                {[
                  setupInfo.instructions.step1,
                  setupInfo.instructions.step2,
                  setupInfo.instructions.step3,
                  setupInfo.instructions.step4,
                ].map((step) => (
                  <li key={step} className="text-xs">
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          )}

          <button
            onClick={onNext}
            className="w-full py-2.5 px-4 bg-green-700 hover:bg-green-600 rounded-lg text-sm font-medium"
            aria-label={t('wizard_mcp_continue')}
          >
            {t('wizard_mcp_continue')}
          </button>
        </div>
      )}

      {phase === 'error' && (
        <div className="space-y-3">
          <div className="p-3 bg-red-900/50 border border-red-700 rounded-lg text-sm text-red-200">
            {error}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => void handleConfigure()}
              className="flex-1 py-2.5 px-4 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium"
              aria-label={t('wizard_mcp_retry')}
            >
              {t('wizard_mcp_retry')}
            </button>
            <button
              onClick={onNext}
              className="flex-1 py-2.5 px-4 bg-slate-600 hover:bg-slate-500 rounded-lg text-sm font-medium"
              aria-label={t('wizard_mcp_skip')}
            >
              {t('wizard_mcp_skip')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
