// Fetches and decodes a hero's poster (its first visible frame) once, and
// remembers that it did, so a podium that renders later shows it at once.
const ready = new Set() // loader
const pending = new Map() // loader -> Promise
const images = new Map() // loader -> Image, held so the decode isn't dropped

export function isPosterReady(loader) {
  return !loader || ready.has(loader)
}

// Never rejects: a failed poster just shows the usual way.
export function preloadPoster(loader) {
  if (isPosterReady(loader)) return Promise.resolve()
  if (pending.has(loader)) return pending.get(loader)
  const p = loader()
    .then((url) => {
      const img = new Image()
      images.set(loader, img)
      img.decoding = 'async'
      img.src = url
      return img.decode?.()
    })
    .then(
      () => {
        ready.add(loader)
      },
      () => {
        images.delete(loader)
      }
    )
    .finally(() => pending.delete(loader))
  pending.set(loader, p)
  return p
}

export function resetPosterCacheForTests() {
  ready.clear()
  pending.clear()
  images.clear()
}
