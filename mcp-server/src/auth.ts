/**
 * MCP authentication — validation du token d'accès (Story 5.2 — AC4, AC5, FR-27, NFR-S2)
 * Le token est généré et stocké dans le keychain OS par Electron (keychain.ts).
 * Le serveur MCP reçoit le token via process.env.TBM_TOKEN (passé par Electron ou mcp.json).
 * Jamais stocké en clair — la gestion keychain est côté Electron, pas côté serveur.
 */

export const SERVICE_NAME = 'DeepFindr'
export const TOKEN_KEY = 'mcp_access_token'

/**
 * Retourne le token MCP depuis process.env.TBM_TOKEN.
 * Le token est géré par Electron main (keychain.ts) et transmis via env var.
 * @throws Error si TBM_TOKEN n'est pas défini
 */
export async function getOrCreateToken(): Promise<string> {
  const token = process.env.TBM_TOKEN ?? ''
  if (!token) {
    throw new Error('[auth] TBM_TOKEN non défini — le token est géré par Electron (keychain.ts)')
  }
  return token
}

/**
 * Valide un token fourni par un client MCP.
 * Compare le token fourni au TBM_TOKEN reçu via variable d'environnement.
 * @returns true si le token correspond et est non vide
 */
export async function validateToken(providedToken: string): Promise<boolean> {
  const expectedToken = process.env.TBM_TOKEN ?? ''
  return providedToken.length > 0 && providedToken === expectedToken
}
