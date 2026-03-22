/**
 * OnboardingWizard — Stories 6.1 + 6.2
 * Wizard 6 steps: Prerequisites → Profile → Source → Test → MCP (optional) → Ready
 */
import React, { useState, useCallback } from 'react'
import { useT } from '../../../../lib/i18n'
import { Step1Prerequisites } from './Step1Prerequisites'
import { Step2Hardware } from './Step2Hardware'
import { Step3FirstSource } from './Step3FirstSource'
import { Step4TestQuery } from './Step4TestQuery'
import { Step5MCPSetup } from './Step5MCPSetup'
import { StepComplete } from './StepComplete'

export function OnboardingWizard(): React.ReactElement {
  const [currentStep, setCurrentStep] = useState(1)
  const [sourceSkipped, setSourceSkipped] = useState(false)
  const t = useT()

  const STEP_LABELS = [
    t('wizard_step_prerequisites'),
    t('wizard_step_profile'),
    t('wizard_step_source'),
    t('wizard_step_test'),
    t('wizard_step_mcp'),
    t('wizard_step_ready'),
  ]

  const advance = useCallback((): void => setCurrentStep((s) => Math.min(s + 1, 6)), [])

  const advanceSourceSkipped = useCallback((): void => {
    setSourceSkipped(true)
    setCurrentStep((s) => Math.min(s + 1, 6))
  }, [])

  return (
    <div className="flex flex-col h-screen bg-slate-950 text-slate-100" data-testid="onboarding-wizard">
      {/* Progress bar */}
      <div className="flex items-center justify-center gap-2 py-4 border-b border-slate-800 flex-shrink-0">
        {STEP_LABELS.map((label, i) => {
          const step = i + 1
          const active = step === currentStep
          const done = step < currentStep
          return (
            <React.Fragment key={step}>
              {i > 0 && (
                <div className={`h-px w-8 ${done ? 'bg-indigo-500' : 'bg-slate-700'}`} />
              )}
              <div
                className={`flex items-center gap-1.5 text-xs ${
                  active ? 'text-indigo-400' : done ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-medium ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : done
                        ? 'bg-slate-700 text-slate-400'
                        : 'bg-slate-800 text-slate-600'
                  }`}
                >
                  {done ? '✓' : step}
                </span>
                <span className="hidden sm:block">{label}</span>
              </div>
            </React.Fragment>
          )
        })}
      </div>

      {/* Step content */}
      <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
        {currentStep === 1 && <Step1Prerequisites onNext={advance} />}
        {currentStep === 2 && <Step2Hardware onNext={advance} />}
        {currentStep === 3 && <Step3FirstSource onNext={advance} onSkip={advanceSourceSkipped} />}
        {currentStep === 4 && <Step4TestQuery onNext={advance} sourceSkipped={sourceSkipped} />}
        {currentStep === 5 && <Step5MCPSetup onNext={advance} />}
        {currentStep === 6 && <StepComplete />}
      </div>
    </div>
  )
}
