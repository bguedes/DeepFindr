/**
 * MCP Tool: search — recherche vectorielle brute via POST /search (Story 5.1)
 */

export interface ChunkResult {
  text: string
  score: number
  source_id: string
  source_name: string
  source_type: string
  ingested_at: string | null
}

export async function searchChunks(
  query: string,
  limit: number = 5,
  apiUrl: string = 'http://localhost:8000'
): Promise<ChunkResult[]> {
  const response = await fetch(`${apiUrl}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit, filters: {} }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`FastAPI error: ${response.status}`)
  return response.json() as Promise<ChunkResult[]>
}
