import { useEffect, useState } from 'react'
import { fallbackImageUrl } from '../utils/imageFallback'

// For CSS backgrounds, which fire no error event: probe the image off-screen
// and, if it fails under the Storj base, return the old-host address instead.
export function useFallbackUrl(url) {
  const [failed, setFailed] = useState(null)

  useEffect(() => {
    if (!fallbackImageUrl(url)) return
    const img = new Image()
    img.onerror = () => setFailed(url)
    img.src = url
    return () => {
      img.onerror = null
    }
  }, [url])

  return url && failed === url ? fallbackImageUrl(url) : url
}
