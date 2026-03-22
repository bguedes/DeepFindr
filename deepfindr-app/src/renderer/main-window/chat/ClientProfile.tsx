/**
 * ClientProfile — free-text field for client context (Story 3.3)
 * Reads/writes directly to useChatStore.clientProfile (session only, no persistence).
 */
import React from 'react'
import { useChatStore } from '../../../../stores/useChatStore'
import { useT } from '../../../../lib/i18n'

export const ClientProfile: React.FC = () => {
  const { clientProfile, setClientProfile } = useChatStore()
  const t = useT()

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        value={clientProfile}
        onChange={(e) => setClientProfile(e.target.value)}
        placeholder={t('chat_profile_placeholder')}
        aria-label={t('chat_profile_aria')}
        maxLength={200}
        className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-slate-800 border border-slate-600 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
      />
      {clientProfile !== '' && (
        <button
          onClick={() => setClientProfile('')}
          aria-label={t('chat_profile_clear_aria')}
          className="shrink-0 text-slate-400 hover:text-slate-200 text-xs px-2 py-1 rounded hover:bg-slate-700 transition-colors"
        >
          ✕ {t('chat_profile_clear')}
        </button>
      )}
    </div>
  )
}
