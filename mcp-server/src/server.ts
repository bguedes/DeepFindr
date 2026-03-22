/**
 * DeepFindr MCP Server — stdio transport (FR-24, Story 5.1)
 * Lancé par Cursor/Claude Desktop via mcp.json (généré en Story 5.2)
 * ou par Electron Main via mcp:spawn IPC.
 *
 * Outils: ask, search, filter, sources
 * Transport: stdio (défaut McpServer)
 * Boundary 5 : appels HTTP FastAPI uniquement — jamais Qdrant/SQLite direct.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { askRag } from './tools/ask.js'
import { searchChunks } from './tools/search.js'
import { filterChunks } from './tools/filter.js'
import { listSources } from './tools/sources.js'

// AC4 : TBM_TOKEN obligatoire — rejet si absent (connexion non authentifiée)
const tbmToken = process.env.TBM_TOKEN ?? ''
if (!tbmToken) {
  console.error('[mcp-server] ERROR: TBM_TOKEN non défini — connexion rejetée (AC4)')
  process.exit(1)
}
// AC5 : token valide → serveur démarre normalement
const apiUrl = process.env.TBM_API_URL ?? 'http://localhost:8000'
// stderr uniquement — stdout est réservé au JSON-RPC MCP stdio
console.error(`[mcp-server] Démarrage — API: ${apiUrl}`)

export function createServer(apiUrl: string): McpServer {
  const server = new McpServer({ name: 'DeepFindr', version: '1.0.0' })

  server.tool(
    'ask',
    'Interroge la base de connaissances DeepFindr via le pipeline RAG complet. Retourne texte, sources citées et niveau de confiance.',
    {
      question: z.string().min(1).describe('Question en langage naturel'),
      client_profile: z.string().optional().default('').describe('Profil client injecté dans le contexte'),
      mode: z.enum(['live', 'prep']).optional().default('prep').describe('live=7B rapide, prep=14B précis'),
    },
    async ({ question, client_profile, mode }) => {
      const result = await askRag(question, client_profile ?? '', mode ?? 'prep', apiUrl)
      return { content: [{ type: 'text', text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'search',
    'Recherche vectorielle brute dans la base de connaissances (sans LLM). Retourne les chunks les plus pertinents.',
    {
      query: z.string().min(1).describe('Requête de recherche'),
      limit: z.number().int().min(1).max(20).optional().default(5).describe('Nombre max de résultats'),
    },
    async ({ query, limit }) => {
      const result = await searchChunks(query, limit ?? 5, apiUrl)
      return { content: [{ type: 'text', text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'filter',
    'Recherche vectorielle avec filtres metadata (type, source_id, tags, dates). Exemple filters: {"type":"pdf","tags":["OCI"]}',
    {
      query: z.string().min(1).describe('Requête de recherche'),
      filters: z.record(z.unknown()).describe('Filtres: {type?, source_id?, tags?, date_from?, date_to?}'),
      limit: z.number().int().min(1).max(20).optional().default(5).describe('Nombre max de résultats'),
    },
    async ({ query, filters, limit }) => {
      const result = await filterChunks(query, filters as Record<string, unknown>, limit ?? 5, apiUrl)
      return { content: [{ type: 'text', text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'sources',
    'Liste toutes les sources indexées dans DeepFindr avec leurs métadonnées (nom, type, date, chunks, tags).',
    {},
    async () => {
      const result = await listSources(apiUrl)
      return { content: [{ type: 'text', text: JSON.stringify(result) }] }
    }
  )

  return server
}

async function main(): Promise<void> {
  const server = createServer(apiUrl)
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((err) => {
  console.error('[mcp-server] Fatal error:', err)
  process.exit(1)
})
