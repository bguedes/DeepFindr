/**
 * Docker lifecycle management via dockerode (socket API directe)
 * Avantage vs child_process CLI : évite les problèmes PATH dans les apps GUI macOS
 * Connexion via socket Unix (macOS/Linux) ou Named Pipe (Windows) — jamais TCP
 */
import Dockerode from 'dockerode'
import { platform } from 'os'
import type { DockerProfile } from '../../lib/constants'

export type { DockerProfile }
export type DockerServiceStatus = 'running' | 'stopped' | 'error' | 'unknown'

/**
 * Retourne un client Dockerode connecté via socket selon l'OS.
 * macOS/Linux → /var/run/docker.sock
 * Windows → //./pipe/docker_engine
 */
export function getDockerClient(): Dockerode {
  if (platform() === 'win32') {
    return new Dockerode({ socketPath: '//./pipe/docker_engine' })
  }
  return new Dockerode({ socketPath: '/var/run/docker.sock' })
}

/**
 * Vérifie si Docker est en cours d'exécution via ping.
 * Ne propage jamais d'erreur — retourne false si Docker est inaccessible.
 */
export async function isDockerRunning(): Promise<boolean> {
  try {
    await getDockerClient().ping()
    return true
  } catch {
    return false
  }
}


/**
 * Pull une image Docker et attend la fin du stream.
 */
async function pullImage(docker: Dockerode, image: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    docker.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
      if (err) return reject(err)
      docker.modem.followProgress(stream, (progressErr: Error | null) => {
        if (progressErr) return reject(progressErr)
        resolve()
      })
    })
  })
}

/**
 * Resolves which backend image to use.
 * Prefers 'deepfindr-backend:latest'; falls back to 'techbrainmaster-backend:latest'
 * so existing installations keep working until the image is rebuilt.
 */
async function resolveBackendImage(docker: Dockerode): Promise<string> {
  const preferred = 'deepfindr-backend:latest'
  const legacy = 'techbrainmaster-backend:latest'
  try {
    await docker.getImage(preferred).inspect()
    return preferred
  } catch {
    try {
      await docker.getImage(legacy).inspect()
      return legacy
    } catch {
      return preferred // will fail at createContainer — clear error message
    }
  }
}

/**
 * Quick port health check — returns true if the URL responds OK within 3s.
 * Used to detect already-running services (e.g. old container names after a rename).
 */
async function isPortHealthy(url: string): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 3000)
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timeoutId)
    return res.ok
  } catch {
    return false
  }
}

/**
 * Polls Qdrant /healthz until it responds OK or timeout (~30s).
 * Prevents backend from starting before Qdrant is ready (race condition → exit code 3).
 */
async function waitForQdrant(maxAttempts = 15, delayMs = 2000): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await fetch('http://localhost:6333/healthz')
      if (res.ok) return
    } catch {
      // Not ready yet
    }
    await new Promise<void>((resolve) => setTimeout(resolve, delayMs))
  }
  // Proceed anyway — startup health check will catch it if Qdrant is truly down
}

/**
 * Lance les services Docker nécessaires selon le profil matériel.
 * Utilise dockerode directement via socket — jamais le CLI docker ni dockerode-compose.
 * Note : dockerode-compose v1.4.0 ne supporte pas le filtrage par service ni les profiles.
 *
 * Séquence : Qdrant → Backend FastAPI (profil mps/cuda/cpu)
 */
