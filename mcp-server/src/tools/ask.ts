/**
 * MCP Tool: ask — requête RAG complète via POST /chat/ask SSE (Story 5.1)
 * Consomme le flux SSE, accumule les events, retourne une réponse structurée.
 */

export interface AskResult {
  text: string
  sources: Record<string, unknown>[]
  ragSourced: boolean
  confidenceScore: number
}

interface SseEvent {
  type: 'token' | 'sources' | 'confidence' | 'done' | 'error'
  content?: string
  sources?: Record<string, unknown>[]
  level?: string
  score?: number
  message?: string
}

export async function askRag(
  question: string,
  clientProfile: string = '',
  mode: 'live' | 'prep' = 'prep',
  apiUrl: string = 'http://localhost:8000'
): Promise<AskResult> {
  const response = await fetch(`${apiUrl}/chat/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, client_profile: clientProfile, filters: {}, mode }),
    signal: AbortSignal.timeout(60_000),
  })

  if (!response.ok || !response.body) {
    throw new Error(`FastAPI error: ${response.status}`)
  }

  const textParts: string[] = []
  let sources: Record<string, unknown>[] = []
  let confidenceScore = 0
  let ragSourced = false

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let isDone = false

  try {
    while (!isDone) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const data = line.slice(6).trim()
        if (data === 'ping') continue
        try {
          const event = JSON.parse(data) as SseEvent
          if (event.type === 'token') {
            textParts.push(event.content ?? '')
          } else if (event.type === 'sources') {
            sources = event.sources ?? []
          } else if (event.type === 'confidence') {
            confidenceScore = event.score ?? 0
            ragSourced = event.level === 'rag_sourced'
          } else if (event.type === 'done') {
            isDone = true
            break
          } else if (event.type === 'error') {
            throw new Error(event.message ?? 'RAG pipeline error')
          }
        } catch (e) {
          if (e instanceof SyntaxError) continue
          throw e
        }
      }
    }
  } finally {
    void reader.cancel()
  }

  return { text: textParts.join(''), sources, ragSourced, confidenceScore }
}
