/**
 * Python path detection — pour lancer mcp-server/server.py
 * Le path Python est transmis via env dans mcp.json (FR-25)
 * Implémentation complète : Story 5.2
 */
import { execSync } from 'child_process'

/**
 * Détecte le chemin Python disponible sur la machine.
 * Priorité : python3 > python > erreur explicite
 * Implémenté dans Story 5.2.
 */
export function detectPythonPath(): string {
  // Stub — full implementation in Story 5.2
  try {
    const path = execSync('which python3 || which python', { encoding: 'utf8' }).trim()
    return path || 'python3'
  } catch {
    return 'python3'
  }
}
