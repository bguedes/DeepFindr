/**
 * Hardware detection — GPU profile selection
 * Détecte Apple Silicon (MPS), NVIDIA CUDA, ou CPU fallback
 * Ordre de priorité strict : MPS > CUDA > CPU
 */
import si from 'systeminformation'
import { platform, arch } from 'os'
import type { DockerProfile } from '../../lib/constants'

/**
 * Détecte le hardware disponible et retourne le profil Docker approprié.
 * 1. Apple Silicon (darwin + arm64) → mps (priorité absolue)
 * 2. NVIDIA GPU via systeminformation → cuda
 * 3. Fallback → cpu
 */
export async function detectHardwareProfile(): Promise<DockerProfile> {
  // 1. Apple Silicon (priorité absolue — pas besoin de vérifier NVIDIA sur M-chip)
  if (platform() === 'darwin' && arch() === 'arm64') {
    return 'mps'
  }

  // 2. NVIDIA GPU (Windows ou Linux)
  try {
    const graphics = await si.graphics()
    const hasNvidia = graphics.controllers.some(
      (c) => c.vendor?.toLowerCase().includes('nvidia')
    )
    if (hasNvidia) return 'cuda'
  } catch {
    // systeminformation non disponible ou erreur → fallback
  }

  // 3. Fallback CPU
  return 'cpu'
}
