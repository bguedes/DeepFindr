/**
 * Tests — sseClient.ts (Story 3.2 + Story 4.2)
 * Valide : dispatch tokens, sources, confidence, done, ping ignoré, erreur SSE, paramètre mode.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { streamQuery } from '../sseClient'

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Encode une chaîne SSE complète en ReadableStream */
function createSseStream(rawText: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(rawText))
      controller.close()
    },
  })
}

/** Mock fetch avec un stream SSE donné */
function mockFetchWithSse(sseText: string): void {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    statusText: 'OK',
    body: createSseStream(sseText),
  })
}

/** Callbacks vides par défaut — override dans chaque test */
function makeCallbacks() {
  return {
    onToken: vi.fn(),
    onSources: vi.fn(),
    onConfidence: vi.fn(),
    onDone: vi.fn(),
    onError: vi.fn(),
  }
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('sseClient — streamQuery', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('T8.1 — dispatch token via onToken (AC1)', async () => {
    const sse = 'data: {"type":"token","content":"Bonjour"}\n\ndata: {"type":"done"}\n\n'
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    expect(callbacks.onToken).toHaveBeenCalledWith('Bonjour')
    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
  })

  it('T8.2 — dispatch sources via onSources avec mapping ingested_at → ingestedAt (AC1)', async () => {
    const sources = JSON.stringify([
      { title: 'Doc RAG', url: 'https://example.com/doc', ingested_at: '2026-01-15T10:00:00Z' },
    ])
    const sse = `data: {"type":"sources","sources":${sources}}\n\ndata: {"type":"done"}\n\n`
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    expect(callbacks.onSources).toHaveBeenCalledWith([
      { title: 'Doc RAG', url: 'https://example.com/doc', ingestedAt: '2026-01-15T10:00:00Z' },
    ])
  })

  it('T8.3 — dispatch confidence via onConfidence (AC1)', async () => {
    const sse =
      'data: {"type":"confidence","level":"rag_sourced","score":0.87}\n\ndata: {"type":"done"}\n\n'
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    expect(callbacks.onConfidence).toHaveBeenCalledWith('rag_sourced', 0.87)
    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
  })

  it('T8.4 — dispatch done via onDone (AC1)', async () => {
    const sse = 'data: {"type":"done"}\n\n'
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
    expect(callbacks.onError).not.toHaveBeenCalled()
  })

  it('T8.5 — ping ignoré silencieusement — aucun callback appelé (AC1)', async () => {
    const sse = 'data: ping\n\ndata: {"type":"done"}\n\n'
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    // ping ne doit déclencher aucun callback; seul done est appelé
    expect(callbacks.onToken).not.toHaveBeenCalled()
    expect(callbacks.onSources).not.toHaveBeenCalled()
    expect(callbacks.onConfidence).not.toHaveBeenCalled()
    expect(callbacks.onError).not.toHaveBeenCalled()
    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
  })

  it('T8.6 — dispatch error event via onError (AC1)', async () => {
    const sse = 'data: {"type":"error","message":"Service LLM indisponible"}\n\n'
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    expect(callbacks.onError).toHaveBeenCalledWith('Service LLM indisponible')
    expect(callbacks.onDone).not.toHaveBeenCalled()
  })

  it('T6.1a — mode "live" passé dans le body fetch (AC4 Story 4.2)', async () => {
    const sse = 'data: {"type":"done"}\n\n'
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      statusText: 'OK',
      body: createSseStream(sse),
    })
    global.fetch = mockFetch

    const callbacks = makeCallbacks()
    await streamQuery('q', '', {}, callbacks, 'live')

    const fetchCall = mockFetch.mock.calls[0]
    const bodyParsed = JSON.parse(fetchCall[1].body as string)
    expect(bodyParsed.mode).toBe('live')
    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
  })

  it('T6.1b — mode "prep" par défaut si 5ème argument absent (régression T8.1)', async () => {
    const sse = 'data: {"type":"done"}\n\n'
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      statusText: 'OK',
      body: createSseStream(sse),
    })
    global.fetch = mockFetch

    const callbacks = makeCallbacks()
    await streamQuery('q', '', {}, callbacks) // sans mode

    const fetchCall = mockFetch.mock.calls[0]
    const bodyParsed = JSON.parse(fetchCall[1].body as string)
    expect(bodyParsed.mode).toBe('prep')
  })

  it('T6.2 — bucket_ids transmis dans le body fetch quand spécifié (Story 7.4 T1.2)', async () => {
    const sse = 'data: {"type":"done"}\n\n'
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      statusText: 'OK',
      body: createSseStream(sse),
    })
    global.fetch = mockFetch

    const callbacks = makeCallbacks()
    await streamQuery('q', '', {}, callbacks, 'prep', ['b1', 'b2'])

    const fetchCall = mockFetch.mock.calls[0]
    const bodyParsed = JSON.parse(fetchCall[1].body as string)
    expect(bodyParsed.bucket_ids).toEqual(['b1', 'b2'])
    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
  })

  it('T6.3 — bucket_ids vide par défaut si 6ème argument absent (Story 7.4 T1.1)', async () => {
    const sse = 'data: {"type":"done"}\n\n'
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      statusText: 'OK',
      body: createSseStream(sse),
    })
    global.fetch = mockFetch

    const callbacks = makeCallbacks()
    await streamQuery('q', '', {}, callbacks) // sans bucketIds — doit envoyer []

    const fetchCall = mockFetch.mock.calls[0]
    const bodyParsed = JSON.parse(fetchCall[1].body as string)
    expect(bodyParsed.bucket_ids).toEqual([])
  })

  it('T8.7 — stream fermé sans event done → onDone appelé (H1 resilience)', async () => {
    // Stream qui se ferme brutalement après un token, sans event done
    const sse = 'data: {"type":"token","content":"début..."}\n\n'
    mockFetchWithSse(sse)

    const callbacks = makeCallbacks()
    await streamQuery('test', '', {}, callbacks)

    expect(callbacks.onToken).toHaveBeenCalledWith('début...')
    // onDone doit être appelé même sans event done explicite pour débloquer l'UI
    expect(callbacks.onDone).toHaveBeenCalledTimes(1)
    expect(callbacks.onError).not.toHaveBeenCalled()
  })
})
