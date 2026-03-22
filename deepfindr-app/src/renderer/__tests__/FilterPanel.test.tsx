/**
 * Tests — FilterPanel.tsx (Story 3.5 — T6)
 * Valide : dropdown sources, sélection type, bouton reset, onFiltersChange.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { FilterPanel } from '../main-window/chat/FilterPanel'
import type { ChatFilters } from '../main-window/chat/FilterPanel'
import type { Source } from '../../../stores/useSourcesStore'

const mockSource: Source = {
  id: 's1',
  name: 'manuel.pdf',
  type: 'pdf',
  ingestedAt: '2026-01-01T00:00:00Z',
  chunksCount: 42,
  qualityScore: 8,
  tags: ['OCI', 'Python'],
  status: 'ready',
}

afterEach(() => {
  cleanup()
})

describe('FilterPanel', () => {
  it('T6.1 — affiche les sources dans le dropdown (AC1)', () => {
    render(
      <FilterPanel
        filters={{}}
        onFiltersChange={vi.fn()}
        sources={[mockSource]}
      />
    )
    expect(screen.getByText('manuel.pdf')).toBeDefined()
  })

  it('T6.2 — sélection type appelle onFiltersChange avec {type:"pdf"} (AC1)', () => {
    const onChange = vi.fn()
    render(
      <FilterPanel
        filters={{}}
        onFiltersChange={onChange}
        sources={[]}
      />
    )
    const typeSelect = screen.getByLabelText('Filtrer par type')
    fireEvent.change(typeSelect, { target: { value: 'pdf' } })

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'pdf' }))
  })

  it('T6.3 — bouton Réinitialiser visible si filtres actifs (AC4)', () => {
    const filters: ChatFilters = { type: 'pdf' }
    render(
      <FilterPanel
        filters={filters}
        onFiltersChange={vi.fn()}
        sources={[]}
      />
    )
    expect(screen.getByLabelText('Réinitialiser tous les filtres')).toBeDefined()
  })

  it('T6.4 — clic Réinitialiser appelle onFiltersChange({}) (AC4)', () => {
    const onChange = vi.fn()
    const filters: ChatFilters = { type: 'pdf' }
    render(
      <FilterPanel
        filters={filters}
        onFiltersChange={onChange}
        sources={[]}
      />
    )
    fireEvent.click(screen.getByLabelText('Réinitialiser tous les filtres'))
    expect(onChange).toHaveBeenCalledWith({})
  })

  it('T6.5 — bouton Réinitialiser absent si aucun filtre actif', () => {
    render(
      <FilterPanel
        filters={{}}
        onFiltersChange={vi.fn()}
        sources={[]}
      />
    )
    expect(screen.queryByLabelText('Réinitialiser tous les filtres')).toBeNull()
  })

  it('T6.6 — clic tag ajoute le tag via onFiltersChange (AC1)', () => {
    const onChange = vi.fn()
    render(
      <FilterPanel
        filters={{}}
        onFiltersChange={onChange}
        sources={[mockSource]}
      />
    )
    fireEvent.click(screen.getByLabelText('Tag OCI'))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tags: ['OCI'] }))
  })

  it('T6.7 — reclic tag retire le tag de la sélection (AC1)', () => {
    const onChange = vi.fn()
    render(
      <FilterPanel
        filters={{ tags: ['OCI'] }}
        onFiltersChange={onChange}
        sources={[mockSource]}
      />
    )
    fireEvent.click(screen.getByLabelText('Tag OCI'))
    // Tag retiré — tags vide → undefined
    expect(onChange).toHaveBeenCalledWith(expect.not.objectContaining({ tags: expect.arrayContaining(['OCI']) }))
  })

  it('T6.8 — sélection de deux tags cumule les valeurs (AC1)', () => {
    const onChange = vi.fn()
    render(
      <FilterPanel
        filters={{ tags: ['OCI'] }}
        onFiltersChange={onChange}
        sources={[mockSource]}
      />
    )
    fireEvent.click(screen.getByLabelText('Tag Python'))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tags: expect.arrayContaining(['OCI', 'Python']) }))
  })
})
