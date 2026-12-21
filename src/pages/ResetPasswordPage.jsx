import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthFlow, authErrorMessage } from '../hooks/useAuthFlow'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordField from '../components/PasswordField'
import './UpdatePasswordPage.css'

const MIN_LEN = 8
const MAX_LEN = 72

function validateNewPassword(password, confirm) {
  if (password.length < MIN_LEN || password.length > MAX_LEN) {
    return `Password must be ${MIN_LEN}-${MAX_LEN} characters.`
  }
  if (password !== confirm) return 'Passwords do not match.'
  return null
}

// Read ?token= once (held only in component state), then drop it from the
// address bar so it is not left in the URL/history. Never logged or rendered.
function readToken() {
  return new URLSearchParams(window.location.search).get('token')?.trim() || ''
}

function stripTokenFromUrl() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('token')) return
  url.searchParams.delete('token')
  window.history.replaceState(
    window.history.state,
    '',
    url.pathname + url.search + url.hash
  )
}

export default function ResetPasswordPage() {
  const auth = useAuthFlow()
  const navigate = useNavigate()
  const [token] = useState(readToken)
  const [form, setForm] = useState({ newPassword: '', confirm: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [status, setStatus] = useState(token ? 'form' : 'invalid')

  useEffect(() => {
    stripTokenFromUrl()
  }, [])

  function handleChange(e) {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    const problem = validateNewPassword(form.newPassword, form.confirm)
    if (problem) {
      setError(problem)
      return
    }
    setSubmitting(true)
    try {
      await auth.resetPassword(token, form.newPassword)
      setStatus('done')
    } catch (err) {
      if (err?.errorCode === 'PASSWORD_RESET_TOKEN_INVALID') {
        setStatus('expired')
      } else if (err?.errorCode === 'PASSWORD_INVALID') {
        setError(`Password must be ${MIN_LEN}-${MAX_LEN} characters.`)
      } else {
        setError(
          authErrorMessage(err, 'Could not reset password. Please try again.')
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  const requestNewLink = (
    <button
      type="button"
      className="btn btn-primary btn-block"
      onClick={() => navigate('/forgot-password')}
    >
      Request a new link
    </button>
  )

  let heading = 'Reset Your Password'
  let body
  if (status === 'invalid') {
    heading = 'This reset link is invalid'
    body = requestNewLink
  } else if (status === 'expired') {
    heading = 'This link has expired or was already used'
    body = requestNewLink
  } else if (status === 'done') {
    heading = 'Password updated'
    body = (
      <>
        <p>
          Your password has been changed. Log in with your new password here or
          in the Fahhkit app.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => navigate('/login')}
        >
          Log in
        </button>
      </>
    )
  } else {
    body = (
      <>
        {error && (
          <div className="banner error" role="alert">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="newPassword">New Password</label>
            <PasswordField
              id="newPassword"
              name="newPassword"
              autoComplete="new-password"
              value={form.newPassword}
              onChange={handleChange}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="confirm">Confirm New Password</label>
            <PasswordField
              id="confirm"
              name="confirm"
              autoComplete="new-password"
              value={form.confirm}
              onChange={handleChange}
              required
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={submitting}
          >
            {submitting ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </>
    )
  }

  return (
    <div className="update-password-page">
      <Navbar />
      <div className="update-password-wrap">
        <span className="blob auth-blob-a" aria-hidden="true" />
        <span className="blob auth-blob-b" aria-hidden="true" />
        <div className="update-password-card glass-card" data-aos="fade-up">
          <header className="update-password-header">
            <div className="update-password-logo">🔒</div>
            <h1>{heading}</h1>
            {status === 'form' && (
              <p>
                Choose a new password ({MIN_LEN}-{MAX_LEN} characters)
              </p>
            )}
          </header>
          {body}
          <p className="update-password-footer">
            <Link to="/login">Back to sign in</Link>
          </p>
        </div>
      </div>
      <Footer />
    </div>
  )
}
