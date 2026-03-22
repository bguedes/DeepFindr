/**
 * Composant MCPSetup — Instructions d'intégration MCP (Story 5.2 — AC3)
 * Affiche les instructions pas-à-pas pour configurer Cursor IDE / Claude Desktop.
 * Génère le fichier mcp.json via IPC mcp:generate-config.
 */
import React, { useState, useEffect } from 'react'

interface SetupInstructions {
  step1: string
  step2: string
  step3: string
  step4: string
}

interface SetupInfo {
  cursorConfigPath: string
  claudeDesktopConfigPath: string
  hasTokenGenerated: boolean
  instructions: SetupInstructions
}

export default function MCPSetup(): React.ReactElement {
  const [setupInfo, setSetupInfo] = useState<SetupInfo | null>(null)
  const [generating, setGenerating] = useState(false)
  const [generatedPath, setGeneratedPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadSetupInfo(): Promise<void> {
      try {
        const result = (await window.api.invoke('mcp:get-setup-instructions')) as SetupInfo
        setSetupInfo(result)
      } catch {
        setError('Impossible de charger les informations de configuration MCP')
      }
    }
    void loadSetupInfo()
  }, [])

  async function handleGenerate(): Promise<void> {
    setGenerating(true)
    setError(null)
    setGeneratedPath(null)
    try {
      const result = (await window.api.invoke('mcp:generate-config')) as {
        success: boolean
        configPath?: string
        error?: string
      }
      if (result.success && result.configPath) {
        setGeneratedPath(result.configPath)
        // Rafraîchir les infos (hasTokenGenerated devient true)
        const updated = (await window.api.invoke('mcp:get-setup-instructions')) as SetupInfo
        setSetupInfo(updated)
      } else {
        setError(result.error ?? 'Échec de la génération de la configuration')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <section className="bg-slate-800 rounded-lg border border-slate-700 p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-200">Intégration MCP</h3>
        {setupInfo && (
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              setupInfo.hasTokenGenerated
                ? 'bg-green-900/50 text-green-400 border border-green-700'
                : 'bg-slate-700 text-slate-400 border border-slate-600'
            }`}
          >
            {setupInfo.hasTokenGenerated ? 'Token généré' : 'Pas encore configuré'}
          </span>
        )}
      </div>

      <p className="text-xs text-slate-400 mb-4">
        Connectez DeepFindr à Cursor IDE ou Claude Desktop via le protocole MCP.
      </p>

      {setupInfo && (
        <div className="space-y-2 mb-4">
          {Object.entries(setupInfo.instructions).map(([key, text]) => (
            <div key={key} className="flex items-start gap-2">
              <span className="text-xs text-indigo-400 font-medium mt-0.5 shrink-0">
                {key.replace('step', '')}
              </span>
              <span className="text-xs text-slate-300">{text}</span>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={handleGenerate}
        disabled={generating}
        className="px-4 py-2 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium"
      >
        {generating ? 'Génération…' : 'Générer la configuration pour Cursor'}
      </button>

      {generatedPath && (
        <p className="mt-3 text-xs text-green-400">
          ✓ Configuration générée : <code className="text-slate-300">{generatedPath}</code>
        </p>
      )}

      {error && (
        <p className="mt-3 text-xs text-red-400">{error}</p>
      )}
    </section>
  )
}
