# TechBrainMaster — Architecture MCP Server

> **Partie :** `mcp`
> **Type :** `cli` (serveur stdio)
> **Langage :** TypeScript (Node.js 22+)
> **Transport :** stdio JSON-RPC 2.0 (MCP protocol)

---

## Résumé exécutif

Le serveur MCP (Model Context Protocol) permet aux IDE compatibles (Cursor, Claude Desktop) d'interroger la base de connaissances TechBrainMaster directement depuis l'éditeur. Il expose 4 outils RAG via le protocole MCP stdio, en se connectant exclusivement au backend FastAPI via HTTP (jamais directement à Qdrant ou SQLite). L'authentification est assurée par un Bearer token (`TBM_TOKEN`) stocké dans le keychain OS.

---

## Stack technique

| Catégorie | Technologie | Version |
|-----------|-------------|---------|
| Runtime | Node.js | 22.6+ |
| Langage | TypeScript | — |
| MCP SDK | @modelcontextprotocol/sdk | 1.9+ |
| Validation | Zod | 3.24+ |
| Tests | Vitest | — |

---

## Pattern architectural : CLI/Serveur stdio

```
IDE (Cursor / Claude Desktop)
        │ JSON-RPC 2.0 via stdin/stdout
        ▼
mcp-server/src/server.ts       ← McpServer + StdioServerTransport
        │
        ├── auth.ts             ← Validation TBM_TOKEN
        │
        └── tools/
            ├── ask.ts          ← POST /chat/ask (SSE → agrégé)
            ├── search.ts       ← POST /search
            ├── filter.ts       ← POST /search (avec filtres)
            └── sources.ts      ← GET /sources
                    │
                    ▼
             FastAPI Backend :8000
             (HTTP avec Bearer TBM_TOKEN)
```

---

## Outils MCP exposés

### `ask` — Interrogation RAG
```typescript
ask(question: string, clientProfile?: string, mode?: 'live' | 'prep') → string
```
Interroge la base de connaissances et retourne la réponse générée.

### `search` — Recherche sémantique
```typescript
search(query: string, filters?: object, bucketIds?: string[]) → Chunk[]
```
Recherche directe dans les vecteurs sans génération LLM.

### `filter` — Filtrage par critères
```typescript
filter(criteria: { type?: string, tag?: string, bucketIds?: string[] }) → Chunk[]
```
Filtre les sources par type, tag ou bucket.

### `sources` — Liste des sources
```typescript
sources() → SourceResponse[]
```
Retourne toutes les sources indexées avec métadonnées.

---

## Authentification (AC4-AC5 Story 5.2)

```typescript
const tbmToken = process.env.TBM_TOKEN ?? ''
if (!tbmToken) {
  console.error('[mcp-server] ERROR: TBM_TOKEN non défini — connexion rejetée')
  process.exit(1)
}
```

- `TBM_TOKEN` : Bearer token généré lors de la configuration MCP (wizard onboarding ou MCP settings)
- Token stocké dans **keychain OS** par l'app Electron (macOS Keychain / Windows Credential Manager)
- Exposé en variable d'environnement au process MCP lors du spawn depuis Electron

---

## Cycle de vie du serveur

### Mode IDE (Cursor/Claude Desktop)
1. IDE lit `~/.cursor/mcp.json` (généré par l'app Electron `mcp-config.ts`)
2. IDE spawn le process `node dist/server.js` avec `TBM_TOKEN` et `TBM_API_URL` en env
3. Communication stdio JSON-RPC 2.0 active
4. MCP Server envoie tous les logs sur `stderr` (stdout = réservé JSON-RPC)

### Mode Electron (spawn depuis l'app)
1. `mcp-ipc.ts` → IPC `mcp:spawn` → `child_process.spawn('node', ['dist/server.js'], { env: { TBM_TOKEN, TBM_API_URL } })`
2. App peut kill le process via `mcp:kill` IPC

---

## Configuration MCP (`~/.cursor/mcp.json` généré)

```json
{
  "mcpServers": {
    "techbrainmaster": {
      "command": "node",
      "args": ["/path/to/mcp-server/dist/server.js"],
      "env": {
        "TBM_TOKEN": "generated-token",
        "TBM_API_URL": "http://localhost:8000"
      }
    }
  }
}
```

---

## Tests (`tests/`)

Tests Vitest des outils MCP (mock HTTP backend).

---

## Build & démarrage

```bash
# Build
cd mcp-server && npm run build  # → dist/server.js

# Démarrage direct
TBM_TOKEN=xxx TBM_API_URL=http://localhost:8000 node dist/server.js

# Développement (sans build)
npm run dev  # node --experimental-strip-types src/server.ts
```

**Note :** Le serveur MCP ne doit jamais être lancé sans `TBM_TOKEN` — il s'arrête immédiatement (exit code 1) si la variable est absente.
