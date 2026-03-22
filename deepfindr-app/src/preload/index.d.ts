/** Type declarations for the contextBridge API exposed to the Renderer */
declare global {
  interface Window {
    api: {
      invoke(channel: string, data?: unknown): Promise<unknown>
      on(channel: string, callback: (...args: unknown[]) => void): (...args: unknown[]) => void
      off(channel: string, wrapper: (...args: unknown[]) => void): void
      removeAllListeners(channel: string): void
    }
  }
}
