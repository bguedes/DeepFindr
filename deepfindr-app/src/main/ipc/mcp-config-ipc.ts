/**
 * IPC handlers MCP config — génération mcp.json et instructions d'intégration (Story 5.2 — AC2, AC3)
 * mcp:generate-config    — génère le fichier mcp.json au chemin spécifié (ou Cursor par défaut)
 * mcp:get-setup-instructions — retourne les infos de config et instructions pas-à-pas
 */
import { ipcMain } from 'electron'
import { generateMcpConfig, getDefaultMcpPaths } from '../mcp-config.js'
import { getMcpTokenFromKeychain } from '../keychain.js'

export function registerMcpConfigIpcHandlers(): void {
  ipcMain.handle('mcp:generate-config', async (_event, outputPath?: string) => {
    try {
      const paths = getDefaultMcpPaths()
      const target = outputPath ?? paths.cursor
      await generateMcpConfig(target)
      return { success: true, configPath: target }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('mcp:get-setup-instructions', async () => {
    try {
      const paths = getDefaultMcpPaths()
      let hasTokenGenerated = false
      try {
        const token = await getMcpTokenFromKeychain()
        hasTokenGenerated = token !== null
      } catch {
        // Fichier .enc corrompu ou clé changée — traité comme "pas de token"
        hasTokenGenerated = false
      }
      return {
        cursorConfigPath: paths.cursor,
        claudeDesktopConfigPath: paths.claudeDesktop,
        hasTokenGenerated,
        instructions: {
          step1: 'Cliquez sur "Générer la configuration" pour créer le fichier mcp.json',
          step2: `Le fichier sera créé dans : ${paths.cursor}`,
          step3: 'Redémarrez Cursor IDE (Cmd+Shift+P → "Reload Window")',
          step4: 'Vérifiez la connexion MCP dans Cursor → Settings → MCP',
        },
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, error: message, hasTokenGenerated: false }
    }
  })
}
