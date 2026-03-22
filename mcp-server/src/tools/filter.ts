/**
 * MCP Tool: filter — recherche vectorielle avec filtres metadata (Story 5.1)
 * Filtres supportés: type, source_id, tags (OR), date_from, date_to (ISO 8601)
 */
import type { ChunkResult } from './search.js'

export async function filterChunks(
  query: string,
  filters: Record<string, unknown>,
  limit: number = 5,
  apiUrl: string = 'http://localhost:8000'
): Promise<ChunkResult[]> {
  const response = await fetch(`${apiUrl}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit, filters }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`FastAPI error: ${response.status}`)
  return response.json() as Promise<ChunkResult[]>
}
