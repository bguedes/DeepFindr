/**
 * Sources IPC handlers — ingestion, listing, suppression
 * Implémentation complète : Stories 2.1 (fichiers), 2.2 (URLs), 2.3 (GitHub), 2.5 (suppression)
 *
 * Sécurité IPC (NFR-S5) :
 *   - Seul le Main Process accède au filesystem (file paths reçus via dialog:open-file)
 *   - Le Renderer ne reçoit jamais de file path brut — uniquement des métadonnées retournées
 *
 * Runtime : Electron (Node 22+) — native fetch + FormData + Blob disponibles globalement
 */
import { readFileSync } from 'fs'
import { basename } from 'path'

import { ipcMain } from 'electron'

import { API_BASE_URL } from '../../../lib/constants'

interface IngestPayload {
  filePath: string
  tags?: string[]
  bucketId?: string | null
}

interface IngestUrlPayload {
  url: string
  depth?: number
  tags?: string[]
  bucketId?: string | null
}

interface IngestGitHubPayload {
  repoUrl: string
  tags?: string[]
  bucketId?: string | null
}

interface TestQueryPayload {
  sourceId: string
  question: string
}

interface DeletePayload {
  sourceId: string
}

interface ReingestPayload {
  sourceId: string
}

interface IngestYouTubePayload {
  url: string
  tags?: string[]
  bucketId?: string | null
}

export function registerSourcesIpcHandlers(): void {
  /**
   * sources:ingest — Ingère un fichier local via FastAPI POST /sources
   * Payload : { filePath: string, tags?: string[] }
   * Returns : { success: true, data: IngestResponse } | { success: false, error, message }
   */
  ipcMain.handle('sources:ingest', async (_event, payload: IngestPayload) => {
    const { filePath, tags = [], bucketId } = payload

    try {
      const fileBuffer = readFileSync(filePath)
      const blob = new Blob([fileBuffer])
      const form = new FormData()
      form.append('file', blob, basename(filePath))
      if (tags.length > 0) {
        form.append('tags', JSON.stringify(tags))
      }
      if (bucketId != null) {
        form.append('bucket_id', bucketId)
      }

      const response = await fetch(`${API_BASE_URL}/sources`, {
        method: 'POST',
        body: form,
      })

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }

      if (!response.ok) {
        const detail = data.detail as { error?: string; message?: string } | undefined
        return {
          success: false,
          error: detail?.error ?? 'ingest_failed',
          message: detail?.message ?? `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:list — Liste toutes les sources indexées via FastAPI GET /sources
   * Returns : { success: true, data: SourceResponse[] } | { success: false, error, message }
   */
  ipcMain.handle('sources:list', async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/sources`)

      let data: unknown
      try { data = await response.json() } catch { /* non-JSON body */ }

      if (!response.ok) {
        return {
          success: false,
          error: 'list_failed',
          message: `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:ingest-url — Crawle et ingère une URL via FastAPI POST /sources/url
   * Payload : { url: string, depth?: number, tags?: string[] }
   * Returns : { success: true, data: UrlIngestResponse } | { success: false, error, message }
   */
  ipcMain.handle('sources:ingest-url', async (_event, payload: IngestUrlPayload) => {
    const { url, depth = 1, tags = [], bucketId } = payload

    try {
      const response = await fetch(`${API_BASE_URL}/sources/url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, depth, tags, bucket_id: bucketId ?? null }),
      })

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }

      if (!response.ok) {
        const detail = data.detail as { error?: string; message?: string } | undefined
        return {
          success: false,
          error: detail?.error ?? 'ingest_url_failed',
          message: detail?.message ?? `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:ingest-github — Ingère un repo GitHub public via FastAPI POST /sources/github
   * Payload : { repoUrl: string, tags?: string[] }
   * Returns : { success: true, data: GitHubIngestResponse } | { success: false, error, message }
   */
  ipcMain.handle('sources:ingest-github', async (_event, payload: IngestGitHubPayload) => {
    const { repoUrl, tags = [], bucketId } = payload

    try {
      const response = await fetch(`${API_BASE_URL}/sources/github`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_url: repoUrl, tags, bucket_id: bucketId ?? null }),
      })

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }

      if (!response.ok) {
        const detail = data.detail as { error?: string; message?: string } | undefined
        return {
          success: false,
          error: detail?.error ?? 'ingest_github_failed',
          message: detail?.message ?? `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:test-query — Lance une requête de test sur une source indexée (Story 2.4)
   * Payload : { sourceId: string, question: string }
   * Returns : { success: true, data: TestQueryResponse } | { success: false, error, message }
   */
  ipcMain.handle('sources:test-query', async (_event, payload: TestQueryPayload) => {
    const { sourceId, question } = payload

    try {
      const response = await fetch(`${API_BASE_URL}/sources/${sourceId}/test-query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      })

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }

      if (!response.ok) {
        const detail = data.detail as { error?: string; message?: string } | undefined
        return {
          success: false,
          error: detail?.error ?? 'test_query_failed',
          message: detail?.message ?? `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:delete — Supprime une source et ses chunks Qdrant (Story 2.5)
   * Payload : { sourceId: string }
   * Returns : { success: true } | { success: false, error, message }
   * Note : DELETE 204 n'a pas de body — ne pas appeler .json() sur 204
   */
  ipcMain.handle('sources:delete', async (_event, payload: DeletePayload) => {
    const { sourceId } = payload

    try {
      const response = await fetch(`${API_BASE_URL}/sources/${sourceId}`, {
        method: 'DELETE',
      })

      if (response.status === 204) {
        return { success: true }
      }

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }
      const detail = data.detail as { error?: string; message?: string } | undefined
      return {
        success: false,
        error: detail?.error ?? 'delete_failed',
        message: detail?.message ?? `HTTP ${response.status}`,
      }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:reingest — Réingère une source URL ou GitHub existante (Story 2.5)
   * Payload : { sourceId: string }
   * Returns : { success: true, data: ReingestResponse } | { success: false, error, message }
   */
  ipcMain.handle('sources:reingest', async (_event, payload: ReingestPayload) => {
    const { sourceId } = payload

    try {
      const response = await fetch(`${API_BASE_URL}/sources/${sourceId}/reingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }

      if (!response.ok) {
        const detail = data.detail as { error?: string; message?: string } | undefined
        return {
          success: false,
          error: detail?.error ?? 'reingest_failed',
          message: detail?.message ?? `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Échec connexion backend',
      }
    }
  })

  /**
   * sources:ingest-youtube — Ingests a YouTube video via its transcript
   * Payload : { url: string, tags?: string[], bucketId?: string | null }
   * Returns : { success: true, data: YouTubeIngestResponse } | { success: false, error, message }
   */
  ipcMain.handle('sources:ingest-youtube', async (_event, payload: IngestYouTubePayload) => {
    const { url, tags = [], bucketId } = payload

    try {
      const response = await fetch(`${API_BASE_URL}/sources/youtube`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, tags, bucket_id: bucketId ?? null }),
      })

      let data: Record<string, unknown> = {}
      try { data = (await response.json()) as Record<string, unknown> } catch { /* non-JSON body */ }

      if (!response.ok) {
        const detail = data.detail as { error?: string; message?: string } | undefined
        return {
          success: false,
          error: detail?.error ?? 'youtube_ingest_failed',
          message: detail?.message ?? `HTTP ${response.status}`,
        }
      }

      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: 'network_error',
        message: error instanceof Error ? error.message : 'Backend connection failed',
      }
    }
  })
}
