/**
 * API client — seul point de contact avec FastAPI backend
 * Responsabilité : fetch + conversion snake_case → camelCase (JAMAIS dans les composants)
 * Implémentation complète : utilisé à partir de Story 2.1
 */
import { API_BASE_URL } from './constants'

/** Convertit snake_case → camelCase récursivement (clés JSON Pydantic → TypeScript) */
function toCamelCase(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(toCamelCase)
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([key, value]) => [
        key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),
        toCamelCase(value)
      ])
    )
  }
  return obj
}

/** Format erreur API uniforme */
export interface ApiError {
  error: string
  message: string
  details?: Record<string, unknown>
}

const DEFAULT_TIMEOUT_MS = 10_000

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    signal: controller.signal,
    ...options
  }).finally(() => clearTimeout(timeoutId))

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({
      error: 'http_error',
      message: `HTTP ${response.status}: ${response.statusText}`
    }))
    throw errorBody as ApiError
  }

  const data = await response.json()
  return toCamelCase(data) as T
}

export const apiClient = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' })
}
