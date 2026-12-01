import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuthFlow, authErrorMessage } from '../hooks/useAuthFlow'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordField from '../components/PasswordField'
import './UpdatePasswordPage.css'

// :phone may carry a URL-encoded email (accounts without a mobile number),
// e.g. jo%40example.com. The router already decodes path params; this also
// covers a link that arrives double-encoded (jo%2540example.com). A bare
// mobile number or an already-decoded email passes through untouched.
export function decodeLinkIdentifier(raw) {
  if (!raw) return raw
  let value = raw
  for (let i = 0; i < 2 && /%[0-9a-f]{2}/i.test(value); i++) {
    try {
      value = decodeURIComponent(value)
    } catch {
      break
    }
  }
  return value.trim()
}

export default function UpdatePasswordPage() {
  const auth = useAuthFlow()
  const location = useLocation()
  const navigate = useNavigate()
  const routeParams = useParams()

  // The backend emails a direct link (/update-password/:phone/:password) for
  // both first-time account setup and forgot-password resets, so the athlete
  // never has to see or type the generated password - it rides along
  // silently from the link straight into the request. The old ?phone=&password=
  // query-string form is still read as a fallback for links already sent
  // before the backend switched to path segments. The moderator first-login
  // redirect from LoginPage only carries the mobile number (router state), so
  // that path still asks for the emailed password manually.
  const queryParams = new URLSearchParams(location.search)
  const phoneFromLink = decodeLinkIdentifier(
    routeParams.phone || queryParams.get('phone')
  )
  const passwordFromLink = routeParams.password || queryParams.get('password')
  const oldPasswordKnown = Boolean(passwordFromLink)

  const [form, setForm] = useState({
    mobileNumber: phoneFromLink || location.state?.mobileNumber || '',
    oldPassword: passwordFromLink || '',
    newPassword: '',
    confirmNewPassword: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [banner, setBanner] = useState(
    location.state?.message
      ? { kind: 'success', message: location.state.message }
      : null
  )

  function handleChange(e) {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setBanner(null)
    if (!e.target.reportValidity()) return

    if (form.newPassword !== form.confirmNewPassword) {
      setBanner({
        kind: 'error',
        message: 'New password and confirmation do not match.',
      })
      return
    }

    setSubmitting(true)
    try {
      await auth.completePasswordSetup({
        mobileNumber: form.mobileNumber,
        oldPassword: form.oldPassword,
        newPassword: form.newPassword,
      })
      navigate('/login', {
        state: {
          message:
            'Password updated successfully! Please sign in with your new password.',
        },
      })
    } catch (err) {
      setBanner({
        kind: 'error',
        message: authErrorMessage(
          err,
          'Could not update password. Please try again.'
        ),
      })
    } finally {
      setSubmitting(false)
    }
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
            <h1>Set Your Password</h1>
            <p>
              {oldPasswordKnown
                ? "Confirm it's you, then choose a new password"
                : 'Enter the password we emailed you, then choose a new one'}
            </p>
          </header>

          {banner && (
            <div className={`banner ${banner.kind}`}>{banner.message}</div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="mobileNumber">Mobile Number or Email</label>
              <input
                id="mobileNumber"
                name="mobileNumber"
                type="text"
                autoComplete="username"
                placeholder="98XXXXXXXX or you@example.com"
                value={form.mobileNumber}
                onChange={handleChange}
                readOnly={oldPasswordKnown}
                required
              />
            </div>
            {!oldPasswordKnown && (
              <div className="field">
                <label htmlFor="oldPassword">Emailed Password</label>
                <PasswordField
                  id="oldPassword"
                  name="oldPassword"
                  autoComplete="current-password"
                  value={form.oldPassword}
                  onChange={handleChange}
                  required
                />
              </div>
            )}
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
              <label htmlFor="confirmNewPassword">Confirm New Password</label>
              <PasswordField
                id="confirmNewPassword"
                name="confirmNewPassword"
                autoComplete="new-password"
                value={form.confirmNewPassword}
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

          <p className="update-password-footer">
            <Link to="/login">Back to sign in</Link>
          </p>
        </div>
      </div>
      <Footer />
    </div>
  )
}
