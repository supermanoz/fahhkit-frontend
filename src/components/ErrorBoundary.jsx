/* eslint-disable react/prop-types -- tiny infrastructure component */
import { Component } from 'react'
import { logClientError } from '../utils/globalErrors'

// Catches render/lifecycle errors below it so one broken screen can't blank the
// whole app. `fallback` (node or fn(reset)) overrides the default card. Never
// logs props/state - only the error name/message and component stack. It
// NEVER reloads the page by itself: "Try again" re-mounts the broken subtree
// (the session, the run and the map position are kept), and a full reload is a
// deliberate tap.
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    logClientError(`boundary:${this.props.name || 'app'}`, error, info)
  }

  reset = () => this.setState({ error: null })

  render() {
    if (!this.state.error) return this.props.children
    const { fallback } = this.props
    if (typeof fallback === 'function') return fallback(this.reset)
    if (fallback) return fallback
    return (
      <div
        role="alert"
        style={{
          position: 'fixed',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          background: '#14141f',
          color: '#fff',
          textAlign: 'center',
          zIndex: 99999,
        }}
      >
        <div style={{ maxWidth: 320 }}>
          <h2 style={{ margin: '0 0 8px' }}>Something went wrong</h2>
          <p style={{ margin: '0 0 16px', opacity: 0.8 }}>
            Your run data is safe. Tap to jump back in.
          </p>
          <button
            type="button"
            onClick={this.reset}
            style={{
              padding: '12px 28px',
              borderRadius: 12,
              border: 0,
              background: '#3fc15a',
              color: '#fff',
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              display: 'block',
              margin: '12px auto 0',
              padding: '8px 16px',
              border: 0,
              background: 'transparent',
              color: '#fff',
              opacity: 0.7,
              fontSize: 14,
            }}
          >
            Reload the app
          </button>
        </div>
      </div>
    )
  }
}
