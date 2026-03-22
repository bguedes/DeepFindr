/**
 * Chat IPC handlers — requêtes RAG et streaming
 * Implémentation complète : Story 3.1 (pipeline RAG) + Story 3.2 (streaming UI)
 */
import { ipcMain } from 'electron'

export function registerChatIpcHandlers(): void {
  ipcMain.handle('chat:ask', async () => {
    // Le streaming SSE est appelé directement depuis le renderer via fetch (Story 3.2).
    // Ce handler IPC n'est pas utilisé pour le streaming — conservé pour compatibilité future.
    return {
      success: false,
      error: 'use_sse_directly',
      message: 'Le streaming SSE est appelé directement depuis le renderer via fetch — ce handler IPC n\'est pas utilisé pour le streaming',
    }
  })
}
