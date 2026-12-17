/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useRef, useState } from 'react'
import {
  ApiError,
  isNetworkError,
  postForm,
  resolveFileUrl,
} from '../api/client'
import { AvatarWithBorder } from '../avatarBorders'
import { getDisplayName } from '../utils/playerName'
import { IconLock } from './GameIcons'
import { SettingsCard } from './SettingsParts'

// The border art overflows the avatar box by ~1/3 each side; the column below
// reserves that room so the ring never sits on the text.
const AVATAR = 72
const MAX_BYTES = 8 * 1024 * 1024

// Settings > Personal information: the same POST /v1/user/upload-profile-picture
// the website's Edit Profile uses. `onUserUpdated(user)` swaps the server's
// updated user into the shared cache (GamePage's replaceUser).
export default function ProfilePhotoCard({ user, onUserUpdated, toast }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  if (!user?.id) return null

  async function onPicked(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.push('Please choose an image', { type: 'error', duration: 2500 })
      return
    }
    if (file.size > MAX_BYTES) {
      toast.push('That photo is too large (max 8 MB)', {
        type: 'error',
        duration: 3000,
      })
      return
    }
    setUploading(true)
    const formData = new FormData()
    formData.append('id', user.id)
    formData.append('file', file)
    try {
      const updated = await postForm(
        '/v1/user/upload-profile-picture',
        formData
      )
      onUserUpdated?.(updated)
      toast.push('Profile picture updated', { type: 'success', duration: 2000 })
    } catch (err) {
      toast.push(
        isNetworkError(err)
          ? 'No connection. Check your internet and try again.'
          : err instanceof ApiError && err.message
            ? err.message
            : "Couldn't upload your photo. Please try again.",
        { type: 'error', duration: 3000 }
      )
    } finally {
      setUploading(false)
    }
  }

  const nickname = getDisplayName(user, '?')
  const email = typeof user.email === 'string' ? user.email.trim() : ''
  const emailHidden = !email || /@privaterelay\.appleid\.com$/i.test(email)

  return (
    <SettingsCard id="photo" title="Personal information">
      <div className="set-person">
        <div className="set-person-avatar">
          <AvatarWithBorder
            mine
            size={AVATAR}
            src={resolveFileUrl(user.profilePictureUrl)}
            name={nickname}
          />
          <button
            type="button"
            className="set-person-camera"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            aria-label="Change profile photo"
            data-testid="change-photo-btn"
          >
            {uploading ? (
              <span className="set-person-camera-wait" aria-hidden="true" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" />
                <circle cx="12" cy="13" r="3.2" />
              </svg>
            )}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            hidden
            data-testid="photo-input"
            onChange={onPicked}
          />
        </div>
        <div className="set-person-fields">
          <div className="set-person-label">Nickname</div>
          <div className="set-person-nick" title={nickname}>
            {nickname}
          </div>
          <hr className="set-person-rule" />
          <div className="set-person-label">Email</div>
          {emailHidden ? (
            <div className="set-person-email is-hidden">Hidden by Apple</div>
          ) : (
            <div className="set-person-email" title={email}>
              <span className="set-person-email-text">{email}</span>
              <IconLock
                width={14}
                height={14}
                className="set-person-lock"
                aria-label="Locked"
              />
            </div>
          )}
          <div className="set-person-help">
            Used to sign in. Only you can see it.
          </div>
        </div>
      </div>
    </SettingsCard>
  )
}
