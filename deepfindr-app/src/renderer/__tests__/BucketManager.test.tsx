/**
 * Tests — BucketManager.tsx (Story 7.1)
 * AC1 : liste, AC2 : création, AC4 : suppression, AC5 : validation nom vide, AC3 : renommage
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import BucketManager from '../main-window/dashboard/BucketManager'
import { IPC_CHANNELS } from '../../../lib/constants'
import { mockInvoke } from './setup'

const fakeBuckets = [
  { id: 'b1', name: 'Python', created_at: '2026-03-17T10:00:00Z' },
  { id: 'b2', name: 'OCI', created_at: '2026-03-17T11:00:00Z' },
]

describe('BucketManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  // ---------------------------------------------------------------------------
  // T10.1 — Liste vide
  // ---------------------------------------------------------------------------

  it('T10.1 — affiche message "Aucun bucket" si liste vide', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)

    await waitFor(() => {
      expect(screen.getByText(/Aucun bucket/i)).toBeDefined()
    })
  })

  // ---------------------------------------------------------------------------
  // T10.2 — Affiche les buckets
  // ---------------------------------------------------------------------------

  it('T10.2 — affiche les 2 buckets retournés par l\'IPC', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: fakeBuckets })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)

    await waitFor(() => {
      expect(screen.getByText('Python')).toBeDefined()
      expect(screen.getByText('OCI')).toBeDefined()
    })
  })

  // ---------------------------------------------------------------------------
  // T10.3 — Création bucket
  // ---------------------------------------------------------------------------

  it('T10.3 — saisir "Django" → clic Créer → buckets:create appelé avec {name: "Django"}', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_CREATE) return Promise.resolve({ success: true, data: { id: 'b3', name: 'Django', created_at: '2026-03-17T12:00:00Z' } })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)

    await waitFor(() => expect(screen.getByPlaceholderText(/Nom du bucket/i)).toBeDefined())

    const input = screen.getByLabelText('Nom du nouveau bucket') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Django' } })
    fireEvent.click(screen.getByText('Créer'))

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.BUCKETS_CREATE, { name: 'Django' })
    })
  })

  // ---------------------------------------------------------------------------
  // T10.4 — Validation nom vide
  // ---------------------------------------------------------------------------

  it('T10.4 — clic Créer sans texte → buckets:create non appelé, erreur visible', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)
    await waitFor(() => expect(screen.getByText('Créer')).toBeDefined())

    fireEvent.click(screen.getByText('Créer'))

    await waitFor(() => {
      expect(screen.getByText(/ne peut pas être vide/i)).toBeDefined()
    })
    expect(mockInvoke).not.toHaveBeenCalledWith(IPC_CHANNELS.BUCKETS_CREATE, expect.anything())
  })

  // ---------------------------------------------------------------------------
  // T10.4b — AC6 : message d'erreur si nom dupliqué (création)
  // ---------------------------------------------------------------------------

  it('T10.4b — buckets:create retourne success:false → message d\'erreur affiché', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: [] })
      if (channel === IPC_CHANNELS.BUCKETS_CREATE) return Promise.resolve({
        success: false,
        error: 'duplicate_name',
        message: "Un bucket nommé 'Django' existe déjà",
      })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)
    await waitFor(() => expect(screen.getByText('Créer')).toBeDefined())

    const input = screen.getByLabelText('Nom du nouveau bucket') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Django' } })
    fireEvent.click(screen.getByText('Créer'))

    await waitFor(() => {
      expect(screen.getByText(/existe déjà/i)).toBeDefined()
    })
  })

  // ---------------------------------------------------------------------------
  // T10.5 — Suppression bucket
  // ---------------------------------------------------------------------------

  it('T10.5 — confirm=true → clic corbeille → buckets:delete appelé', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))

    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: fakeBuckets })
      if (channel === IPC_CHANNELS.BUCKETS_DELETE) return Promise.resolve({ success: true })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)

    await waitFor(() => expect(screen.getByText('Python')).toBeDefined())

    const deleteBtn = screen.getByLabelText('Supprimer Python')
    fireEvent.click(deleteBtn)

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.BUCKETS_DELETE, { bucketId: 'b1' })
    })
  })

  // ---------------------------------------------------------------------------
  // T10.6 — Renommage bucket
  // ---------------------------------------------------------------------------

  it('T10.6 — clic crayon → changer nom → save → buckets:rename appelé', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.BUCKETS_LIST) return Promise.resolve({ success: true, data: fakeBuckets })
      if (channel === IPC_CHANNELS.BUCKETS_RENAME) return Promise.resolve({ success: true, data: { id: 'b1', name: 'Python 3.12', created_at: '2026-03-17T10:00:00Z' } })
      return Promise.resolve({ success: true })
    })

    render(<BucketManager />)

    await waitFor(() => expect(screen.getByText('Python')).toBeDefined())

    const editBtn = screen.getByLabelText('Renommer Python')
    fireEvent.click(editBtn)

    const editInput = screen.getByLabelText('Renommer le bucket Python') as HTMLInputElement
    fireEvent.change(editInput, { target: { value: 'Python 3.12' } })
    fireEvent.click(screen.getByText('OK'))

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.BUCKETS_RENAME, { bucketId: 'b1', name: 'Python 3.12' })
    })
  })
})
