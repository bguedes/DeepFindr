import { describe, it, expect, vi, beforeEach } from 'vitest'
import { askRag } from '../src/tools/ask.js'
import { searchChunks } from '../src/tools/search.js'
import { filterChunks } from '../src/tools/filter.js'
import { listSources } from '../src/tools/sources.js'

// Helper pour créer un ReadableStream simulant le SSE
function makeSseStream(events: Array<string | Record<string, unknown>>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const event of events) {
        const line = typeof event === 'string'
          ? `data: ${event}\n\n`
          : `data: ${JSON.stringify(event)}\n\n`
        controller.enqueue(encoder.encode(line))
      }
      controller.close()
    },
  })
}

const FAKE_CHUNKS = [
  { text: 'OCI Object Storage est scalable.', score: 0.92, source_id: 's1', source_name: 'OCI Docs', source_type: 'pdf', ingested_at: null },
  { text: 'Buckets et namespaces.', score: 0.78, source_id: 's1', source_name: 'OCI Docs', source_type: 'pdf', ingested_at: null },
]

const FAKE_SOURCES = [
  { id: 's1', name: 'OCI Docs PDF', type: 'pdf', url: null, ingested_at: '2026-01-15T10:00:00', chunks_count: 45, quality_score: 8.5, tags: ['OCI'], status: 'ready' },
]

describe('ask_rag', () => {
  beforeEach(() => { vi.restoreAllMocks() })

  it('T9.1 — accumule les tokens et retourne la structure complète', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      body: makeSseStream([
        { type: 'token', content: 'OCI Object Storage' },
        { type: 'token', content: ' est scalable.' },
        { type: 'sources', sources: [{ title: 'OCI Docs', url: 'https://docs.oracle.com' }] },
        { type: 'confidence', level: 'rag_sourced', score: 0.89 },
        { type: 'done' },
      ]),
    }))

    const result = await askRag("Qu'est-ce qu'OCI ?")
    expect(result.text).toBe('OCI Object Storage est scalable.')
    expect(result.ragSourced).toBe(true)
    expect(result.confidenceScore).toBeCloseTo(0.89)
    expect(result.sources).toHaveLength(1)
  })

  it('T9.2 — ignore les pings sans erreur', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      body: makeSseStream([
        { type: 'token', content: 'Bonjour' },
        'ping',
        'ping',
        { type: 'done' },
      ]),
    }))

    const result = await askRag('Test')
    expect(result.text).toBe('Bonjour')
    expect(result.ragSourced).toBe(false)
  })

  it('T9.3 — lève une Error si event type=error reçu', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      body: makeSseStream([
        { type: 'error', message: 'Ollama unavailable' },
      ]),
    }))

    await expect(askRag('Question')).rejects.toThrow('Ollama unavailable')
  })
})

describe('search_chunks', () => {
  it('T9.4 — appelle POST /search et retourne la liste de chunks', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => FAKE_CHUNKS })
    vi.stubGlobal('fetch', mockFetch)

    const result = await searchChunks('OCI Object Storage', 5)
    expect(result).toHaveLength(2)
    expect(result[0].text).toBe('OCI Object Storage est scalable.')
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8000/search',
      expect.objectContaining({ method: 'POST' })
    )
    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body).toEqual({ query: 'OCI Object Storage', limit: 5, filters: {} })
  })
})

describe('filter_chunks', () => {
  it('T9.5 — transmet les filtres fournis à POST /search', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => FAKE_CHUNKS })
    vi.stubGlobal('fetch', mockFetch)

    const filters = { type: 'pdf', tags: ['OCI'] }
    await filterChunks('OCI', filters, 3)

    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body.filters).toEqual(filters)
    expect(body.limit).toBe(3)
  })
})

describe('list_sources', () => {
  it('T9.6 — appelle GET /sources et retourne la liste des sources', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => FAKE_SOURCES })
    vi.stubGlobal('fetch', mockFetch)

    const result = await listSources()
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('OCI Docs PDF')
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:8000/sources', expect.any(Object))
  })
})
