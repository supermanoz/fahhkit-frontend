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
import { IconCheck, IconChevronRight, IconEdit } from './GameIcons'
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
  const [pickError, setPickError] = useState(false)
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
    setPickError(false)
  }

  function openPicker() {
    if (!busy) inputRef.current?.click()
  }

  function onPick(e) {
    const picked = e.target.files?.[0] ?? null
    // Same file twice should still fire onChange.
    e.target.value = ''
    if (!picked) return
    const problem = emblemFileProblem(picked)
    setError(problem ? PICK_ERROR : null)
    setPickError(Boolean(problem))
    setFile(problem ? null : picked)
  }

  async function upload() {
    const problem = emblemFileProblem(file)
    if (problem) {
      setError(PICK_ERROR)
      setPickError(true)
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
      // Keep the chosen file so they can retry.
      setError(emblemErrorText(err))
      setPickError(false)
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
          <input
            ref={inputRef}
            type="file"
            accept={EMBLEM_ACCEPT}
            className="club-emblem-input"
            aria-label="Choose emblem image"
            data-testid="emblem-input"
            onChange={onPick}
            disabled={busy}
            style={{ display: 'none' }}
            tabIndex={-1}
          />
          {file && preview ? (
            <>
              <div className="club-emblem-compare">
                <div className="club-emblem-col">
                  <ClubBadge
                    name={club.name}
                    clubId={club.id}
                    emblemUrl={club.emblemUrl}
                    size={56}
                  />
                  <span className="club-emblem-cap">Current</span>
                </div>
                <IconChevronRight
                  className="club-emblem-arrow"
                  aria-hidden="true"
                />
                <div className="club-emblem-col">
                  <span className="club-emblem-new">
                    <img
                      src={preview}
                      alt="New emblem preview"
                      data-testid="emblem-preview"
                    />
                    <span className="club-emblem-tick" aria-hidden="true">
                      <IconCheck />
                    </span>
                  </span>
                  <span className="club-emblem-cap is-new">New</span>
                </div>
              </div>
              <div className="club-emblem-chip">
                <span className="club-emblem-chip-info">
                  <span className="club-emblem-chip-name">{file.name}</span>
                  <span className="club-emblem-chip-size">
                    {formatBytes(file.size)}
                  </span>
                </span>
                <button
                  type="button"
                  className="club-emblem-change"
                  onClick={openPicker}
                  disabled={busy}
                >
                  Change
                </button>
              </div>
              {!error && (
                <p className="club-emblem-ok">
                  Looks good. Tap Upload to set it.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="club-emblem-current">
                <ClubBadge
                  name={club.name}
                  clubId={club.id}
                  emblemUrl={club.emblemUrl}
                  size={96}
                />
                <span className="club-emblem-cap">Current emblem</span>
              </div>
              <button
                type="button"
                className={`club-emblem-drop${pickError ? ' is-error' : ''}`}
                onClick={openPicker}
                disabled={busy}
                data-testid="emblem-drop"
              >
                <span className="club-emblem-drop-icon" aria-hidden="true">
                  <IconUpload />
                </span>
                <span className="club-emblem-drop-title">Choose an image</span>
                <span className="club-emblem-hint">
                  PNG, WebP or JPG · up to 3 MB
                </span>
                {pickError && error && (
                  <span
                    className="club-emblem-drop-error"
                    role="alert"
                    data-testid="emblem-error"
                  >
                    {error}
                  </span>
                )}
              </button>
            </>
          )}
          {error && !(pickError && !file) && (
            <p
              className="club-emblem-error"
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
              loading={busy}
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

const PICK_ERROR = 'Use a PNG, WebP or JPG under 3 MB'

function formatBytes(n) {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(n / 1024))} KB`
}

function IconUpload() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none">
      <path
        d="M12 18V7M12 7l-4.5 4.5M12 7l4.5 4.5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
