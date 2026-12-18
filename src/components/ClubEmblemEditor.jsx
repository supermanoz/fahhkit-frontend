/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { uploadClubEmblem } from '../api/club'
import { GameActions, GameModal } from '../game/ui/GameModal'
import { rememberClubEmblem } from '../state/clubEmblems'
import {
  EMBLEM_ACCEPT,
  emblemErrorText,
  emblemFileProblem,
} from '../utils/clubEmblem'
import ClubBadge from './ClubBadge'
import { IconEdit } from './GameIcons'
import GameButton from './ui/GameButton'

// "Emblem" button + picker for a club's captain / vice-captain. Members get
// nothing (canEdit false renders null; the server enforces it too).
//   club          { id, name, emblemUrl }
//   canEdit       leader or co-leader
//   onUploaded    (updatedClub) -> the caller puts it in its club state
export default function ClubEmblemEditor({ club, canEdit, onUploaded }) {
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!file) {
      setPreview(null)
      return undefined
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  if (!canEdit || !club) return null

  function close() {
    if (busy) return
    setOpen(false)
    setFile(null)
    setError(null)
  }

  function onPick(e) {
    const picked = e.target.files?.[0] ?? null
    const problem = picked ? emblemFileProblem(picked) : null
    setError(problem)
    setFile(problem ? null : picked)
  }

  async function upload() {
    const problem = emblemFileProblem(file)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await uploadClubEmblem(club.id, file)
      rememberClubEmblem(
        {
          clubId: club.id,
          name: updated?.name ?? club.name,
          emblemUrl: updated?.emblemUrl,
        },
        true
      )
      onUploaded?.(updated)
      setBusy(false)
      setOpen(false)
      setFile(null)
    } catch (err) {
      setError(emblemErrorText(err))
      setBusy(false)
    }
  }

  return (
    <>
      <GameButton
        variant="neutral"
        size="sm"
        className="club-emblem-btn"
        onClick={() => setOpen(true)}
        aria-label="Change club emblem"
      >
        <IconEdit /> Emblem
      </GameButton>
      <GameModal open={open} onClose={close} title="Club emblem">
        <div className="club-emblem-editor" data-testid="club-emblem-editor">
          <div className="club-emblem-preview">
            {preview ? (
              <img
                className="club-badge club-emblem"
                src={preview}
                width={96}
                height={96 * 1.12}
                alt="New emblem preview"
                data-testid="emblem-preview"
              />
            ) : (
              <ClubBadge
                name={club.name}
                clubId={club.id}
                emblemUrl={club.emblemUrl}
                size={96}
              />
            )}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={EMBLEM_ACCEPT}
            className="club-emblem-input"
            aria-label="Choose emblem image"
            data-testid="emblem-input"
            onChange={onPick}
            disabled={busy}
          />
          <p className="club-emblem-hint">PNG, WebP or JPG, up to 3 MB.</p>
          {error && (
            <p
              className="game-controls-hint game-controls-hint-error"
              role="alert"
              data-testid="emblem-error"
            >
              {error}
            </p>
          )}
          <GameActions>
            <GameButton variant="neutral" onClick={close} disabled={busy}>
              Cancel
            </GameButton>
            <GameButton
              onClick={upload}
              disabled={!file || busy}
              data-testid="emblem-upload"
            >
              {busy ? 'Uploading…' : 'Upload'}
            </GameButton>
          </GameActions>
        </div>
      </GameModal>
    </>
  )
}
