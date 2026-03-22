/**
 * Global constants — SEUL endroit où ces valeurs sont définies
 * JAMAIS hardcodées dans les composants ou services
 */

/** Profil matériel Docker — source canonique partagée main + renderer */
export type DockerProfile = 'mps' | 'cuda' | 'cpu'

/** FastAPI backend base URL — jamais hardcodé ailleurs */
export const API_BASE_URL = 'http://127.0.0.1:8000'

/** Qdrant vector store */
export const QDRANT_CONFIG = {
  HOST: '127.0.0.1',
  PORT: 6333,
  COLLECTION_NAME: 'deepfindr',
  DENSE_DIMENSION: 768   // nomic-embed-text — dimension IMMUABLE après création collection
} as const

/** Ollama LLM service */
export const OLLAMA_CONFIG = {
  HOST: 'http://localhost:11434',
  EMBED_MODEL: 'nomic-embed-text',
  DEFAULT_LIVE_MODEL: '',    // 7B — défini dans Settings (FR-20)
  DEFAULT_PREP_MODEL: ''     // 14B — défini dans Settings (FR-20)
} as const

/** LM Studio optional service */
export const LM_STUDIO_CONFIG = {
  HOST: 'http://localhost:1234'
} as const

/** IPC channel names — namespace:action pattern obligatoire */
export const IPC_CHANNELS = {
  // Docker lifecycle (Stories 1.2, 1.4)
  DOCKER_START:           'docker:start',
  DOCKER_STOP:            'docker:stop',
  DOCKER_STATUS:          'docker:status',
  DOCKER_DETECT_HARDWARE: 'docker:detect-hardware',
  DOCKER_RESTART:         'docker:restart',          // Story 1.4

  // MCP server (Stories 5.1, 5.2)
  MCP_SPAWN:          'mcp:spawn',
  MCP_STOP:           'mcp:stop',

  // Native dialogs — seul accès FS légal depuis Renderer (Story 2.1)
  DIALOG_OPEN_FILE:   'dialog:open-file',

  // Shortcut management (Story 1.5)
  SHORTCUT_REGISTER:  'shortcut:register',

  // Services health (Story 1.3)
  SERVICES_HEALTH:         'services:health-check',
  SERVICES_STARTUP_STATUS: 'services:startup-status',  // Main → Renderer push

  // Configuration (Story 1.5)
  CONFIG_GET:         'config:get',
  CONFIG_SET:         'config:set',

  // Sources management (Stories 2.1–2.5)
  SOURCES_INGEST:        'sources:ingest',
  SOURCES_INGEST_URL:    'sources:ingest-url',
  SOURCES_INGEST_GITHUB: 'sources:ingest-github',
  SOURCES_LIST:          'sources:list',
  SOURCES_DELETE:        'sources:delete',
  SOURCES_REINGEST:      'sources:reingest',
  SOURCES_TEST_QUERY:    'sources:test-query',
  SOURCES_INGEST_YOUTUBE: 'sources:ingest-youtube',

  // Chat RAG (Stories 3.1, 3.2)
  CHAT_ASK:           'chat:ask',

  // LLM Models list (Story 3.4)
  MODELS_LIST:        'models:list',

  // Wizard premier lancement (Story 6.1)
  WIZARD_CHECK_PREREQUISITES: 'wizard:check-prerequisites',

  // Buckets thématiques (Story 7.1)
  BUCKETS_LIST:   'buckets:list',
  BUCKETS_CREATE: 'buckets:create',
  BUCKETS_RENAME: 'buckets:rename',
  BUCKETS_DELETE: 'buckets:delete',

  // Import / Export knowledge base
  EXPORT_DATA: 'export:export',
  IMPORT_DATA: 'export:import',

  // Chat response export (Markdown, PDF, Google Drive)
  CHAT_EXPORT_MARKDOWN: 'chat:export-markdown',
  CHAT_EXPORT_PDF:      'chat:export-pdf',
  CHAT_AUTH_GOOGLE:     'chat:auth-google',
  CHAT_EXPORT_DRIVE:    'chat:export-drive',
} as const

/** SSE event types — format défini dans architecture */
export const SSE_EVENT_TYPES = {
  TOKEN:      'token',
  SOURCES:    'sources',
  CONFIDENCE: 'confidence',
  DONE:       'done',
  ERROR:      'error',
  PING:       'ping'     // keepalive toutes les 5s
} as const
