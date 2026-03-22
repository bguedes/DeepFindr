/**
 * Tests — GitHubInput component (Story 2.3, FR-02)
 * Valide : rendu, validation URL GitHub, soumission, reset.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { GitHubInput } from '../main-window/sources/GitHubInput'

describe('GitHubInput', () => {
  let mockOnSubmit: ReturnType<typeof vi.fn>

  beforeEach(() => {
    mockOnSubmit = vi.fn()
  })

  afterEach(() => {
    cleanup()
  })

  it('T12.1a — rend le champ URL et bouton Indexer', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} />)

    expect(screen.getByLabelText('URL du dépôt GitHub')).toBeDefined()
    expect(screen.getByRole('button', { name: /indexer/i })).toBeDefined()
  })

  it('T12.1b — bouton désactivé si URL vide', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} />)
    const button = screen.getByRole('button', { name: /indexer/i }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })

  it('T12.1c — affiche erreur si URL invalide soumise', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} />)

    const input = screen.getByLabelText('URL du dépôt GitHub')
    fireEvent.change(input, { target: { value: 'https://gitlab.com/owner/repo' } })
    fireEvent.submit(input.closest('form')!)

    expect(screen.getByRole('alert')).toBeDefined()
    expect(mockOnSubmit).not.toHaveBeenCalled()
  })

  it('T12.1d — appelle onSubmit avec URL GitHub valide', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} />)

    const input = screen.getByLabelText('URL du dépôt GitHub')
    fireEvent.change(input, { target: { value: 'https://github.com/owner/repo' } })
    fireEvent.submit(input.closest('form')!)

    expect(mockOnSubmit).toHaveBeenCalledWith('https://github.com/owner/repo')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('T12.1e — reset le champ après soumission réussie', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} />)

    const input = screen.getByLabelText('URL du dépôt GitHub') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'https://github.com/huggingface/transformers' } })
    fireEvent.submit(input.closest('form')!)

    expect(input.value).toBe('')
  })

  it('T12.1f — tous les contrôles désactivés si disabled=true', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} disabled />)

    const input = screen.getByLabelText('URL du dépôt GitHub') as HTMLInputElement
    const button = screen.getByRole('button', { name: /indexer/i }) as HTMLButtonElement
    expect(input.disabled).toBe(true)
    expect(button.disabled).toBe(true)
  })

  it('T12.1g — rejette URL non-GitHub (gitlab.com)', () => {
    render(<GitHubInput onSubmit={mockOnSubmit} />)

    const input = screen.getByLabelText('URL du dépôt GitHub')
    fireEvent.change(input, { target: { value: 'https://gitlab.com/owner/repo' } })
    fireEvent.submit(input.closest('form')!)

    expect(mockOnSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeDefined()
  })
})
