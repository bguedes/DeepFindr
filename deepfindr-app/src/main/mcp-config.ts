/**
 * Génération du fichier mcp.json pour Cursor IDE et Claude Desktop (Story 5.2 — AC2)
 * Le token MCP est récupéré depuis le keychain OS via keychain.ts — jamais en clair (AC1, FR-27)
 * Command : node (plus Python depuis Story 5.1)
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs'
import { join, dirname } from 'path'
import { app } from 'electron'
import { getOrCreateMcpToken } from './keychain.js'

export interface McpConfig {
  mcpServers: {
    deepfindr: {
      command: string
      args: string[]
      env: {
        DEEPFINDR_TOKEN: string
        DEEPFINDR_API_URL: string
      }
    }
  }
}

/**
 * Retourne le chemin absolu vers mcp-server/dist/server.js.
 * En dev  : app.getAppPath()/../mcp-server/dist/server.js
 * En prod : process.resourcesPath/mcp-server/dist/server.js
 */
export function getMcpServerPath(): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'mcp-server', 'dist', 'server.js')
  }
  return join(app.getAppPath(), '..', 'mcp-server', 'dist', 'server.js')
}

/**
 * Retourne les chemins par défaut pour Cursor et Claude Desktop selon la plateforme.
 */
export function getDefaultMcpPaths(): { cursor: string; claudeDesktop: string } {
  const home = app.getPath('home')
  return {
    cursor: join(home, '.cursor', 'mcp.json'),
    claudeDesktop:
      process.platform === 'darwin'
        ? join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
        : join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json'),
  }
}

/**
 * Génère le fichier mcp.json au chemin spécifié.
 * Crée le répertoire parent si nécessaire.
 * @param outputPath Chemin complet de destination (ex: ~/.cursor/mcp.json)
 * @returns Le token MCP utilisé (récupéré depuis keychain)
 */
export async function generateMcpConfig(outputPath: string): Promise<string> {
  const token = await getOrCreateMcpToken()
  const serverPath = getMcpServerPath()

  // Lire la config existante et merger pour préserver les autres serveurs MCP
  let existing: Record<string, unknown> = {}
  if (existsSync(outputPath)) {
    try {
      existing = JSON.parse(readFileSync(outputPath, 'utf8')) as Record<string, unknown>
    } catch {
      // Fichier corrompu — repartir de zéro
      existing = {}
    }
  }

  const existingServers = (existing.mcpServers as Record<string, unknown> | undefined) ?? {}
  const config = {
    ...existing,
    mcpServers: {
      ...existingServers,
      deepfindr: {
        command: 'node',
        args: [serverPath],
        env: {
          DEEPFINDR_TOKEN: token,
          DEEPFINDR_API_URL: 'http://localhost:8000',
        },
      },
    },
  }

  const dir = dirname(outputPath)
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  writeFileSync(outputPath, JSON.stringify(config, null, 2), 'utf8')
  return token
}
