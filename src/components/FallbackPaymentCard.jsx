import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { INSTAGRAM_URL } from '../constants/social'
import { openExternal } from '../utils/externalLink'
import './FallbackPaymentCard.css'

const QR_SRC = `${import.meta.env.BASE_URL}images/fonepay-fallback-qr.png`
const QR_ALT = 'Fonepay QR code to pay Cafe Bizarre'

// Web only: the caller must not render this in the native apps (store rules
// forbid payment instructions and links outside in-app purchase).
export default function FallbackPaymentCard() {
  const [zoomed, setZoomed] = useState(false)

  useEffect(() => {
    if (!zoomed) return
    const onKey = (e) => e.key === 'Escape' && setZoomed(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoomed])

  return (
    <section className="fallback-pay glass-card" data-testid="fallback-pay">
      <h2>Official payment not working?</h2>
      <p>
        Use the official Khalti registration above first. Only if it fails, scan
        this QR, pay the event fee, and send the payment screenshot to our
        official Instagram page with your game nickname and the event name.
      </p>
      <a
        className="btn btn-outline btn-block"
        href={INSTAGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => openExternal(INSTAGRAM_URL, e, { app: true })}
      >
        Open our Instagram
      </a>
      <button
        type="button"
        className="fallback-pay-qr"
        aria-label="Enlarge the payment QR code"
        onClick={() => setZoomed(true)}
      >
        <img src={QR_SRC} alt={QR_ALT} width="220" height="220" />
      </button>
      <small>Cafe Bizarre</small>
      {zoomed &&
        createPortal(
          <div
            className="fallback-pay-zoom"
            role="dialog"
            aria-modal="true"
            aria-label="Payment QR code"
            onClick={() => setZoomed(false)}
          >
            <img src={QR_SRC} alt={QR_ALT} />
            <button type="button" className="btn btn-outline" autoFocus>
              Close
            </button>
          </div>,
          document.body
        )}
    </section>
  )
}
