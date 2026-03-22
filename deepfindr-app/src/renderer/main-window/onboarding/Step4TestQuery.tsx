/**
 * Step4TestQuery — RAG query test (AC5 Story 6.1)
 * Pre-filled question → streamQuery mode 'prep' → streaming response → Finish button.
 */
import React, { useState, useEffect } from 'react'
import { streamQuery } from '../../../../lib/sseClient'
import { useT } from '../../../../lib/i18n'
import type { ConfidenceLevel, Source } from '../../../../stores/useChatStore'

interface Props {
  onNext: () => void
  sourceSkipped?: boolean
}

export function Step4TestQuery({ onNext, sourceSkipped = false }: Props): React.ReactElement {
  const t = useT()
  const [question, setQuestion] = useState(t('wizard_test_default_question'))

  // Auto-advance if source was skipped — no point testing an empty index
  useEffect(() => {
    if (sourceSkipped) onNext()
  }, [sourceSkipped, onNext])
  const [answer, setAnswer] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [isDone, setIsDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confidenceLevel, setConfidenceLevel] = useState<ConfidenceLevel | null>(null)

  async function handleSend(): Promise<void> {
    if (!question.trim() || isStreaming) return
    setIsStreaming(true)
    setAnswer('')
    setIsDone(false)
    setError(null)
    setConfidenceLevel(null)

    let accumulated = ''
    let pendingConfidence: ConfidenceLevel = 'llm_general'

    await streamQuery(
      question.trim(),
      '',
      {},
      {
        onToken: (content) => {
          accumulated += content
          setAnswer(accumulated)
        },
        onSources: (_sources: Source[]) => {
          // Sources shown in badge only
        },
        onConfidence: (level: ConfidenceLevel) => {
          pendingConfidence = level
        },
        onDone: () => {
          setConfidenceLevel(pendingConfidence)
          setIsStreaming(false)
          setIsDone(true)
        },
        onError: (message: string) => {
          setError(message)
          setIsStreaming(false)
        },
      },
      'prep'
    )
  }

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold mb-1">{t('wizard_test_title')}</h2>
        <p className="text-sm text-slate-400">{t('wizard_test_desc')}</p>
      </div>

      <div className="space-y-2">
        <label htmlFor="test-question" className="block text-xs text-slate-400 font-medium">
          {t('wizard_test_question_label')}
        </label>
        <textarea
          id="test-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isStreaming}
          rows={2}
          className="w-full px-3 py-2 text-sm rounded-lg bg-slate-800 border border-slate-600 text-slate-200 resize-none focus:outline-none focus:border-indigo-500 disabled:opacity-50"
        />
      </div>

      {answer && (
        <div className="p-3 rounded-lg bg-slate-800 border border-slate-700 text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
          {answer}
          {isStreaming && (
            <span className="inline-block w-0.5 h-3 bg-slate-400 ml-0.5 animate-pulse align-middle" />
          )}
          {isDone && confidenceLevel && (
            <div className="mt-2">
              {confidenceLevel === 'rag_sourced' ? (
                <span className="text-xs text-green-400">{t('wizard_test_sourced')}</span>
              ) : (
                <span className="text-xs text-amber-400">{t('wizard_test_llm')}</span>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-900/50 border border-red-700 rounded-lg text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="flex gap-3">
        <button
          onClick={() => void handleSend()}
          disabled={!question.trim() || isStreaming}
          className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-lg text-sm font-medium"
          aria-label={t('wizard_test_send_aria')}
        >
          {isStreaming ? '…' : t('wizard_test_send')}
        </button>

        {isDone && (
          <button
            onClick={onNext}
            className="flex-1 py-2.5 px-4 bg-green-700 hover:bg-green-600 rounded-lg text-sm font-medium"
            aria-label={t('wizard_test_finish_aria')}
          >
            {t('wizard_test_finish')}
          </button>
        )}
      </div>
    </div>
  )
}
