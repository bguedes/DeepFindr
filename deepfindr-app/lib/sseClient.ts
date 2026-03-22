/**
 * SSE client — streaming réponses LLM (FR-14)
 * Protocole défini dans architecture : token/sources/confidence/done/error/ping
 * Implémentation : Story 3.2
 * Architecture : renderer → fetch direct → FastAPI (pas via IPC Electron)
 */
import { API_BASE_URL, SSE_EVENT_TYPES } from './constants'

export interface SseTokenEvent {
  type: typeof SSE_EVENT_TYPES.TOKEN
  content: string
}

// M1 : type API brut distinct du type frontend — l'API envoie ingested_at (snake_case)
interface ApiSource {
  title: string
  url: string
  ingested_at: string
}

export interface SseSourcesEvent {
  type: typeof SSE_EVENT_TYPES.SOURCES
  sources: Array<{ title: string; url: string; ingestedAt: string }>
}

export interface SseConfidenceEvent {
  type: typeof SSE_EVENT_TYPES.CONFIDENCE
  level: 'rag_sourced' | 'llm_general'
  score: number
}

export interface SseDoneEvent {
  type: typeof SSE_EVENT_TYPES.DONE
}

export interface SseErrorEvent {
  type: typeof SSE_EVENT_TYPES.ERROR
  message: string
}

export type SseEvent =
  | SseTokenEvent
  | SseSourcesEvent
  | SseConfidenceEvent
  | SseDoneEvent
  | SseErrorEvent

export interface SseCallbacks {
  onToken: (content: string) => void
  onSources: (sources: SseSourcesEvent['sources']) => void
  onConfidence: (level: 'rag_sourced' | 'llm_general', score: number) => void
  onDone: () => void
  onError: (message: string) => void
}

const SSE_TIMEOUT_MS = 300_000 // 5 min — local LLMs (11 GB+) can take 90s+

/**
 * Ouvre une connexion SSE vers POST /chat/ask et dispatch les événements.
 * Keepalive ping toutes les 5s ignoré silencieusement.
 * Timeout client : 60s.
 * Architecture : renderer → fetch direct → FastAPI (pas via IPC Electron).
 */
export async function streamQuery(
  question: string,
  clientProfile: string,
  filters: Record<string, unknown>,
  callbacks: SseCallbacks,
  mode: 'live' | 'prep' = 'prep',
  bucketIds: string[] = [],
  externalSignal?: AbortSignal,
  model: string = '',
): Promise<void> {
  const timeoutController = new AbortController()
  const timeoutId = setTimeout(() => timeoutController.abort(), SSE_TIMEOUT_MS)

  // Combine timeout signal with optional external (user-triggered) abort signal
  const signal = externalSignal
    ? AbortSignal.any([timeoutController.signal, externalSignal])
    : timeoutController.signal

  try {
    const response = await fetch(`${API_BASE_URL}/chat/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        client_profile: clientProfile,
        filters,
        mode,
        bucket_ids: bucketIds,
        model: model || undefined,
      }),
      signal,
    })

    if (!response.ok) {
      callbacks.onError(`HTTP ${response.status}: ${response.statusText}`)
      return
    }

    if (!response.body) {
      callbacks.onError('Réponse sans body stream')
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    // M2 : reader.cancel() dans finally pour fermer proprement la connexion
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? '' // garder la ligne incomplète pour le prochain chunk

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const payload = line.slice(6).trim()

          // Keepalive — ignorer silencieusement
          if (payload === 'ping') continue

          let event: SseEvent
          try {
            event = JSON.parse(payload) as SseEvent
          } catch {
            continue // ligne malformée — ignorer
          }

          switch (event.type) {
            case SSE_EVENT_TYPES.TOKEN:
              callbacks.onToken((event as SseTokenEvent).content)
              break
            case SSE_EVENT_TYPES.SOURCES: {
              // M1 : mapper ApiSource (ingested_at) → type frontend (ingestedAt)
              const raw = (event as unknown as { type: string; sources: ApiSource[] }).sources
              const mapped = raw.map((s) => ({
                title: s.title,
                url: s.url,
                ingestedAt: s.ingested_at ?? '',
              }))
              callbacks.onSources(mapped)
              break
            }
            case SSE_EVENT_TYPES.CONFIDENCE: {
              const conf = event as SseConfidenceEvent
              callbacks.onConfidence(conf.level, conf.score)
              break
            }
            case SSE_EVENT_TYPES.DONE:
              callbacks.onDone()
              return // reader.cancel() appelé dans finally
            case SSE_EVENT_TYPES.ERROR:
              callbacks.onError((event as SseErrorEvent).message)
              return // reader.cancel() appelé dans finally
          }
        }
      }

      // H1 : stream terminé par reader.done sans event done explicite
      // (connexion fermée, crash serveur) → notifier quand même pour débloquer l'UI
      callbacks.onDone()
    } finally {
      // M2 : libérer le reader dans tous les cas (done normal, return anticipé, exception)
      try {
        await reader.cancel()
      } catch {
        // ignore — reader déjà fermé
      }
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      if (externalSignal?.aborted) {
        // User-triggered cancel — not an error
        callbacks.onDone()
      } else {
        callbacks.onError('Request timed out (5 min) — please try again')
      }
    } else {
      callbacks.onError(err instanceof Error ? err.message : 'Erreur réseau inconnue')
    }
  } finally {
    clearTimeout(timeoutId)
  }
}
