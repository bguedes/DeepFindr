/**
 * Float window — FR-15 à FR-18
 * Interface compacte always-on-top pour le Mode Live
 * Story 4.1 : fenêtre draggable avec bouton fermer
 * Story 4.2 : chat RAG intégré (FloatChat)
 */
import React from 'react'
import ReactDOM from 'react-dom/client'
import { FloatChat } from './FloatChat'

function FloatApp(): React.ReactElement {
  return (
    <div className="flex flex-col h-screen bg-slate-900 text-slate-100 border border-slate-700 rounded-lg overflow-hidden">
      {/* Barre de titre draggable */}
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="flex items-center justify-between px-3 py-2 bg-slate-800 border-b border-slate-700"
      >
        <span className="text-xs text-slate-400 select-none">DeepFindr Live</span>
        <button
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          onClick={() => void window.api.invoke('float:hide')}
          className="text-slate-500 hover:text-slate-200 text-sm px-1 cursor-pointer"
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      {/* Zone chat RAG mode live (Story 4.2) */}
      <FloatChat />
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <FloatApp />
  </React.StrictMode>
)
