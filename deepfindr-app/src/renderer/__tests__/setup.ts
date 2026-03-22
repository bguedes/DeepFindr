/**
 * Setup fichier pour les tests renderer (happy-dom)
 * Mock de window.api (exposé via contextBridge dans l'app réelle)
 */
import { vi, beforeEach } from 'vitest'

// Mock window.api (contextBridge — indisponible dans l'environnement de test)
const mockInvoke = vi.fn().mockResolvedValue({ success: true })
const listeners: Record<string, Array<(...args: unknown[]) => void>> = {}

const mockOn = vi.fn((channel: string, callback: (...args: unknown[]) => void): ((...args: unknown[]) => void) => {
  if (!listeners[channel]) {
    listeners[channel] = []
  }
  listeners[channel].push(callback)
  // Retourne le callback comme wrapper (cohérent avec le vrai preload)
  return callback
})

const mockOff = vi.fn((channel: string, wrapper: (...args: unknown[]) => void) => {
  if (listeners[channel]) {
    listeners[channel] = listeners[channel].filter((cb) => cb !== wrapper)
  }
})

const mockRemoveAllListeners = vi.fn((channel: string) => {
  delete listeners[channel]
})

Object.defineProperty(window, 'api', {
  value: {
    invoke: mockInvoke,
    on: mockOn,
    off: mockOff,
    removeAllListeners: mockRemoveAllListeners
  },
  writable: true
})

// Utilitaire pour déclencher des events depuis les tests
export function emitWindowApiEvent(channel: string, ...args: unknown[]): void {
  const cbs = listeners[channel] ?? []
  // Copie pour éviter des mutations pendant l'itération
  ;[...cbs].forEach((cb) => cb(...args))
}

// Réinitialise les listeners entre les tests
export function clearListeners(): void {
  for (const key of Object.keys(listeners)) {
    delete listeners[key]
  }
}

// Auto-cleanup des listeners entre chaque test
beforeEach(() => {
  clearListeners()
})

export { mockInvoke, mockOn, mockOff, listeners }
