/**
 * Stockage sécurisé du token MCP via electron.safeStorage (Story 5.2 — AC1)
 * Le token est chiffré avec le keychain OS (macOS Keychain, Windows DPAPI).
 * Jamais stocké en clair. Remplace keytar (archivé déc 2022).
 *
 * Flux :
 *   1. Premier appel → randomUUID() → safeStorage.encryptString() → userData/mcp-token.enc
 *   2. Appels suivants → lire le fichier → safeStorage.decryptString()
 */
import { safeStorage, app } from 'electron'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'

const TOKEN_FILENAME = 'mcp-token.enc'

function getTokenFilePath(): string {
  return join(app.getPath('userData'), TOKEN_FILENAME)
}

/**
 * Retourne le token MCP existant ou en génère un nouveau.
 * Stocke le token chiffré dans userData/mcp-token.enc.
 * @throws Error si safeStorage n'est pas disponible sur ce système
 */
export async function getOrCreateMcpToken(): Promise<string> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('[keychain] safeStorage non disponible sur ce système')
  }
  const filePath = getTokenFilePath()
  if (existsSync(filePath)) {
    try {
      const encrypted = readFileSync(filePath)
      return safeStorage.decryptString(encrypted)
    } catch {
      // Fichier .enc illisible ou chiffré avec une clé différente (réinstallation OS, migration)
      // On régénère un nouveau token propre
      console.error('[keychain] Fichier .enc illisible — régénération du token MCP')
    }
  }
  const token = randomUUID()
  const encrypted = safeStorage.encryptString(token)
  writeFileSync(filePath, encrypted)
  return token
}

/**
 * Retourne le token MCP stocké, ou null s'il n'a pas encore été généré.
 */
export async function getMcpTokenFromKeychain(): Promise<string | null> {
  if (!safeStorage.isEncryptionAvailable()) return null
  const filePath = getTokenFilePath()
  if (!existsSync(filePath)) return null
  try {
    const encrypted = readFileSync(filePath)
    return safeStorage.decryptString(encrypted)
  } catch {
    // Fichier .enc illisible ou clé changée — traité comme absent
    return null
  }
}
