# TechBrainMaster — Architecture App Desktop (Electron)

> **Partie :** `app`
> **Type :** `desktop`
> **Framework :** Electron 34 + React 18 + TypeScript
> **Build :** electron-vite + Vite 6

---

## Résumé exécutif

L'app desktop est le point d'entrée principal de l'utilisateur. Elle orchestre le démarrage des services Docker, expose une interface React complète (chat RAG, gestion des sources, dashboard buckets, settings LLM, wizard onboarding) et une fenêtre flottante globale accessible via raccourci clavier. Elle utilise IPC Electron comme pont entre le processus principal (Node.js) et le renderer (Chromium + React).

---

## Stack technique

| Catégorie | Technologie | Version |
|-----------|-------------|---------|
| Shell | Electron | 34+ |
| Build desktop | electron-vite | 4.x |
| UI Framework | React | 18.x |
| Langage | TypeScript | 5.x |
| Styles | Tailwind CSS | v4 |
| Routing | React Router DOM | 7.x |
| State global | Zustand | 5.x |
| Docker control | dockerode + dockerode-compose | 4.x |
| Hardware detect | systeminformation | 5.x |
| Logging | electron-log | 5.x |
| Tests renderer | Vitest + Testing Library + happy-dom | — |
| Tests main | Vitest | — |
| Distribution | electron-builder | — |

---

## Pattern architectural : Electron Multi-Process

### Process Principal (Main) — `src/main/`

Exécuté dans Node.js. Responsabilités :

- **Cycle de vie app** — création fenêtres, tray, raccourcis globaux
- **Orchestration Docker** — démarrage services via dockerode (profil mps/cuda/cpu)
- **IPC handlers** — 12 modules IPC (`ipc/`) relayant les appels renderer → backend HTTP
- **Séquence démarrage** — `startup.ts` : Docker → Backend → Healthcheck → fenêtre principale
- **Sécurité** — `keychain.ts` : stockage `TBM_TOKEN` dans keychain OS natif
- **MCP** — spawn/kill du serveur MCP stdio en tant que child process

### Process Renderer — `src/renderer/`

Exécuté dans Chromium. React 18 + Zustand.

**Fenêtre principale** (`main-window/`) :
```
App.tsx (React Router)
├── /startup     → StartupScreen (progression démarrage services)
├── /onboarding  → OnboardingWizard (Epic 6 — premier lancement)
├── /            → Dashboard (sources indexées + CRUD buckets)
├── /chat        → ChatWindow (RAG + streaming + badges + filtres + buckets)
├── /sources     → SourceManager (ingestion file/url/github)
└── /settings    → Settings (config LLM, modèles)
```

**Fenêtre flottante** (`float-window/`) :
- `FloatChat.tsx` — chat compact accessible via `⌘+Shift+Space` (toujours au premier plan)

### Pont IPC (contextBridge)

`src/preload/index.ts` expose `window.api` au renderer :
```typescript
window.api = {
  invoke: (channel, payload) => ipcRenderer.invoke(channel, payload),
  on: (channel, callback) => ipcRenderer.on(channel, callback),
  off: (channel, wrapper) => ipcRenderer.off(channel, wrapper),
}
```

**Constantes IPC** (`lib/constants.ts`) — canaux typés pour tous les appels Main ↔ Renderer.

---

## État global (Zustand stores)

| Store | Responsabilité |
|-------|----------------|
| `useChatStore` | Messages chat, isStreaming, clientProfile, reset |
| `useConfigStore` | Config LLM persistée (provider, modèles, hôtes) |
| `useFloatChatStore` | État indépendant du chat flottant |
| `useServicesStore` | Statut services (Docker, backend, Qdrant) |
| `useSourcesStore` | Cache liste sources pour dashboard |

---

## Composants UI principaux

### ChatWindow (`chat/ChatWindow.tsx`)

- Streaming SSE via `lib/sseClient.ts` → `streamQuery(question, profile, filters, callbacks, mode, bucketIds)`
- Badge confiance : `✅ Sourcé` (rag_sourced) ou `🟡 Raisonnement LLM` (llm_general)
- FilterPanel : filtrage par type de source et tag
- BucketMultiSelect : sélection multi-bucket pour cibler la requête RAG
- Profil client : personnalisation contextuelle des réponses

### SourceManager (`sources/SourceManager.tsx`)

- 3 modes d'ingestion : fichier local (drag & drop), URL (crawl), GitHub
- BucketSelector : assignation bucket à l'ingestion
- Affichage résultat : chunks créés, score qualité, tags suggérés

### Dashboard (`dashboard/`)

- SourcesTable : liste sources avec badge `🪣 bucket_name`
- BucketManager : CRUD buckets (create, rename, delete)

### OnboardingWizard (`onboarding/`)

- Wizard multi-étapes : prérequis → hardware → Docker → test RAG → MCP (optionnel)
- Première utilisation uniquement (marqué comme complété dans config persistée)

---

## SSE Client (`lib/sseClient.ts`)

Interface centrale pour le streaming chat :

```typescript
streamQuery(
  question: string,
  clientProfile: string,
  filters: Record<string, unknown>,
  callbacks: { onToken, onSources, onConfidence, onDone, onError },
  mode: 'live' | 'prep' = 'prep',
  bucketIds: string[] = []
): Promise<void>
```

Résilience : si le stream se ferme sans event `done`, `onDone()` est appelé automatiquement pour débloquer l'UI.

---

## Tests

**Renderer** (`vitest.renderer.config.ts` — happy-dom) :
- `ChatWindow.test.tsx` — 13 tests (streaming, badges, filtres, buckets)
- `BucketSelector.test.tsx`, `BucketManager.test.tsx`, `SourceManager.test.tsx`
- `FilterPanel.test.tsx`, `FloatChat.test.tsx`, `ServicesStatus.test.tsx`
- Mock `window.api.invoke` via `__tests__/setup.ts`

**Main process** (`vitest.config.ts`) :
- Tests handlers IPC dans `src/main/__tests__/`

---

## Distribution

```yaml
# electron-builder.yml
appId: com.techbrainmaster.app
productName: TechBrainMaster
targets:
  - macOS arm64 (dmg + zip)
  - Windows x64 (nsis)
```

Commandes :
```bash
npm run build:mac    # → out/make/*.dmg
npm run build:win    # → out/make/*.exe
```
