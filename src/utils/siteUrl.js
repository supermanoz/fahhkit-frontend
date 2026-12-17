import { openExternal } from './externalLink'
import { isNative } from './geo'

// The public website's own origin - where /shop (ShopPage.jsx) and
// /payment-status live, same React app as /game, just different routes.
//
// On the web this is ALWAYS window.location.origin, so every deployment
// links to itself (netlify -> netlify/shop, vercel -> vercel/shop,
// localhost -> localhost/shop). VITE_SITE_URL is deliberately NOT consulted
// there: .env.production bakes it into the web build too, which used to send
// the netlify site's coin button to vercel.
//
// Inside the native Android/iOS shell window.location.origin is wherever
// Capacitor's WebView serves the bundled dist-app/ from (never a real public
// URL), so there - and only there - VITE_SITE_URL is used, falling back to
// NATIVE_FALLBACK_SITE_URL when a native build was made without it.
const NATIVE_FALLBACK_SITE_URL = 'https://fahhkit.netlify.app'

// Pure resolver, split out so every case can be tested with simulated
// origins (e2e/site-url.spec.js).
export function resolveSiteBaseUrl({ native, origin, configured }) {
  const base = native ? configured || NATIVE_FALLBACK_SITE_URL : origin
  return base.replace(/\/+$/, '')
}

export function getSiteBaseUrl() {
  return resolveSiteBaseUrl({
    native: isNative,
    origin: window.location.origin,
    configured: import.meta.env.VITE_SITE_URL,
  })
}

// Full URL for a website page: getSiteUrl('/profile/edit'). The ONE helper
// every "open the website" button/link goes through (never hardcode a host).
export function getSiteUrl(path = '') {
  const clean = path ? `/${String(path).replace(/^\/+/, '')}` : ''
  return `${getSiteBaseUrl()}${clean}`
}

// Account recovery lives ONLY on the website (never inside the game/app): the
// ONE constant for its page. The site's /forgot-password page is where the
// reset email is requested; its email links to /update-password.
export const FORGOT_PASSWORD_PATH = '/forgot-password'
export const getForgotPasswordUrl = () => getSiteUrl(FORGOT_PASSWORD_PATH)

// Apple App Store Review Guideline 3.1.1: the native apps never link out to a
// Fahhcoin purchase flow - see config/purchases.js canBuyCoins().

// Opens the website's Fahhcoin shop, preselected to `pack` (the bundle's
// fahhcoinAmount - ShopPage.jsx reads this back off ?pack= to highlight the
// matching card). Never inside the game's own WebView: a new tab on the
// web (so the running game/map state in the current tab is never torn
// down), the system/Custom-Tabs browser via @capacitor/browser natively
// (Capacitor's WebView doesn't handle window.open reliably either - same
// reasoning as utils/externalLink.js's openExternal). Web only: the
// caller checks canBuyCoins() (config/purchases.js).
export function openShopPack(fahhcoinAmount) {
  return openExternal(
    getSiteUrl(`/shop?pack=${encodeURIComponent(fahhcoinAmount)}`)
  )
}
