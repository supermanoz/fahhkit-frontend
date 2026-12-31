// Lines the hero says on the main map while idle (see hooks/useHeroBubble.js).
// {name} = the player's name, {level} = their next level. Keep them clean and
// at most HERO_BUBBLE_MAX_CHARS once filled in; longer ones are skipped.
export const HERO_BUBBLE_MAX_CHARS = 35
// Longer names are cut with an ellipsis, so every line still fits.
export const HERO_BUBBLE_NAME_MAX_CHARS = 15

export const HERO_BUBBLE_LINES = [
  'Ready when you are!',
  "Let's claim some land!",
  "Those legs won't run themselves",
  'Fresh territory awaits',
  'One run closer to Level {level}',
  'Stretch first, then conquer',
  'Rest day? Nah, just charging.',
  'Your move, {name}!',
  '{name}, the map is calling',
  "Let's go, {name}!",
]

export const HERO_BUBBLE_MORNING_LINES = [
  'Morning, {name}!',
  'Early runners get the land',
  'Sun is up. Shoes on?',
]

export const HERO_BUBBLE_EVENING_LINES = [
  'Evening lap, {name}?',
  'Sunset run sounds nice',
  'One loop before dinner?',
]
