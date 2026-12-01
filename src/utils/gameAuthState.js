// Pure state machine for the in-game auth gate (GameAuthGate.jsx) - zero
// React/DOM imports, directly unit-testable, same philosophy as
// vehicleDetection.js. GameAuthGate is the only consumer: it dispatches
// actions after each useAuthFlow() call resolves/rejects and renders
// whichever screen `state.screen` names.
export const SCREEN = Object.freeze({
  WELCOME: 'welcome',
  SIGN_IN: 'signIn',
  SIGN_UP: 'signUp',
})

export const initialGameAuthState = {
  screen: SCREEN.WELCOME,
  banner: null,
  submitting: false,
  cooldownSeconds: 0,
  signUpSentEmail: null,
  pendingMobile: '',
}

export function gameAuthReducer(state, action) {
  switch (action.type) {
    case 'GO_TO':
      return { ...state, screen: action.screen, banner: null }

    case 'SUBMIT_START':
      return { ...state, submitting: true, banner: null }

    // `kind`: 'error' (red - a real blocking failure like a wrong password)
    // or 'warning' (amber - help / try again). Defaults to 'error'.
    case 'SUBMIT_ERROR':
      return {
        ...state,
        submitting: false,
        banner: { kind: action.kind || 'error', message: action.message },
      }

    // The player edited a field or retried: the notice has done its job.
    case 'CLEAR_BANNER':
      return state.banner ? { ...state, banner: null } : state

    // Back to idle with nothing shown - e.g. the player cancelled the
    // Google/Apple sheet.
    case 'SUBMIT_CANCELLED':
      return { ...state, submitting: false, banner: null }

    case 'AUTHENTICATED':
      return { ...state, submitting: false, banner: null }

    case 'SIGN_UP_SENT':
      return {
        ...state,
        submitting: false,
        banner: null,
        signUpSentEmail: action.email,
        pendingMobile: action.mobileNumber,
      }

    case 'RESET_SIGN_UP_SENT':
      return { ...state, signUpSentEmail: null }

    case 'LOGIN_FAILURE_COOLDOWN':
      return { ...state, cooldownSeconds: action.seconds }

    case 'TICK_COOLDOWNS':
      return {
        ...state,
        cooldownSeconds: Math.max(0, state.cooldownSeconds - 1),
      }

    default:
      return state
  }
}
