/**
 * StepComplete — Wizard end screen (AC6 Story 6.1)
 * Calls setHasCompletedOnboarding(true) on mount — App.tsx re-renders the main UI automatically.
 */
import React, { useEffect } from 'react'
import { useConfigStore } from '../../../../stores/useConfigStore'
import { useT } from '../../../../lib/i18n'

export function StepComplete(): React.ReactElement {
  const { setHasCompletedOnboarding } = useConfigStore()
  const t = useT()

  useEffect(() => {
    setHasCompletedOnboarding(true)
  }, [setHasCompletedOnboarding])

  return (
    <div className="w-full max-w-md text-center space-y-6">
      <div className="text-6xl">✅</div>
      <div>
        <h2 className="text-2xl font-bold text-green-400 mb-2">{t('wizard_complete_title')}</h2>
        <p className="text-sm text-slate-400">{t('wizard_complete_desc')}</p>
      </div>
      <div className="text-xs text-slate-600">
        {t('wizard_complete_opening')}
      </div>
    </div>
  )
}
