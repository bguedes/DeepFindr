import React from 'react'

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

interface ErrorBoundaryProps {
  children: React.ReactNode
  fallback?: React.ReactNode
  section?: string
}

/**
 * Error boundary par section — pattern architecture (error handling niveau 3)
 * Utilisé pour Chat, Sources, Dashboard pour isolation des pannes
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error }
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback

      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 p-8">
          <div className="text-4xl">⚠️</div>
          <h3 className="text-lg font-semibold text-slate-100">
            {this.props.section
              ? `Error in ${this.props.section}`
              : 'An error occurred'}
          </h3>
          <p className="text-sm text-slate-400 text-center max-w-md">
            {this.state.error?.message || 'Unknown error'}
          </p>
          <button
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-md"
            onClick={() => this.setState({ hasError: false, error: null })}
          >
            Retry
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
