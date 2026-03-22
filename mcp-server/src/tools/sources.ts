/**
 * MCP Tool: sources — liste des sources indexées via GET /sources (Story 5.1)
 */

export interface SourceResponse {
  id: string
  name: string
  type: string
  url: string | null
  ingested_at: string | null
  chunks_count: number
  quality_score: number | null
  tags: string[]
  status: string
}

export async function listSources(
  apiUrl: string = 'http://localhost:8000'
): Promise<SourceResponse[]> {
  const response = await fetch(`${apiUrl}/sources`, {
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`FastAPI error: ${response.status}`)
  return response.json() as Promise<SourceResponse[]>
}