export async function startDockerCompose(
  profile: DockerProfile,
  llmProvider: 'ollama' | 'lm-studio' = 'ollama',
  force = false,
  model = ''
): Promise<void> {
  const docker = getDockerClient()
  const containers = await docker.listContainers({ all: true })

  // ── 1. Qdrant ────────────────────────────────────────────────────────────
  // Check port first — another container (e.g. old name after a rename) may already hold port 6333.
  const qdrantAlreadyUp = await isPortHealthy('http://localhost:6333/healthz')
  if (!qdrantAlreadyUp) {
    const existingQdrant = containers.find((c) => c.Names.some((n) => n.includes('deepfindr-qdrant')))
    if (existingQdrant) {
      await docker.getContainer(existingQdrant.Id).remove({ force: true })
    }
    await pullImage(docker, 'qdrant/qdrant:v1.16.1')
    try {
      await docker.createVolume({ Name: 'deepfindr_qdrant_data' })
    } catch {
      // Volume existe déjà — OK
    }
    const qdrant = await docker.createContainer({
      name: 'deepfindr-qdrant',
      Image: 'qdrant/qdrant:v1.16.1',
      ExposedPorts: { '6333/tcp': {}, '6334/tcp': {} },
      Env: ['QDRANT__SERVICE__GRPC_PORT=6334'],
      HostConfig: {
        PortBindings: {
          '6333/tcp': [{ HostPort: '6333' }],
          '6334/tcp': [{ HostPort: '6334' }]
        },
        Binds: ['deepfindr_qdrant_data:/qdrant/storage'],
        RestartPolicy: { Name: 'unless-stopped' }
      }
    })
    await qdrant.start()
  }

  // Wait for Qdrant to accept connections before starting backend (avoids exit code 3)
  await waitForQdrant()

  // ── 2. Backend FastAPI ────────────────────────────────────────────────────
  // Check port first — another container (e.g. old name after a rename) may already hold port 8000.
  const backendAlreadyUp = await isPortHealthy('http://localhost:8000/health')
  if (backendAlreadyUp && !force) {
    // Already serving on port 8000, skip recreation to preserve active indexation tasks
    return
  }
  // Stop/remove any existing backend container (new or legacy name)
  for (const nameFragment of ['deepfindr-backend', 'techbrainmaster-backend']) {
    const existing = containers.find((c) => c.Names.some((n) => n.includes(nameFragment)))
    if (existing) {
      const container = docker.getContainer(existing.Id)
      if (existing.State === 'running') await container.stop()
      await container.remove({ force: true })
    }
  }
  // Persist fastembed model cache and SQLite database across container recreations
  for (const vol of ['deepfindr_fastembed_cache', 'deepfindr_sqlite_data']) {
    try {
      await docker.createVolume({ Name: vol })
    } catch {
      // Volume already exists — OK
    }
  }
  const backendImage = await resolveBackendImage(docker)
  const backend = await docker.createContainer({
    name: 'deepfindr-backend',
    Image: backendImage,
    ExposedPorts: { '8000/tcp': {} },
    Env: [
      `DEVICE=${profile}`,
      'QDRANT_HOST=host.docker.internal',
      'QDRANT_PORT=6333',
      'OLLAMA_HOST=http://host.docker.internal:11434',
      `LLM_PROVIDER=${llmProvider}`,
      'LM_STUDIO_HOST=http://host.docker.internal:1234',
      `LIVE_MODEL=${model}`,
      `PREP_MODEL=${model}`,
    ],
    HostConfig: {
      PortBindings: {
        '8000/tcp': [{ HostPort: '8000' }]
      },
      Binds: [
        'deepfindr_fastembed_cache:/app/.cache/fastembed',
        'deepfindr_sqlite_data:/app/data',   // SQLite DB — persisted across restarts
      ],
      ExtraHosts: ['host.docker.internal:host-gateway'],
      RestartPolicy: { Name: 'unless-stopped' }
    }
  })
  await backend.start()
}

/**
 * Arrête les containers Qdrant et backend du projet.
 */
export async function stopDockerCompose(): Promise<void> {
  const docker = getDockerClient()
  const containers = await docker.listContainers({ all: true })

  const qdrant = containers.find((c) => c.Names.some((n) => n.includes('deepfindr-qdrant')))
  if (qdrant?.State === 'running') {
    await docker.getContainer(qdrant.Id).stop()
  }

  const backend = containers.find((c) => c.Names.some((n) => n.includes('deepfindr-backend')))
  if (backend?.State === 'running') {
    await docker.getContainer(backend.Id).stop()
  }
}

/**
 * Inspecte le statut d'un service Docker Compose par nom de container.
 * Retourne 'running' si le container existe et tourne, 'stopped' ou 'unknown' sinon.
 */
export async function getServiceStatus(serviceName: string): Promise<DockerServiceStatus> {
  try {
    const docker = getDockerClient()
    const containers = await docker.listContainers({ all: true })
    const container = containers.find((c) =>
      c.Names.some((n) => n.includes(serviceName))
    )
    if (!container) return 'stopped'
    return container.State === 'running' ? 'running' : 'stopped'
  } catch {
    return 'unknown'
  }
}

/**
 * Redémarre un container Docker via dockerode.restart() (atomique — équivalent docker restart CLI).
 * Préserve les volumes, env vars et ports. Pas de risque de perte de données Qdrant.
 */
export async function restartContainer(containerName: string): Promise<void> {
  const docker = getDockerClient()
  const containers = await docker.listContainers({ all: true })
  const target = containers.find((c) => c.Names.some((n) => n.includes(containerName)))
  if (!target) throw new Error(`[docker] Container not found: ${containerName}`)
  await docker.getContainer(target.Id).restart()
}
