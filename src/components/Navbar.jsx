import { useEffect, useId, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { FaChevronDown, FaUserCircle } from 'react-icons/fa'
import {
  canManageEvents,
  clearSession,
  isAdmin,
  resolveFileUrl,
} from '../api/client'
import { googleSignOut } from '../utils/googleSession'
import { useCurrentUser, useVerifiedUser } from '../hooks/useCurrentUser'
import { useCoinsSession } from '../state/coins'
import { formatCoins } from '../utils/format'
import { AvatarWithBorder } from '../avatarBorders'
import ThemeToggle from './ThemeToggle'
import CoinStack from './CoinStack'
import './Navbar.css'
import { playerNameOf } from '../utils/playerName'

function navLinkClass({ isActive }) {
  return `navbar-link${isActive ? ' is-active' : ''}`
}

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [adminMenuOpen, setAdminMenuOpen] = useState(false)
  const { user, isAuthed } = useCurrentUser()
  // Staff menu items follow the SERVER's answer only (never the cached copy
  // in localStorage): hidden until confirmed, and while offline.
  const { user: verifiedUser } = useVerifiedUser()
  const navigate = useNavigate()
  const location = useLocation()
  const userMenuRef = useRef(null)
  const adminMenuRef = useRef(null)
  const menuPanelRef = useRef(null)
  const toggleRef = useRef(null)
  // Stable id (not a hardcoded string) so two Navbar instances - unlikely,
  // but React.StrictMode in dev double-mounts everything once - never
  // collide on the same aria-controls target.
  const menuId = useId()

  // Fahhcoin balance for the pill next to the profile menu - same
  // /v1/territory/profile the game's own HUD reads, so it's never a second
  // source of truth.
  const balance = useCoinsSession(isAuthed ? user?.id : null)

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8)
    }
    onScroll()
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!userMenuOpen) return
    function onClickOutside(e) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [userMenuOpen])

  useEffect(() => {
    if (!adminMenuOpen) return
    function onClickOutside(e) {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target)) {
        setAdminMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [adminMenuOpen])

  // The mobile drawer itself (distinct from the two dropdowns above, which
  // already had their own outside-click handling) - tapping anywhere that
  // isn't the panel or the hamburger that opened it closes it.
  useEffect(() => {
    if (!open) return undefined
    function onClickOutside(e) {
      if (
        menuPanelRef.current &&
        !menuPanelRef.current.contains(e.target) &&
        !toggleRef.current?.contains(e.target)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  // Covers programmatic navigation too (handleSignOut's navigate('/'), the
  // admin/user dropdown links' own onClick={close}) - every Link inside the
  // drawer already calls close() on click, this is the belt-and-suspenders
  // case for anything that changes the route without going through one.
  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  // The drawer covers the full viewport height while open (see .navbar-links
  // under the mobile media query) - without this the page keeps scrolling
  // underneath it, which both looks broken and lets a touch drag scroll the
  // background through a translucent-looking gap at the panel's edges.
  useEffect(() => {
    if (!open) return undefined
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [open])

  function close() {
    setOpen(false)
    setUserMenuOpen(false)
    setAdminMenuOpen(false)
  }

  function handleSignOut() {
    clearSession('manual logout (website menu)')
    googleSignOut()
    close()
    navigate('/')
  }

  // Everything gated by isAdmin or canManageEvents keeps the exact same
  // permission it already had - this only moves Moderators/Game Mechanics/
  // Fraud Flags off the main row into their own "Admin" group so the main
  // row doesn't wrap. The trigger itself only shows for someone who can
  // reach at least one of the three.
  const hasAdminAccess = isAdmin(verifiedUser) || canManageEvents(verifiedUser)

  return (
    <header className={`navbar ${scrolled ? 'scrolled' : ''}`}>
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand" onClick={close}>
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="FahhKit"
            className="navbar-logo"
          />
          <span className="navbar-brand-text">Fahh Kit</span>
        </Link>

        <div className="navbar-actions">
          {isAuthed && balance != null && (
            <span className="navbar-balance-pill navbar-balance-pill-topbar">
              <CoinStack tier={0} size={18} />
              {formatCoins(balance)}
            </span>
          )}
          <button
            ref={toggleRef}
            type="button"
            className={`navbar-toggle ${open ? 'open' : ''}`}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((v) => !v)}
          >
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <span aria-hidden="true" />
          </button>
        </div>

        <nav
          id={menuId}
          ref={menuPanelRef}
          className={`navbar-links ${open ? 'open' : ''}`}
        >
          <div className="navbar-links-main">
            {isAdmin(verifiedUser) && (
              <NavLink
                to="/admin/dashboard"
                className={navLinkClass}
                onClick={close}
              >
                Dashboard
              </NavLink>
            )}
            <NavLink
              to="/run-conquest"
              className={navLinkClass}
              onClick={close}
            >
              Run Conquest
            </NavLink>
            <NavLink to="/events" className={navLinkClass} onClick={close}>
              Events
            </NavLink>
            <NavLink to="/shop" className={navLinkClass} onClick={close}>
              Shop
            </NavLink>
            {canManageEvents(verifiedUser) && (
              <NavLink to="/athletes" className={navLinkClass} onClick={close}>
                Athletes
              </NavLink>
            )}
            <NavLink to="/contact" className={navLinkClass} onClick={close}>
              Contact
            </NavLink>

            {hasAdminAccess && (
              <div className="navbar-admin-menu" ref={adminMenuRef}>
                <button
                  type="button"
                  className={`navbar-link navbar-admin-trigger ${adminMenuOpen ? 'is-open' : ''}`}
                  onClick={() => setAdminMenuOpen((v) => !v)}
                  aria-haspopup="true"
                  aria-expanded={adminMenuOpen}
                >
                  Admin
                  <FaChevronDown className="navbar-admin-caret" />
                </button>
                {adminMenuOpen && (
                  <div className="navbar-admin-dropdown">
                    {isAdmin(verifiedUser) && (
                      <Link to="/admin/moderators" onClick={close}>
                        Moderators
                      </Link>
                    )}
                    {isAdmin(verifiedUser) && (
                      <Link to="/admin/game-mechanics" onClick={close}>
                        Game Mechanics
                      </Link>
                    )}
                    {canManageEvents(verifiedUser) && (
                      <Link to="/admin/fraud-flags" onClick={close}>
                        Fraud Flags
                      </Link>
                    )}
                    {canManageEvents(verifiedUser) && (
                      <Link to="/admin/reports" onClick={close}>
                        Reports
                      </Link>
                    )}
                    {canManageEvents(verifiedUser) && (
                      <Link to="/admin/raid-manager" onClick={close}>
                        Raid Manager
                      </Link>
                    )}
                    {canManageEvents(verifiedUser) && (
                      <Link to="/admin/growth" onClick={close}>
                        Growth
                      </Link>
                    )}
                    {canManageEvents(verifiedUser) && (
                      <Link to="/admin/sponsor-report" onClick={close}>
                        Sponsor Report
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="navbar-links-side">
            {isAuthed && balance != null && (
              <span className="navbar-balance-pill">
                <CoinStack tier={0} size={18} />
                {formatCoins(balance)}
              </span>
            )}

            {isAuthed ? (
              <div className="navbar-user-menu" ref={userMenuRef}>
                <button
                  type="button"
                  className="navbar-user-trigger"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  aria-haspopup="true"
                  aria-expanded={userMenuOpen}
                >
                  {user ? (
                    <AvatarWithBorder
                      mine
                      size={22}
                      src={resolveFileUrl(user.profilePictureUrl)}
                      name={playerNameOf(user)}
                      animated
                      className="navbar-user-photo"
                      wrapClassName="navbar-user-avatar"
                    />
                  ) : (
                    <FaUserCircle className="navbar-user-icon" />
                  )}
                  {playerNameOf(user)}
                  <FaChevronDown className="navbar-user-caret" />
                </button>
                {userMenuOpen && (
                  <div className="navbar-user-dropdown">
                    {/* TEMP — My Runs/Track a Run nav links removed for now; routes and
                        LiveEventRunPrompt are untouched, restore when ready to relaunch */}
                    {user?.userType === 'ATHLETE' && (
                      <Link to="/history" onClick={close}>
                        History
                      </Link>
                    )}
                    <Link to="/profile/edit" onClick={close}>
                      Edit Profile
                    </Link>
                    <button type="button" onClick={handleSignOut}>
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to="/login" className="btn btn-outline" onClick={close}>
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="btn btn-primary"
                  onClick={close}
                >
                  Sign Up
                </Link>
              </>
            )}
            <ThemeToggle />
          </div>
        </nav>
      </div>
    </header>
  )
}
