/* eslint-disable react/prop-types -- tiny infrastructure component */
import { Component } from 'react'
import { logClientError } from '../utils/globalErrors'
import { logEvent, scrub } from '../utils/crashLog'
import { currentSessionState } from '../utils/sessionSnapshot'

const STACK_LINES = 8

// name, message and the first 8 stack lines - what "Details" shows and Copy
// copies. Scrubbed (no tokens / query strings); never throws.
export function describeError(error) {
  try {
    const name = scrub(error?.name || 'Error', 80)
    const message = scrub(error?.message ?? error, 300)
    const stack = String(error?.stack || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l, i) => !(i === 0 && l.includes(message.slice(0, 40))))
      .slice(0, STACK_LINES)
      .map((l) => scrub(l, 200))
    return { name, message, stack }
  } catch {
    return { name: 'Error', message: 'unreadable error', stack: [] }
  }
}

function detailsText({ name, message, stack }) {
  return [`${name}: ${message}`, ...stack].join('\n')
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // older WebView / no permission: fall back to a hidden textarea
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

// Catches render/lifecycle errors below it so one broken screen can't blank the
// whole app. `fallback` (node or fn(reset)) overrides the default card. Never
// logs props/state - only the error name/message and component stack. It
// NEVER reloads the page by itself: "Try again" re-mounts the broken subtree
// (the session, the run and the map position are kept), and a full reload is a
// deliberate tap.
export default class ErrorBoundary extends Component {
  state = { error: null, copied: false }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    logClientError(`boundary:${this.props.name || 'app'}`, error, info)
    // Every caught error goes to the persistent log (last 100 lines), not just
    // the first few logClientError lets through: message, the top stack
    // frames, the component stack, and what the app was doing (zoom, run
    // state, screen = path only, no query / hash).
    try {
      const where = this.props.name || 'app'
      const d = describeError(error)
      const { zoom, run } = currentSessionState()
      const z = Number.isFinite(zoom) ? Math.round(zoom * 10) / 10 : '?'
      const screen = `${window.location.pathname}`
      logEvent(
        'boundary',
        `${where}: ${d.name}: ${d.message} | zoom=${z} run=${run || '?'} screen=${screen}`
      )
      d.stack
        .slice(0, 6)
        .forEach((l, i) => logEvent('boundary-stack', `${i} ${l}`))
      String(info?.componentStack || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 6)
        .forEach((l, i) => logEvent('boundary-comp', `${i} ${l}`))
    } catch {
      // logging must never throw
    }
  }

  // `resetKey`: when it changes while the boundary is showing its fallback, try
  // the children again (new data may no longer break). Used by the territory
  // layer's own boundary.
  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.reset()
  }

  reset = () => this.setState({ error: null, copied: false })

  copy = async () => {
    const ok = await copyText(detailsText(describeError(this.state.error)))
    this.setState({ copied: ok })
  }

  render() {
    if (!this.state.error) return this.props.children
    const { fallback } = this.props
    const details = describeError(this.state.error)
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
          <details style={{ marginTop: 16, textAlign: 'left', fontSize: 12 }}>
            <summary style={{ cursor: 'pointer', opacity: 0.8 }}>
              Details
            </summary>
            <pre
              style={{
                margin: '8px 0',
                maxHeight: 180,
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                opacity: 0.85,
              }}
            >
              {detailsText(details)}
            </pre>
            <button
              type="button"
              onClick={this.copy}
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.4)',
                background: 'transparent',
                color: '#fff',
                fontSize: 13,
              }}
            >
              {this.state.copied ? 'Copied' : 'Copy'}
            </button>
          </details>
        </div>
      </div>
    )
  }
}
