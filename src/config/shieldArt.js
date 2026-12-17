import ajex from '../assets/shields/shield-ajex.png'
import srivatsa from '../assets/shields/shield-srivatsa.png'
import aegis from '../assets/shields/shield-aegis.png'

// The one registry of shield artwork. A new shield = ONE line here.
// Keys: the shield's display name (lowercase) or its store item id (string).
// Anything not listed keeps the built-in SVG shield (components/ShieldArt).
// All images are 256px wide transparent PNGs; w/h are their intrinsic size so
// the <img> reserves its space before it loads.
const ART = {
  'shield of ajex': { src: ajex, w: 256, h: 250 }, // blue check
  srivatsa: { src: srivatsa, w: 256, h: 250 }, // purple star
  aegis: { src: aegis, w: 256, h: 280 }, // gold crown
}

// `item` is a shield store item ({ id, name }); `displayName` is what
// shieldDisplayName(item) returns (the catalogue still sends "Small Shield").
export function getShieldArt(item, displayName) {
  const byName =
    ART[
      String(displayName || item?.name || '')
        .trim()
        .toLowerCase()
    ]
  return byName || ART[String(item?.id ?? '')] || null
}
