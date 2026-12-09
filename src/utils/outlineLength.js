const M_PER_DEG = 111_320 // metres per degree of latitude (and of longitude at the equator)

// Projects a ring ([{lat,lng}], open or closed) to local metres with an
// equirectangular scale at the ring's centroid latitude. -> null if unusable.
function project(points) {
  if (!Array.isArray(points)) return null
  const ring = points.filter(
    (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
  )
  const first = ring[0]
  const last = ring[ring.length - 1]
  // A closed ring repeats its first point: drop it so the centroid is unbiased.
  if (ring.length > 1 && first.lat === last.lat && first.lng === last.lng) {
    ring.pop()
  }
  if (ring.length < 3) return null
  const latC = ring.reduce((s, p) => s + p.lat, 0) / ring.length
  const kx = M_PER_DEG * Math.cos((latC * Math.PI) / 180)
  return ring.map((p) => ({ x: p.lng * kx, y: p.lat * M_PER_DEG }))
}

// Length in metres of a parcel's outer ring. A rough estimate of the loop a
// player would have to run, not a survey figure. -> null when unusable.
export function outlineLengthMeters(points) {
  const r = project(points)
  if (!r) return null
  let total = 0
  for (let i = 0; i < r.length; i += 1) {
    const a = r[i]
    const b = r[(i + 1) % r.length] // closes the ring
    total += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return total > 0 ? total : null
}

// Area in m2 of the outer ring (shoelace, same scaling). -> null when unusable.
export function outlineAreaSqMeters(points) {
  const r = project(points)
  if (!r) return null
  let twice = 0
  for (let i = 0; i < r.length; i += 1) {
    const a = r[i]
    const b = r[(i + 1) % r.length]
    twice += a.x * b.y - b.x * a.y
  }
  const area = Math.abs(twice) / 2
  return area > 0 ? area : null
}
