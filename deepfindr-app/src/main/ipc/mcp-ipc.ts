/**
 * MCP IPC handlers — lifecycle du serveur MCP stdio (Story 5.1)
 * mcp:spawn — lance mcp-server/dist/server.js via node avec DEEPFINDR_TOKEN et DEEPFINDR_API_URL
 * mcp:stop  — arrête le processus MCP en cours
 *
 * Note architecture : en dev, mcp-server/ est à la racine du projet (../../mcp-server/).
 * En production packagée (Story 5.2), utiliser getMcpServerPath() de mcp-config.ts.
 * Avantage vs Python : pas besoin de detectPythonPath — node est toujours disponible.
 */
import { ipcMain } from 'electron'
import { spawn, ChildProcess } from 'child_process'
import { join } from 'path'
import { app } from 'electron'

let mcpProcess: ChildProcess | null = null
// Prevents new spawns while SIGTERM is in flight (exit event not yet fired)
let isStopping = false

export function registerMcpIpcHandlers(): void {
  ipcMain.handle('mcp:spawn', async (_event, token: string, apiUrl: string) => {
    if ((mcpProcess !== null && !mcpProcess.killed) || isStopping) {
      return { success: true, pid: mcpProcess?.pid, message: 'already_running' }
    }
    if (!token) {
      return { success: false, error: 'missing_token', message: 'DEEPFINDR_TOKEN requis' }
    }
    // En dev : app.getAppPath() = .../deepfindr-app → ../mcp-server/dist/server.js
    const serverPath = join(app.getAppPath(), '..', 'mcp-server', 'dist', 'server.js')
    // TODO Story 5.2: pass token as Authorization header in HTTP calls (token validated in FastAPI middleware)
    mcpProcess = spawn('node', [serverPath], {
      env: {
        ...process.env,
        DEEPFINDR_TOKEN: token,
        DEEPFINDR_API_URL: apiUrl || 'http://localhost:8000',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    mcpProcess.stderr?.on('data', (data: Buffer) => {
      console.error('[mcp-server]', data.toString().trim())
    })
    mcpProcess.stdout?.on('data', (data: Buffer) => {
      void data // stdout MCP stdio géré par le client MCP
    })
    mcpProcess.on('exit', (code: number | null) => {
      console.log(`[mcp-server] exited with code ${code}`)
      mcpProcess = null
      isStopping = false
    })
    mcpProcess.on('error', (err: Error) => {
      console.error('[mcp-server] spawn error:', err.message)
      mcpProcess = null
      isStopping = false
    })
    return { success: true, pid: mcpProcess.pid }
  })

  ipcMain.handle('mcp:stop', async () => {
    if (mcpProcess === null || mcpProcess.killed) {
      return { success: true, message: 'not_running' }
    }
    const proc = mcpProcess
    // Set isStopping before kill so mcp:spawn is blocked until exit event fires
    isStopping = true
    proc.kill('SIGTERM')
    // Escalade SIGKILL après 5s si SIGTERM est ignoré (process bloqué/hung)
    const sigkillTimeout = setTimeout(() => {
      if (!proc.killed) {
        console.warn('[mcp-server] SIGTERM timeout — escalation SIGKILL')
        proc.kill('SIGKILL')
      }
    }, 5_000)
    proc.once('exit', () => clearTimeout(sigkillTimeout))
    return { success: true }
  })
}
