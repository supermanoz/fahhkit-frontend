import { UPLOAD_MAX_BYTES, compressImage, loadBitmap } from './imageCompress'

// Image uploads that must keep their transparency (club emblems, boss
// portraits). The general squeezer (imageCompress.js) re-encodes as JPEG, which
// paints transparent pixels white - so these never go through it, except a
// real JPEG, which has no alpha to lose.
//
//   png / webp, <= UPLOAD_MAX_BYTES   sent untouched
//   png / webp, larger                downscaled on a canvas (longest side
//                                     `maxEdge`, never upscaled), kept as PNG
//                                     with alpha; still over the limit ->
//                                     ImageTooLargeError, nothing is uploaded
//   jpg (anything else)               may still be recompressed
export const EMBLEM_MAX_EDGE = 512
export const BOSS_PORTRAIT_MAX_EDGE = 768
export const IMAGE_TOO_LARGE =
  'Image is too large, use a smaller or simpler image'

export class ImageTooLargeError extends Error {
  constructor() {
    super(IMAGE_TOO_LARGE)
    this.name = 'ImageTooLargeError'
  }
}

const KEEPS_ALPHA = new Set(['image/png', 'image/webp'])

async function canvasToPng(source, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  // No background fill: the alpha channel stays as it is.
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

// -> the File to upload, or throws ImageTooLargeError. `decode`, `toPng` and
// `recompress` are the browser-bound steps (injectable for tests).
export async function prepareAlphaImage(
  file,
  {
    maxEdge,
    limit = UPLOAD_MAX_BYTES,
    decode = loadBitmap,
    toPng = canvasToPng,
    recompress = compressImage,
  } = {}
) {
  if (!(file instanceof File) || !file.type.startsWith('image/')) return file

  if (!KEEPS_ALPHA.has(file.type)) {
    const out = await recompress(file, limit)
    if (out.size > limit) throw new ImageTooLargeError()
    return out
  }

  if (file.size <= limit) return file

  let source
  try {
    source = await decode(file)
  } catch {
    throw new ImageTooLargeError()
  }
  let blob
  try {
    blob = await toPng(source, maxEdge)
  } finally {
    source?.close?.()
  }
  if (!blob || blob.size > limit) throw new ImageTooLargeError()
  const base = file.name.replace(/\.[^.]+$/, '') || 'image'
  return new File([blob], `${base}.png`, { type: 'image/png' })
}
