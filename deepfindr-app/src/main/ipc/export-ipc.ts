/**
 * Export / Import IPC handlers
 * export:export — calls GET /export, shows save dialog, writes .dfexport file
 * export:import — shows open dialog, reads .dfexport, POSTs to backend
 * chat:export-markdown — saves response as .md file
 * chat:export-pdf — renders response to PDF via hidden BrowserWindow
 * chat:auth-google — OAuth2 flow for Google Drive
 * chat:export-drive — uploads .md to Google Drive
 */
import * as http from 'http'
import { readFileSync, writeFileSync, unlinkSync } from 'fs'
import { join } from 'path'
import { ipcMain, dialog, app, shell, BrowserWindow } from 'electron'
import { API_BASE_URL } from '../../../lib/constants'
import { getStoredConfig } from './config-ipc'

// Re-export writeConfig via config-ipc's readConfig/writeConfig
// We use a local copy to avoid circular imports
function _readConfig(): Record<string, string | number | undefined> {
  const { readFileSync: rfs, existsSync } = require('fs') as typeof import('fs')
  const { join: pjoin } = require('path') as typeof import('path')
  const configPath = pjoin(app.getPath('userData'), 'deepfindr-config.json')
  if (!existsSync(configPath)) return {}
  try { return JSON.parse(rfs(configPath, 'utf-8')) as Record<string, string | number | undefined> } catch { return {} }
}

function _writeConfig(patch: Record<string, string | number | undefined>): void {
  const { writeFileSync: wfs } = require('fs') as typeof import('fs')
  const { join: pjoin } = require('path') as typeof import('path')
  const configPath = pjoin(app.getPath('userData'), 'deepfindr-config.json')
  wfs(configPath, JSON.stringify({ ..._readConfig(), ...patch }, null, 2), 'utf-8')
}

/** Starts a local HTTP server on a random port to capture OAuth callback code */
interface CallbackServer {
  port: number
  waitForCode: () => Promise<string>
  close: () => void
}

function createCallbackServer(): Promise<CallbackServer> {
  return new Promise((resolve, reject) => {
    let codeResolve!: (code: string) => void
    let codeReject!: (err: Error) => void
    const codePromise = new Promise<string>((res, rej) => { codeResolve = res; codeReject = rej })

    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const code = url.searchParams.get('code')
      const error = url.searchParams.get('error')
      res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' })
      res.end(`<!DOCTYPE html><html><body style="font-family:system-ui;text-align:center;padding:60px;background:#0f172a;color:#e2e8f0">
        <h2 style="color:#818cf8">${code ? '✓ Google Drive connected!' : '✗ Authorization failed'}</h2>
        <p>${code ? 'You can close this tab and return to DeepFindr.' : `Error: ${error ?? 'Unknown'}`}</p>
      </body></html>`)
      server.close()
      if (code) codeResolve(code)
      else codeReject(new Error(`OAuth error: ${error ?? 'Unknown'}`))
    })

    server.on('error', reject)
    const timeout = setTimeout(() => {
      server.close()
      codeReject(new Error('OAuth timeout — no response within 5 minutes'))
    }, 300_000)

    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port
      resolve({
        port,
        waitForCode: () => { clearTimeout(timeout); return codePromise },
        close: () => { try { server.close() } catch { /* ignore */ } },
      })
    })
  })
}

