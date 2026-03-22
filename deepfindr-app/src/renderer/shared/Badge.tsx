import React from 'react'

interface BadgeProps {
  variant?: 'green' | 'orange' | 'amber' | 'red' | 'blue' | 'slate'
  children: React.ReactNode
  className?: string
}

const variantClasses = {
  green:  'bg-green-900/50 text-green-400 border border-green-700',
  orange: 'bg-orange-900/50 text-orange-400 border border-orange-700',
  amber:  'bg-amber-900/50 text-amber-400 border border-amber-700',
  red:    'bg-red-900/50 text-red-400 border border-red-700',
  blue:   'bg-blue-900/50 text-blue-400 border border-blue-700',
  slate:  'bg-slate-800 text-slate-400 border border-slate-600'
}

/**
 * Badge de confiance RAG — 4 niveaux (FR-11)
 * Utilisé dans ChatWindow et FloatResponse
 */
export const Badge: React.FC<BadgeProps> = ({
  variant = 'slate',
  children,
  className = ''
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  )
}
