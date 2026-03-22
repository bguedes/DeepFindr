/**
 * Tests — UrlInput component (Story 2.2, FR-02)
 * Valide : rendu, validation URL, sélection profondeur, soumission.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { UrlInput } from '../main-window/sources/UrlInput'

describe('UrlInput', () => {
  let mockOnUrlSubmit: ReturnType<typeof vi.fn>

  beforeEach(() => {
    mockOnUrlSubmit = vi.fn()
  })

  afterEach(() => {
    cleanup()
  })

  it('T9.1 — rend le champ URL, sélecteur profondeur et bouton Crawler', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)

    expect(screen.getByLabelText('URL à indexer')).toBeDefined()
    expect(screen.getByLabelText('Profondeur de crawl')).toBeDefined()
    expect(screen.getByRole('button', { name: /crawler/i })).toBeDefined()
  })

  it('T9.2 — bouton Crawler désactivé si URL vide', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)
    const button = screen.getByRole('button', { name: /crawler/i }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })

  it('T9.3 — affiche erreur si URL invalide soumise', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)

    const input = screen.getByLabelText('URL à indexer')
    fireEvent.change(input, { target: { value: 'not-a-url' } })
    fireEvent.submit(input.closest('form')!)

    expect(screen.getByRole('alert')).toBeDefined()
    expect(mockOnUrlSubmit).not.toHaveBeenCalled()
  })

  it('T9.4 — appelle onSubmit avec URL et depth=1 par défaut', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)

    const input = screen.getByLabelText('URL à indexer')
    fireEvent.change(input, { target: { value: 'https://example.com' } })
    fireEvent.submit(input.closest('form')!)

    expect(mockOnUrlSubmit).toHaveBeenCalledWith('https://example.com', 1)
  })

  it('T9.5 — appelle onSubmit avec depth=2 quand sélectionné', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)

    const input = screen.getByLabelText('URL à indexer')
    const select = screen.getByLabelText('Profondeur de crawl')
    fireEvent.change(input, { target: { value: 'https://docs.example.com' } })
    fireEvent.change(select, { target: { value: '2' } })
    fireEvent.submit(input.closest('form')!)

    expect(mockOnUrlSubmit).toHaveBeenCalledWith('https://docs.example.com', 2)
  })

  it('T9.6 — reset le champ après soumission réussie', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)

    const input = screen.getByLabelText('URL à indexer') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'https://example.com' } })
    fireEvent.submit(input.closest('form')!)

    expect(input.value).toBe('')
  })

  it('T9.7 — tous les contrôles désactivés si disabled=true', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} disabled />)

    const input = screen.getByLabelText('URL à indexer') as HTMLInputElement
    const select = screen.getByLabelText('Profondeur de crawl') as HTMLSelectElement
    const button = screen.getByRole('button', { name: /crawler/i }) as HTMLButtonElement
    expect(input.disabled).toBe(true)
    expect(select.disabled).toBe(true)
    expect(button.disabled).toBe(true)
  })

  it('T9.8 — accepte URL http://', () => {
    render(<UrlInput onUrlSubmit={mockOnUrlSubmit} />)

    const input = screen.getByLabelText('URL à indexer')
    fireEvent.change(input, { target: { value: 'http://example.com/page' } })
    fireEvent.submit(input.closest('form')!)

    expect(mockOnUrlSubmit).toHaveBeenCalledWith('http://example.com/page', 1)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
