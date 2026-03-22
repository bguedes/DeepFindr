/**
 * Settings — FR-19, FR-20, FR-32, FR-34, FR-35 (Stories 1.5 + 3.4)
 * LLM provider, model selection, Docker profile, global shortcut, language.
 * Persistence: useConfigStore (localStorage) + config:set IPC (userData/deepfindr-config.json)
 */
import React, { useState, useEffect } from 'react'
import { useConfigStore, LlmProvider, Language } from '../../../../stores/useConfigStore'
import { IPC_CHANNELS } from '../../../../lib/constants'
import { useT } from '../../../../lib/i18n'
import type { DockerProfile } from '../../../../lib/constants'
import MCPSetup from './MCPSetup'

export default function Settings(): React.ReactElement {
  const {
    llmProvider, dockerProfile, globalShortcut, stalenessThresholdDays,
    model, language,
    setLlmProvider, setDockerProfile, setGlobalShortcut, setStalenessThreshold,
    setModel, setLanguage,
  } = useConfigStore()
  const t = useT()

  const LLM_PROVIDERS: { value: LlmProvider; label: string; description: string }[] = [
    { value: 'ollama', label: 'Ollama', description: t('settings_ollama_desc') },
    { value: 'lm-studio', label: 'LM Studio', description: t('settings_lmstudio_desc') }
  ]

  const DOCKER_PROFILES: { value: DockerProfile; label: string; description: string }[] = [
    { value: 'mps', label: t('settings_mps_label'), description: t('settings_mps_desc') },
    { value: 'cuda', label: t('settings_cuda_label'), description: t('settings_cuda_desc') },
    { value: 'cpu', label: t('settings_cpu_label'), description: t('settings_cpu_desc') }
  ]

  // Provider + models are auto-persisted to store immediately (no Save needed for these)
  // so they survive navigation away and back.
  const [localProfile, setLocalProfile] = useState<DockerProfile>(dockerProfile)
  const [localShortcut, setLocalShortcut] = useState<string>(globalShortcut)
  const [localThreshold, setLocalThreshold] = useState<number>(stalenessThresholdDays)
  const [localLanguage, setLocalLanguage] = useState<Language>(language)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [googleClientId, setGoogleClientId] = useState('')
  const [googleClientSecret, setGoogleClientSecret] = useState('')
  const [googleAuthStatus, setGoogleAuthStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null)

  useEffect(() => { setLocalProfile(dockerProfile) }, [dockerProfile])
  useEffect(() => { setLocalShortcut(globalShortcut) }, [globalShortcut])
  useEffect(() => { setLocalThreshold(stalenessThresholdDays) }, [stalenessThresholdDays])
  useEffect(() => { setLocalLanguage(language) }, [language])

  // Load persisted Google credentials on mount
  useEffect(() => {
    window.api.invoke('config:get').then((result) => {
      const res = result as { success: boolean; data?: { googleClientId?: string; googleClientSecret?: string; googleAccessToken?: string } }
      if (res.success && res.data) {
        setGoogleClientId(res.data.googleClientId ?? '')
        setGoogleClientSecret(res.data.googleClientSecret ?? '')
        if (res.data.googleAccessToken) setGoogleAuthStatus('ok')
      }
    }).catch(() => {})
  }, [])

  async function loadModels(): Promise<void> {
    setModelsLoading(true)
    try {
      const result = await window.api.invoke(IPC_CHANNELS.MODELS_LIST, { provider: llmProvider }) as {
        success: boolean
        data?: { models: string[]; best_model: string }
      }
      if (result.success && result.data) {
        const models = result.data.models
        setAvailableModels(models)
        if (models.length > 0 && (!model || !models.includes(model))) {
          setModel(result.data.best_model || models[0])
        }
      } else {
        setAvailableModels([])
      }
    } catch {
      setAvailableModels([])
    } finally {
      setModelsLoading(false)
    }
  }

  // Auto-load models whenever provider changes; auto-select best if current is invalid
  useEffect(() => {
    let cancelled = false
    async function load(): Promise<void> {
      setModelsLoading(true)
      try {
        const result = await window.api.invoke(IPC_CHANNELS.MODELS_LIST, { provider: llmProvider }) as {
          success: boolean
          data?: { models: string[]; best_model: string }
        }
        if (!cancelled && result.success && result.data) {
          const models = result.data.models
          setAvailableModels(models)
          if (models.length > 0 && (!model || !models.includes(model))) {
            setModel(result.data.best_model || models[0])
          }
        } else if (!cancelled) {
          setAvailableModels([])
        }
      } catch {
        if (!cancelled) setAvailableModels([])
      } finally {
        if (!cancelled) setModelsLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [llmProvider]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleGoogleAuth(): Promise<void> {
    // Save credentials first
    await window.api.invoke('config:set', { googleClientId, googleClientSecret })
    setGoogleAuthStatus('loading')
    setGoogleAuthError(null)
    const result = await window.api.invoke(IPC_CHANNELS.CHAT_AUTH_GOOGLE) as { success: boolean; error?: string }
    if (result.success) {
      setGoogleAuthStatus('ok')
    } else {
      setGoogleAuthStatus('error')
      setGoogleAuthError(result.error ?? 'Authorization failed')
    }
  }

  function handleProviderChange(provider: LlmProvider): void {
    setLlmProvider(provider)
    setModel('')  // Reset so auto-selection triggers when the new provider's models load
  }

  async function handleSave(): Promise<void> {
    setSaveError(null)
    setSaved(false)

    // provider + models are already in the store (auto-saved on every change)
    setDockerProfile(localProfile)
    setGlobalShortcut(localShortcut)
    setStalenessThreshold(localThreshold)
    setLanguage(localLanguage)

    const setResult = await window.api.invoke('config:set', {
      llmProvider,
      dockerProfile: localProfile,
      globalShortcut: localShortcut,
      stalenessThresholdDays: localThreshold,
      model,
    })

    if (!setResult.success) {
      setSaveError(setResult.message ?? t('settings_save_error'))
      return
    }

    if (localShortcut !== globalShortcut) {
      const shortcutResult = await window.api.invoke('shortcut:register', { shortcut: localShortcut }) as { success: boolean; message?: string }
      if (!shortcutResult.success) {
        setSaveError(shortcutResult.message ?? t('settings_shortcut_error'))
        return
      }
    }

    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className="flex flex-col h-full p-6 gap-6 overflow-y-auto">
      <h2 className="text-xl font-semibold text-slate-100">{t('settings_title')}</h2>

      {/* LLM Provider */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-3">{t('settings_llm_provider')}</h3>
        <div className="space-y-2">
          {LLM_PROVIDERS.map(({ value, label, description }) => (
            <label
              key={value}
              className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                llmProvider === value
                  ? 'border-indigo-500 bg-indigo-950/50'
                  : 'border-slate-700 hover:border-slate-500'
              }`}
            >
              <input
                type="radio"
                name="llmProvider"
                value={value}
                checked={llmProvider === value}
                onChange={() => handleProviderChange(value)}
                className="mt-0.5 accent-indigo-500"
              />
              <div>
                <div className="text-sm font-medium text-slate-200">{label}</div>
                <div className="text-xs text-slate-400">{description}</div>
              </div>
            </label>
          ))}
        </div>
      </section>

      {/* LLM Models */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200">{t('settings_llm_models')}</h3>
          <button
            onClick={() => void loadModels()}
            disabled={modelsLoading}
            title="Refresh model list from provider"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 border border-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <span className={modelsLoading ? 'animate-spin inline-block' : ''}>↻</span>
            {modelsLoading ? 'Loading…' : 'Refresh'}
          </button>
        </div>

        {!modelsLoading && availableModels.length === 0 && (
          <p className="text-xs text-amber-400 mb-3">{t('settings_models_none')}</p>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">
            {t('settings_model')}
          </label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            aria-label={t('settings_model_aria')}
            className="w-full px-3 py-2 text-sm rounded-lg bg-slate-900 border border-slate-600 text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="">{t('settings_model_not_configured')}</option>
            {availableModels.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <p className="text-xs text-slate-500 mt-1">{t('settings_model_note')}</p>
        </div>
      </section>

      {/* Docker Hardware Profile */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-3">{t('settings_docker_profile')}</h3>
        <div className="space-y-2">
          {DOCKER_PROFILES.map(({ value, label, description }) => (
            <label
              key={value}
              className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                localProfile === value
                  ? 'border-indigo-500 bg-indigo-950/50'
                  : 'border-slate-700 hover:border-slate-500'
              }`}
            >
              <input
                type="radio"
                name="dockerProfile"
                value={value}
                checked={localProfile === value}
                onChange={() => setLocalProfile(value)}
                className="mt-0.5 accent-indigo-500"
              />
              <div>
                <div className="text-sm font-medium text-slate-200">{label}</div>
                <div className="text-xs text-slate-400">{description}</div>
              </div>
            </label>
          ))}
        </div>
      </section>

      {/* Global keyboard shortcut */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-1">{t('settings_shortcut')}</h3>
        <p className="text-xs text-slate-400 mb-3">{t('settings_shortcut_desc')}</p>
        <input
          type="text"
          value={localShortcut}
          onChange={(e) => setLocalShortcut(e.target.value)}
          placeholder={t('settings_shortcut_placeholder')}
          className="w-full px-3 py-2 text-sm rounded-lg bg-slate-900 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
        />
        <p className="text-xs text-slate-500 mt-1">
          {t('settings_shortcut_note')} <code className="text-slate-400">CommandOrControl</code>, <code className="text-slate-400">Alt</code>, <code className="text-slate-400">Shift</code>
        </p>
      </section>

      {/* Source freshness alerts */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-1">{t('settings_staleness')}</h3>
        <p className="text-xs text-slate-400 mb-3">{t('settings_staleness_desc')}</p>
        <div className="flex items-center gap-3">
          <input
            type="number"
            min={1}
            max={365}
            value={localThreshold}
            onChange={(e) => setLocalThreshold(Math.max(1, Math.min(365, Number(e.target.value))))}
            aria-label={t('settings_staleness_aria')}
            className="w-24 px-3 py-2 text-sm rounded-lg bg-slate-900 border border-slate-600 text-slate-200 focus:outline-none focus:border-indigo-500"
          />
          <span className="text-xs text-slate-400">{t('settings_staleness_unit')}</span>
        </div>
      </section>

      {/* Language */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-1">{t('settings_language')}</h3>
        <p className="text-xs text-slate-400 mb-3">{t('settings_language_desc')}</p>
        <div className="flex gap-3">
          {(['en', 'fr'] as Language[]).map((lang) => (
            <label
              key={lang}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 cursor-pointer transition-colors ${
                localLanguage === lang
                  ? 'border-indigo-500 bg-indigo-950/50'
                  : 'border-slate-700 hover:border-slate-500'
              }`}
            >
              <input
                type="radio"
                name="language"
                value={lang}
                checked={localLanguage === lang}
                onChange={() => setLocalLanguage(lang)}
                className="accent-indigo-500"
              />
              <span className="text-sm text-slate-200">
                {lang === 'en' ? t('settings_lang_en') : t('settings_lang_fr')}
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* Google Drive export */}
      <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Google Drive Export</h3>
        <p className="text-xs text-slate-400 mb-3">
          Enable exporting chat responses directly to Google Drive. Requires a Google Cloud project with the Drive API enabled and an OAuth 2.0 Desktop App credential.
        </p>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Client ID</label>
            <input
              type="text"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
              placeholder="xxxxx.apps.googleusercontent.com"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-900 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Client Secret</label>
            <input
              type="password"
              value={googleClientSecret}
              onChange={(e) => setGoogleClientSecret(e.target.value)}
              placeholder="GOCSPX-…"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-900 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => void handleGoogleAuth()}
              disabled={googleAuthStatus === 'loading' || !googleClientId || !googleClientSecret}
              className="px-4 py-2 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {googleAuthStatus === 'loading' ? 'Opening browser…' : googleAuthStatus === 'ok' ? '↻ Re-authorize' : 'Authorize Google Drive'}
            </button>
            {googleAuthStatus === 'ok' && (
              <span className="text-xs text-green-400">✓ Connected</span>
            )}
            {googleAuthStatus === 'error' && googleAuthError && (
              <span className="text-xs text-red-400">{googleAuthError}</span>
            )}
          </div>
        </div>
      </section>

      {/* MCP Integration */}
      <MCPSetup />

      {/* Save */}
      <div className="flex items-center gap-3">
        <button
          onClick={handleSave}
          className="px-5 py-2 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
        >
          {t('settings_save')}
        </button>
        {saved && (
          <span className="text-sm text-green-400">{t('settings_saved')}</span>
        )}
        {saveError && (
          <span className="text-sm text-red-400">{saveError}</span>
        )}
      </div>
    </div>
  )
}
