import {
  HERO_BUBBLE_EVENING_LINES,
  HERO_BUBBLE_LINES,
  HERO_BUBBLE_MAX_CHARS,
  HERO_BUBBLE_MORNING_LINES,
  HERO_BUBBLE_NAME_MAX_CHARS,
} from '../constants/heroBubbles'

function timeLines(hour) {
  if (hour >= 5 && hour < 11) return HERO_BUBBLE_MORNING_LINES
  if (hour >= 17 && hour < 22) return HERO_BUBBLE_EVENING_LINES
  return []
}

// Counted by code point, so an emoji is never split in half.
function shortName(name) {
  const chars = Array.from(name || '')
  if (chars.length <= HERO_BUBBLE_NAME_MAX_CHARS) return name
  const kept = chars.slice(0, HERO_BUBBLE_NAME_MAX_CHARS - 1).join('')
  return `${kept.trimEnd()}…`
}

// A random line for now, other than `last` (a template). Lines needing a name
// or level we don't have, or too long once filled in, are left out.
export function pickHeroBubbleLine({
  name,
  level,
  last = null,
  hour = new Date().getHours(),
  random = Math.random,
}) {
  const values = { name: shortName(name), level: level ? level + 1 : null }
  const lines = [...HERO_BUBBLE_LINES, ...timeLines(hour)]
    .filter((template) => template !== last)
    .map((template) => {
      let missing = false
      const text = template.replace(/\{(name|level)\}/g, (_, key) => {
        if (!values[key]) missing = true
        return values[key]
      })
      return missing || text.length > HERO_BUBBLE_MAX_CHARS
        ? null
        : { template, text }
    })
    .filter(Boolean)
  return lines[Math.floor(random() * lines.length)]
}
