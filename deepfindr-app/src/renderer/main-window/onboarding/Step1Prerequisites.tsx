/**
 * Step1Prerequisites — Check Docker + LLM provider (Ollama or LM Studio) (Story 6.1)
 * LLM: at least one of Ollama (port 11434) or LM Studio (port 1234) must be running.
 * If both are running, Ollama is preferred.
 * "Continue" stays disabled until Docker + at least one LLM are OK.
 */
import React, { useState, useEffect } from 'react'
import { IPC_CHANNELS } from '../../../../lib/constants'
import { useT } from '../../../../lib/i18n'

interface Props {
  onNext: () => void
}

interface PrerequisitesResult {
  docker: boolean
  ollama: boolean
  lmStudio: boolean
}

function StatusRow({
  label,
  ok,
  installUrl,
  installLabel,
  note,
}: {
  label: string
  ok: boolean | null
  installUrl?: string
  installLabel?: string
  note?: string
}): React.ReactElement {
  return (
    <div className="flex items-center justify-between p-3 rounded-lg bg-slate-800">
      <div className="flex items-center gap-2">
        <span
          className={`text-base ${ok === null ? 'text-slate-400' : ok ? 'text-green-400' : 'text-red-400'}`}
        >
          {ok === null ? '…' : ok ? '✅' : '❌'}
        </span>
        <div>
          <span className="text-sm font-medium">{label}</span>
          {note && ok && (
            <span className="ml-2 text-xs text-slate-400">({note})</span>
          )}
        </div>
      </div>
      {ok === false && installUrl && installLabel && (
        <a
          href={installUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-indigo-400 hover:text-indigo-300 underline"
        >
          {installLabel}
        </a>
      )}
    </div>
  )
}

export function Step1Prerequisites({ onNext }: Props): React.ReactElement {
  const [result, setResult] = useState<PrerequisitesResult | null>(null)
  const [checking, setChecking] = useState(false)
  const t = useT()

  async function check(): Promise<void> {
    setChecking(true)
    try {
      const res = await (window.api.invoke(
        IPC_CHANNELS.WIZARD_CHECK_PREREQUISITES
      ) as Promise<PrerequisitesResult>)
      setResult(res)
    } catch {
      setResult({ docker: false, ollama: false, lmStudio: false })
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    void check()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const llmOk = result !== null && (result.ollama || result.lmStudio)
  const allOk = result !== null && result.docker && llmOk

  // Label and note for the LLM row
  const llmNote = result?.ollama && result?.lmStudio
    ? t('wizard_prereq_ollama_active')
    : result?.lmStudio
      ? t('wizard_prereq_lmstudio_active')
      : undefined

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-slate-100 mb-1">{t('wizard_prereq_title')}</h2>
        <p className="text-sm text-slate-400">{t('wizard_prereq_desc')}</p>
      </div>

      <div className="space-y-2">
        <StatusRow
          label="Docker Desktop"
          ok={result === null ? null : result.docker}
          installUrl="https://www.docker.com/products/docker-desktop"
          installLabel={t('wizard_download')}
        />
        <StatusRow
          label={t('wizard_prereq_llm_label')}
          ok={result === null ? null : llmOk}
          installUrl="https://ollama.ai"
          installLabel={t('wizard_install')}
          note={llmNote}
        />
      </div>

      {result !== null && !allOk && (
        <p className="text-xs text-slate-500 text-center">
          {!llmOk ? t('wizard_prereq_llm_missing') : t('wizard_prereq_missing')}
        </p>
      )}

      <div className="flex gap-3">
        <button
          onClick={() => void check()}
          disabled={checking}
          className="flex-1 py-2 px-4 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 rounded-lg text-sm"
        >
          {checking ? t('wizard_checking') : t('wizard_check_again')}
        </button>
        <button
          onClick={onNext}
          disabled={!allOk || checking}
          className="flex-1 py-2 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-lg text-sm font-medium"
        >
          {t('wizard_continue')}
        </button>
      </div>
    </div>
  )
}
