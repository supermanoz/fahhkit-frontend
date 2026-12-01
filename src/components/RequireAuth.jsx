/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useSyncExternalStore } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { getToken, logAuthRedirect, subscribeAuth } from '../api/client'
import { buildLoginPath } from '../utils/safeNext'

// Route guard for the website's account-only pages (WebShell.jsx). Without a
// session - no token, or one the server rejected (api/client.js clears it) - it sends the visitor to the
// website's sign-in page with ?next=<this page + query>, and LoginPage
// brings them back after signing in.
//
// It re-checks whenever the session changes (sign-out here or in another
// tab, a rejected token), so an open page never sits on a dead session. Website only:
// the native app build never mounts WebShell, so none of this runs in the
// app (where the player is already signed in).
export default function RequireAuth({ children }) {
  const token = useSyncExternalStore(subscribeAuth, getToken, () => null)
  const location = useLocation()
  // A stored token is enough here: its clock says nothing about whether the
  // server still accepts it (a phone offline for days is still signed in).
  // A token the server rejects is cleared by api/client.js, which flips this.
  const usable = Boolean(token)

  useEffect(() => {
    if (!usable) logAuthRedirect('no session token', location.pathname)
  }, [usable, location.pathname])

  if (!usable) {
    return (
      <Navigate
        to={buildLoginPath(
          `${location.pathname}${location.search}${location.hash}`
        )}
        replace
      />
    )
  }
  return children
}
