/**
 * Tests IPC — sources-ipc.ts (Story 2.1)
 * Valide : sources:ingest, sources:list, sources:delete handlers
 * Pattern : mock fetch + readFileSync, appel handlers directement
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock fs (readFileSync)
vi.mock('fs', () => ({
  readFileSync: vi.fn().mockReturnValue(Buffer.from('file content')),
  createReadStream: vi.fn(),
}))

// Mock path
vi.mock('path', () => ({
  basename: vi.fn((p: string) => p.split('/').pop() ?? p),
}))

// Capture handlers via inline mock — persiste à travers clearAllMocks()
const handlers: Record<string, (event: unknown, data?: unknown) => Promise<unknown>> = {}

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (event: unknown, data?: unknown) => Promise<unknown>) => {
      handlers[channel] = handler
    }),
  },
}))

// Mock constants
vi.mock('../../../lib/constants', () => ({
  API_BASE_URL: 'http://127.0.0.1:8000',
}))

// Mock global fetch
const mockFetch = vi.fn()
global.fetch = mockFetch

// Mock global Blob
global.Blob = class MockBlob {
  constructor(public parts: unknown[]) {}
} as unknown as typeof Blob

// Mock global FormData
global.FormData = class MockFormData {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  append(_key: string, _value: unknown) {}
} as unknown as typeof FormData

import { registerSourcesIpcHandlers } from '../ipc/sources-ipc'

describe('registerSourcesIpcHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.keys(handlers).forEach((k) => delete handlers[k])
    registerSourcesIpcHandlers()
  })

  // -------------------------------------------------------------------------
  // Registration
  // -------------------------------------------------------------------------

  it('T6.1 — enregistre sources:ingest, sources:ingest-url, sources:ingest-github, sources:list, sources:delete, sources:test-query, sources:reingest', () => {
    expect(handlers['sources:ingest']).toBeDefined()
    expect(handlers['sources:ingest-url']).toBeDefined()
    expect(handlers['sources:ingest-github']).toBeDefined()
    expect(handlers['sources:list']).toBeDefined()
    expect(handlers['sources:delete']).toBeDefined()
    expect(handlers['sources:test-query']).toBeDefined()
    expect(handlers['sources:reingest']).toBeDefined()
  })

  // -------------------------------------------------------------------------
  // sources:ingest
  // -------------------------------------------------------------------------

  it('T6.2 — sources:ingest retourne { success: true, data } si FastAPI 201', async () => {
    const fakeData = {
      source_id: 'abc-123',
      name: 'test.pdf',
      type: 'pdf',
      chunks_count: 5,
      quality_score: 7.5,
      ingested_at: '2026-03-10T10:00:00Z',
      suggested_tags: ['Python', 'Test'],
      already_exists: false,
    }

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => fakeData,
    })

    const result = (await handlers['sources:ingest']({}, {
      filePath: '/home/user/test.pdf',
    })) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual(fakeData)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/sources',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('T6.3 — sources:ingest retourne { success: false } si FastAPI 422', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({
        detail: { error: 'unsupported_format', message: 'Format non supporté' },
      }),
    })

    const result = (await handlers['sources:ingest']({}, {
      filePath: '/home/user/virus.exe',
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('unsupported_format')
    expect(result.message).toBe('Format non supporté')
  })

  it('T6.4 — sources:ingest retourne network_error si fetch lève une exception', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Connection refused'))

    const result = (await handlers['sources:ingest']({}, {
      filePath: '/home/user/test.pdf',
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
    expect(result.message).toContain('Connection refused')
  })

  // -------------------------------------------------------------------------
  // sources:list
  // -------------------------------------------------------------------------

  it('T6.5 — sources:list retourne { success: true, data: [] } si liste vide', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [],
    })

    const result = (await handlers['sources:list']({})) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual([])
    expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:8000/sources')
  })

  it('T6.6 — sources:list retourne la liste des sources', async () => {
    const fakeSources = [
      { id: 's1', name: 'doc1.pdf', type: 'pdf', status: 'ready', chunks_count: 3 },
      { id: 's2', name: 'doc2.md', type: 'md', status: 'ready', chunks_count: 1 },
    ]

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => fakeSources,
    })

    const result = (await handlers['sources:list']({})) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(Array.isArray(result.data)).toBe(true)
    expect((result.data as unknown[]).length).toBe(2)
  })

  it('T6.7 — sources:list retourne network_error si fetch échoue', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'))

    const result = (await handlers['sources:list']({})) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
  })

  // -------------------------------------------------------------------------
  // sources:ingest-url
  // -------------------------------------------------------------------------

  it('T7.1 — sources:ingest-url retourne { success: true, data } si FastAPI 201', async () => {
    const fakeData = {
      source_id: 'url-abc-123',
      name: 'https://example.com',
      type: 'url',
      chunks_count: 12,
      pages_crawled: 3,
      pages_detected: 5,
      quality_score: 8.0,
      ingested_at: '2026-03-10T10:00:00Z',
      suggested_tags: ['Example'],
      already_exists: false,
      test_query: 'What is example.com?',
    }

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => fakeData,
    })

    const result = (await handlers['sources:ingest-url']({}, {
      url: 'https://example.com',
      depth: 1,
    })) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual(fakeData)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/sources/url',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://example.com', depth: 1, tags: [] }),
      })
    )
  })

  it('T7.2 — sources:ingest-url retourne { success: false } si 422 invalid_url', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({
        detail: { error: 'invalid_url', message: 'URL invalide' },
      }),
    })

    const result = (await handlers['sources:ingest-url']({}, {
      url: 'not-a-url',
      depth: 1,
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('invalid_url')
  })

  it('T7.3 — sources:ingest-url retourne network_error si fetch échoue', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'))

    const result = (await handlers['sources:ingest-url']({}, {
      url: 'https://example.com',
      depth: 1,
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
  })

  it('T7.4 — sources:ingest-url utilise depth=1 par défaut', async () => {
    const fakeData = {
      source_id: 'url-def-456', name: 'https://x.com', type: 'url',
      chunks_count: 5, pages_crawled: 1, pages_detected: 1,
      quality_score: 7.0, ingested_at: '2026-03-10T10:00:00Z',
      suggested_tags: [], already_exists: false, test_query: '',
    }

    mockFetch.mockResolvedValueOnce({
      ok: true, status: 201,
      json: async () => fakeData,
    })

    await handlers['sources:ingest-url']({}, { url: 'https://x.com' })

    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string) as Record<string, unknown>
    expect(body.depth).toBe(1)
    expect(body.tags).toEqual([])
  })

  // -------------------------------------------------------------------------
  // sources:ingest-github
  // -------------------------------------------------------------------------

  it('T10.1 — sources:ingest-github retourne { success: true, data } si FastAPI 201', async () => {
    const fakeData = {
      source_id: 'gh-abc-123',
      name: 'owner/my-repo',
      type: 'github',
      files_indexed: 12,
      chunks_count: 45,
      quality_score: 7.8,
      ingested_at: '2026-03-10T10:00:00Z',
      suggested_tags: ['My-repo', 'Python'],
      already_exists: false,
    }

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => fakeData,
    })

    const result = (await handlers['sources:ingest-github']({}, {
      repoUrl: 'https://github.com/owner/my-repo',
    })) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual(fakeData)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/sources/github',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_url: 'https://github.com/owner/my-repo', tags: [] }),
      })
    )
  })

  it('T10.2 — sources:ingest-github retourne { success: false } si 422 invalid_repo_url', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({
        detail: { error: 'invalid_repo_url', message: 'URL GitHub invalide' },
      }),
    })

    const result = (await handlers['sources:ingest-github']({}, {
      repoUrl: 'https://gitlab.com/owner/repo',
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('invalid_repo_url')
  })

  it('T10.3 — sources:ingest-github retourne network_error si fetch échoue', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'))

    const result = (await handlers['sources:ingest-github']({}, {
      repoUrl: 'https://github.com/owner/repo',
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
  })

  // -------------------------------------------------------------------------
  // sources:delete (Story 2.5 — implémentation réelle)
  // -------------------------------------------------------------------------

  it('T12.1 — sources:delete retourne { success: true } si FastAPI 204', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => ({}),
    })

    const result = (await handlers['sources:delete']({}, { sourceId: 'src-abc-123' })) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/sources/src-abc-123',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('T12.2 — sources:delete retourne { success: false, error: "source_not_found" } si 404', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({
        detail: { error: 'source_not_found', message: 'Source introuvable : src-xyz' },
      }),
    })

    const result = (await handlers['sources:delete']({}, { sourceId: 'src-xyz' })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('source_not_found')
    expect(result.message).toBe('Source introuvable : src-xyz')
  })

  it('T12.3 — sources:delete retourne network_error si fetch échoue', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'))

    const result = (await handlers['sources:delete']({}, { sourceId: 'src-abc' })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
  })

  // -------------------------------------------------------------------------
  // sources:reingest (Story 2.5)
  // -------------------------------------------------------------------------

  it('T13.1 — sources:reingest retourne { success: true, data } si FastAPI 200', async () => {
    const fakeData = {
      source_id: 'new-src-uuid',
      name: 'example.com',
      type: 'url',
      chunks_count: 10,
      quality_score: 7.5,
      ingested_at: '2026-03-10T12:00:00Z',
      chunks_updated: 10,
      chunks_unchanged: 0,
      already_up_to_date: false,
    }

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => fakeData,
    })

    const result = (await handlers['sources:reingest']({}, { sourceId: 'src-url-123' })) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual(fakeData)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/sources/src-url-123/reingest',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
    )
  })

  it('T13.2 — sources:reingest retourne { success: false, error: "file_reingest_not_supported" } si 422', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({
        detail: { error: 'file_reingest_not_supported', message: 'Les fichiers doivent être réingérés via upload' },
      }),
    })

    const result = (await handlers['sources:reingest']({}, { sourceId: 'src-pdf-123' })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('file_reingest_not_supported')
  })

  it('T13.3 — sources:reingest retourne network_error si fetch échoue', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'))

    const result = (await handlers['sources:reingest']({}, { sourceId: 'src-url-123' })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
  })

  // -------------------------------------------------------------------------
  // sources:test-query (Story 2.4)
  // -------------------------------------------------------------------------

  it('T11.1 — sources:test-query retourne { success: true, data } si FastAPI 200', async () => {
    const fakeData = {
      results: [
        { text: 'Introduction au Python', score: 0.92, file_path: null },
        { text: 'Variables et types', score: 0.78, file_path: null },
      ],
      source_name: 'doc.pdf',
    }

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => fakeData,
    })

    const result = (await handlers['sources:test-query']({}, {
      sourceId: 'src-uuid-1',
      question: 'Qu\'est-ce que Python ?',
    })) as Record<string, unknown>

    expect(result.success).toBe(true)
    expect(result.data).toEqual(fakeData)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/sources/src-uuid-1/test-query',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Qu\'est-ce que Python ?' }),
      })
    )
  })

  it('T11.2 — sources:test-query retourne { success: false, error: "source_not_found" } si 404', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({
        detail: { error: 'source_not_found', message: 'Source introuvable' },
      }),
    })

    const result = (await handlers['sources:test-query']({}, {
      sourceId: 'inexistant-id',
      question: 'Test ?',
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('source_not_found')
    expect(result.message).toBe('Source introuvable')
  })

  it('T11.3 — sources:test-query retourne network_error si fetch échoue', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'))

    const result = (await handlers['sources:test-query']({}, {
      sourceId: 'src-uuid-1',
      question: 'Test ?',
    })) as Record<string, unknown>

    expect(result.success).toBe(false)
    expect(result.error).toBe('network_error')
  })
})