/** Simple markdown → HTML converter for PDF rendering */
function markdownToHtml(md: string): string {
  // Escape HTML first
  const esc = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return esc
    .replace(/```[\w]*\n([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    .replace(/^---$/gm, '<hr>')
    .replace(/(<li>.*<\/li>\n?)+/g, (match) => `<ul>${match}</ul>`)
    .replace(/\n\n+/g, '</p><p>')
    .replace(/\n/g, '<br>')
}

export function registerExportIpcHandlers(): void {
  /**
   * chat:export-markdown — Save assistant response as a .md file via save dialog
   */
  ipcMain.handle('chat:export-markdown', async (_event, { content, sources }: { content: string; sources: { title: string; url: string }[] }) => {
    try {
      const sourcesMd = sources.length > 0
        ? `\n\n---\n\n## Sources\n\n${sources.map((s) => `- [${s.title || s.url}](${s.url})`).join('\n')}`
        : ''
      const mdContent = `${content}${sourcesMd}\n`
      const { canceled, filePath } = await dialog.showSaveDialog({
        title: 'Export as Markdown',
        defaultPath: 'deepfindr-response.md',
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      })
      if (canceled || !filePath) return { success: false, canceled: true }
      writeFileSync(filePath, mdContent, 'utf-8')
      return { success: true, filePath }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Export failed' }
    }
  })

  /**
   * chat:export-pdf — Render response as HTML in a hidden window and print to PDF
   */
  ipcMain.handle('chat:export-pdf', async (_event, { content, sources }: { content: string; sources: { title: string; url: string }[] }) => {
    try {
      const sourcesList = sources.length > 0
        ? `<hr><h2>Sources</h2><ul>${sources.map((s) => `<li><a href="${s.url}">${s.title || s.url}</a></li>`).join('')}</ul>`
        : ''
      const bodyHtml = markdownToHtml(content)
      const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 820px; margin: 40px auto; padding: 0 24px; color: #1a1a2e; line-height: 1.7; font-size: 14px; }
  h1 { font-size: 1.6em; border-bottom: 2px solid #6366f1; padding-bottom: 8px; color: #1a1a2e; }
  h2 { font-size: 1.3em; color: #312e81; margin-top: 1.5em; }
  h3 { font-size: 1.1em; color: #4338ca; }
  code { background: #f1f5f9; padding: 2px 5px; border-radius: 3px; font-size: 0.88em; font-family: "SF Mono", Menlo, monospace; color: #4338ca; }
  pre { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 14px; overflow-x: auto; }
  pre code { background: none; padding: 0; color: #1e293b; }
  ul, ol { padding-left: 1.5em; }
  li { margin: 4px 0; }
  strong { color: #1e293b; }
  hr { border: none; border-top: 1px solid #e2e8f0; margin: 24px 0; }
  a { color: #4338ca; }
  p { margin: 0.75em 0; }
  @media print { body { margin: 0; } }
</style></head><body>
<p>${bodyHtml}</p>
${sourcesList}
<p style="color:#94a3b8;font-size:11px;margin-top:32px">Generated by DeepFindr — ${new Date().toLocaleDateString()}</p>
</body></html>`

      const tmpPath = join(app.getPath('temp'), `deepfindr-${Date.now()}.html`)
      writeFileSync(tmpPath, htmlContent, 'utf-8')

      const pdfWin = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } })
      await pdfWin.loadFile(tmpPath)
      const pdfBuffer = await pdfWin.webContents.printToPDF({ marginsType: 1, printBackground: true })
      pdfWin.close()
      unlinkSync(tmpPath)

      const { canceled, filePath } = await dialog.showSaveDialog({
        title: 'Export as PDF',
        defaultPath: 'deepfindr-response.pdf',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      })
      if (canceled || !filePath) return { success: false, canceled: true }
      writeFileSync(filePath, pdfBuffer)
      return { success: true, filePath }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'PDF export failed' }
    }
  })

  /**
   * chat:auth-google — OAuth2 Desktop App flow to authorize Google Drive access
   * Requires googleClientId + googleClientSecret in config
   */
  ipcMain.handle('chat:auth-google', async () => {
    const config = _readConfig()
    if (!config.googleClientId || !config.googleClientSecret) {
      return { success: false, error: 'Configure Google Client ID and Secret in Settings first.' }
    }
    try {
      const cb = await createCallbackServer()
      const redirectUri = `http://127.0.0.1:${cb.port}`
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      authUrl.searchParams.set('client_id', String(config.googleClientId))
      authUrl.searchParams.set('redirect_uri', redirectUri)
      authUrl.searchParams.set('response_type', 'code')
      authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file')
      authUrl.searchParams.set('access_type', 'offline')
      authUrl.searchParams.set('prompt', 'consent')
      await shell.openExternal(authUrl.toString())

      const code = await cb.waitForCode()
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: String(config.googleClientId),
          client_secret: String(config.googleClientSecret),
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      })
      if (!tokenRes.ok) {
        const body = await tokenRes.text()
        return { success: false, error: `Token exchange failed: ${body.slice(0, 200)}` }
      }
      const tokens = await tokenRes.json() as { access_token: string; refresh_token?: string; expires_in: number }
      _writeConfig({
        googleAccessToken: tokens.access_token,
        googleRefreshToken: tokens.refresh_token ?? String(config.googleRefreshToken ?? ''),
        googleTokenExpiry: String(Date.now() + tokens.expires_in * 1000),
      })
      return { success: true }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'OAuth failed' }
    }
  })

  /**
   * chat:export-drive — Upload response as .md to Google Drive (drive.file scope)
   * Auto-refreshes access token if expired
   */
  ipcMain.handle('chat:export-drive', async (_event, { content, sources, filename }: { content: string; sources: { title: string; url: string }[]; filename: string }) => {
    let config = _readConfig()
    if (!config.googleAccessToken) {
      return { success: false, error: 'Not connected to Google Drive — authorize in Settings.' }
    }

    // Refresh token if expired
    const expiry = Number(config.googleTokenExpiry ?? 0)
    if (expiry && Date.now() > expiry - 60_000) {
      if (!config.googleRefreshToken) return { success: false, error: 'Token expired — please reconnect Google Drive in Settings.' }
      const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          refresh_token: String(config.googleRefreshToken),
          client_id: String(config.googleClientId),
          client_secret: String(config.googleClientSecret),
          grant_type: 'refresh_token',
        }).toString(),
      })
      if (!refreshRes.ok) return { success: false, error: 'Token refresh failed — reconnect Google Drive in Settings.' }
      const newTokens = await refreshRes.json() as { access_token: string; expires_in: number }
      _writeConfig({ googleAccessToken: newTokens.access_token, googleTokenExpiry: String(Date.now() + newTokens.expires_in * 1000) })
      config = _readConfig()
    }

    const sourcesMd = sources.length > 0
      ? `\n\n---\n\n## Sources\n\n${sources.map((s) => `- [${s.title || s.url}](${s.url})`).join('\n')}`
      : ''
    const mdContent = `${content}${sourcesMd}\n`
    const boundary = 'deepfindr_boundary_314159'
    const metadata = JSON.stringify({ name: filename, mimeType: 'text/plain' })
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: text/markdown\r\n\r\n${mdContent}\r\n--${boundary}--`

    const uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${String(config.googleAccessToken)}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    })
    if (!uploadRes.ok) {
      const errBody = await uploadRes.text()
      return { success: false, error: `Drive upload failed: ${errBody.slice(0, 200)}` }
    }
    const file = await uploadRes.json() as { id: string; name: string }
    return { success: true, fileId: file.id, fileName: file.name }
  })

  /**
   * export:export — Export the full knowledge base to a .dfexport file
   * Returns: { success: true, filePath, sizeKb } | { success: false, canceled?, error? }
   */
  ipcMain.handle('export:export', async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/export`)
      if (!res.ok) {
        return { success: false, error: `Backend returned HTTP ${res.status}` }
      }

      // Extract suggested filename from Content-Disposition
      const cd = res.headers.get('Content-Disposition') ?? ''
      const match = /filename="(.+)"/.exec(cd)
      const defaultName = match?.[1] ?? 'deepfindr_export.dfexport'

      const buffer = Buffer.from(await res.arrayBuffer())

      const { canceled, filePath } = await dialog.showSaveDialog({
        title: 'Export knowledge base',
        defaultPath: defaultName,
        filters: [{ name: 'DeepFindr Export', extensions: ['dfexport'] }],
      })
      if (canceled || !filePath) return { success: false, canceled: true }

      writeFileSync(filePath, buffer)
      return { success: true, filePath, sizeKb: Math.round(buffer.byteLength / 1024) }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
    }
  })

  /**
   * export:import — Import a .dfexport file into this instance
   * Returns: { success: true, data: ImportResult } | { success: false, canceled?, error? }
   */
  ipcMain.handle('export:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Import knowledge base',
      filters: [{ name: 'DeepFindr Export', extensions: ['dfexport'] }],
      properties: ['openFile'],
    })
    if (canceled || filePaths.length === 0) return { success: false, canceled: true }

    try {
      const buffer = readFileSync(filePaths[0])
      const res = await fetch(`${API_BASE_URL}/export/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/gzip' },
        body: buffer,
      })

      let data: Record<string, unknown> = {}
      try { data = (await res.json()) as Record<string, unknown> } catch { /* non-JSON */ }

      if (!res.ok) {
        return { success: false, error: (data.detail as string) ?? `HTTP ${res.status}` }
      }
      return { success: true, data }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
    }
  })
}
