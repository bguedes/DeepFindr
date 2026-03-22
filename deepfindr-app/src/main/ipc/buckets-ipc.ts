/**
 * Buckets IPC handlers — CRUD buckets thématiques (Story 7.1)
 * Proxy HTTP vers FastAPI /buckets (GET, POST, PATCH, DELETE)
 * Pattern identique à sources-ipc.ts — retourne toujours { success, data? }
 */
import { ipcMain } from 'electron'
import { API_BASE_URL, IPC_CHANNELS } from '../../../lib/constants'

interface BucketCreatePayload {
  name: string
}

interface BucketRenamePayload {
  bucketId: string
  name: string
}

interface BucketDeletePayload {
  bucketId: string
}

export function registerBucketsIpcHandlers(): void {
  /**
   * buckets:list — GET /buckets → liste triée par nom ASC
   */
  ipcMain.handle(IPC_CHANNELS.BUCKETS_LIST, async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/buckets`)
      const data = await res.json() as unknown
      if (!res.ok) {
        const detail = (data as { detail?: string }).detail
        return { success: false, error: 'api_error', message: detail ?? `Erreur ${res.status}` }
      }
      return { success: true, data }
    } catch (err) {
      return { success: false, error: 'fetch_error', message: err instanceof Error ? err.message : 'Erreur réseau' }
    }
  })

  /**
   * buckets:create — POST /buckets { name }
   * Returns 201 avec BucketData, ou 409 si nom dupliqué
   */
  ipcMain.handle(IPC_CHANNELS.BUCKETS_CREATE, async (_event, payload: BucketCreatePayload) => {
    try {
      const res = await fetch(`${API_BASE_URL}/buckets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: payload.name }),
      })
      const data = await res.json() as unknown
      if (!res.ok) {
        const detail = (data as { detail?: { message?: string } }).detail
        return {
          success: false,
          error: res.status === 409 ? 'duplicate_name' : 'api_error',
          message: detail?.message ?? `Erreur ${res.status}`,
        }
      }
      return { success: true, data }
    } catch (err) {
      return { success: false, error: 'fetch_error', message: err instanceof Error ? err.message : 'Erreur réseau' }
    }
  })

  /**
   * buckets:rename — PATCH /buckets/{bucketId} { name }
   * Returns 200 avec BucketData, ou 409 si nom dupliqué
   */
  ipcMain.handle(IPC_CHANNELS.BUCKETS_RENAME, async (_event, payload: BucketRenamePayload) => {
    try {
      const res = await fetch(`${API_BASE_URL}/buckets/${encodeURIComponent(payload.bucketId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: payload.name }),
      })
      const data = await res.json() as unknown
      if (!res.ok) {
        const detail = (data as { detail?: { message?: string } }).detail
        return {
          success: false,
          error: res.status === 409 ? 'duplicate_name' : 'api_error',
          message: detail?.message ?? `Erreur ${res.status}`,
        }
      }
      return { success: true, data }
    } catch (err) {
      return { success: false, error: 'fetch_error', message: err instanceof Error ? err.message : 'Erreur réseau' }
    }
  })

  /**
   * buckets:delete — DELETE /buckets/{bucketId}
   * Returns 204 No Content
   */
  ipcMain.handle(IPC_CHANNELS.BUCKETS_DELETE, async (_event, payload: BucketDeletePayload) => {
    try {
      const res = await fetch(`${API_BASE_URL}/buckets/${encodeURIComponent(payload.bucketId)}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        return { success: false, error: 'api_error', message: `Erreur ${res.status}` }
      }
      return { success: true }
    } catch (err) {
      return { success: false, error: 'fetch_error', message: err instanceof Error ? err.message : 'Erreur réseau' }
    }
  })
}
