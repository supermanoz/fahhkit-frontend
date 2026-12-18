// Club emblem upload rules (the client check before POST /v1/club/{id}/upload-emblem).
export const EMBLEM_TYPES = ['image/png', 'image/webp', 'image/jpeg']
export const EMBLEM_ACCEPT = EMBLEM_TYPES.join(',')
export const EMBLEM_MAX_BYTES = 3 * 1024 * 1024

// null = fine, else the plain-words problem.
export function emblemFileProblem(file) {
  if (!file) return 'Pick an image first.'
  if (!EMBLEM_TYPES.includes(file.type)) {
    return 'The emblem must be a PNG, WebP or JPG image.'
  }
  if (file.size > EMBLEM_MAX_BYTES) {
    return 'That image is over 3 MB. Pick a smaller one.'
  }
  return null
}

// What the player reads for a failed upload.
export function emblemErrorText(err) {
  if (err?.errorCode === 'NOT_AUTHORIZED_TO_EDIT_EMBLEM') {
    return 'Only the captain or a vice-captain can change the club emblem.'
  }
  return err?.message || 'Could not upload the emblem. Try again.'
}
