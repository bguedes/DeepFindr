import React from 'react'
import { Badge } from '../../shared/Badge'
import type { ConfidenceLevel } from '../../../../stores/useChatStore'

interface ConfidenceBadgeProps {
  confidenceLevel: ConfidenceLevel | undefined
}

/**
 * Badge de confiance RAG — affiché sous chaque bulle assistant (FR-11)
 * - rag_sourced → vert "✅ Sourcé"
 * - llm_general → orange "⚠️ Raisonnement LLM..."
 * - undefined (streaming en cours) → rien
 */
export const ConfidenceBadge: React.FC<ConfidenceBadgeProps> = ({ confidenceLevel }) => {
  if (confidenceLevel === undefined) return null

  if (confidenceLevel === 'rag_sourced') {
    return <Badge variant="green">✅ Sourced</Badge>
  }

  return <Badge variant="orange">⚠️ LLM reasoning — no confirmed source</Badge>
}
