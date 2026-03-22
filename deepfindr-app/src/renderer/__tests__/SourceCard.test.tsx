/**
 * Tests — SourceCard.tsx (Story 7.2, AC5)
 * Valide : badge bucket affiché si bucket_name non null, absent sinon.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { SourceCard, type SourceData } from '../main-window/sources/SourceCard'

function makeSource(overrides: Partial<SourceData> = {}): SourceData {
  return {
    id: '1',
    name: 'test.pdf',
    type: 'pdf',
    url: null,
    ingested_at: '2026-03-01T10:00:00Z',
    chunks_count: 5,
    quality_score: 8.0,
    tags: [],
    status: 'ready',
    bucket_id: null,
    bucket_name: null,
    pages_crawled: 0,
    pages_detected: 0,
    failed_pages: 0,
    crawl_duration_s: 0,
    sections: null,
    ...overrides,
  }
}

describe('SourceCard', () => {
  afterEach(() => {
    cleanup()
  })

  it('T9.4a — badge bucket affiché quand bucket_name non null (AC5)', () => {
    render(<SourceCard source={makeSource({ bucket_id: 'b1', bucket_name: 'Python' })} />)
    expect(screen.getByText('🪣 Python')).toBeDefined()
  })

  it('T9.4b — badge bucket absent quand bucket_name null (AC5)', () => {
    render(<SourceCard source={makeSource({ bucket_id: null, bucket_name: null })} />)
    expect(screen.queryByText(/🪣/)).toBeNull()
  })
})
