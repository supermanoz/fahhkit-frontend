import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppActive } from './useAppActive'
import { pickHeroBubbleLine } from '../utils/heroBubble'

export const HERO_BUBBLE_FIRST_MS = 20000
export const HERO_BUBBLE_MIN_GAP_MS = 25000
export const HERO_BUBBLE_MAX_GAP_MS = 45000
export const HERO_BUBBLE_SHOW_MS = 3500

// The idle hero's speech bubble: `{ text, shownAt }` or null, plus `say` for a
// tap on the hero. The first one comes after HERO_BUBBLE_FIRST_MS of idle, then
// one every 25-45 s. Going busy or hiding the app drops it at once and starts
// the wait over.
export function useHeroBubble({ idle, name, level }) {
  const active = useAppActive() && idle
  const [bubble, setBubble] = useState(null)
  // Read when a bubble is due, so a profile refresh never restarts the timer.
  const who = useRef({ name, level })
  who.current = { name, level }
  const lastRef = useRef(null) // template, so it never repeats back to back
  const sayRef = useRef(null) // set only while idle

  useEffect(() => {
    if (!active) return undefined
    let timer
    let showing = false
    // `after`: how long after this bubble appears the next one is due.
    const show = (after) => {
      const line = pickHeroBubbleLine({ ...who.current, last: lastRef.current })
      lastRef.current = line.template
      showing = true
      setBubble({ text: line.text, shownAt: Date.now() })
      timer = setTimeout(() => {
        showing = false
        setBubble(null)
        const spread = HERO_BUBBLE_MAX_GAP_MS - HERO_BUBBLE_MIN_GAP_MS
        const gap = HERO_BUBBLE_MIN_GAP_MS + Math.random() * spread
        timer = setTimeout(
          show,
          after == null ? gap : after - HERO_BUBBLE_SHOW_MS
        )
      }, HERO_BUBBLE_SHOW_MS)
    }
    timer = setTimeout(show, HERO_BUBBLE_FIRST_MS)
    sayRef.current = () => {
      if (showing) return
      clearTimeout(timer)
      // A tap restarts the idle wait.
      show(HERO_BUBBLE_FIRST_MS)
    }
    return () => {
      clearTimeout(timer)
      sayRef.current = null
      setBubble(null)
    }
  }, [active])

  const say = useCallback(() => sayRef.current?.(), [])
  return { bubble: active ? bubble : null, say }
}
