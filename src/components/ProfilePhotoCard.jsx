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
import GameButton from './ui/GameButton'
import { SettingsCard } from './SettingsParts'

const MAX_BYTES = 8 * 1024 * 1024

// Settings > Profile picture: the same POST /v1/user/upload-profile-picture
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

  return (
    <SettingsCard id="photo" title="Profile picture">
      <div className="set-photo-row">
        <AvatarWithBorder
          mine
          size={64}
          src={resolveFileUrl(user.profilePictureUrl)}
          name={getDisplayName(user, '?')}
        />
        <div className="set-photo-actions">
          <GameButton
            variant="neutral"
            onClick={() => inputRef.current?.click()}
            loading={uploading}
            data-testid="change-photo-btn"
          >
            Change photo
          </GameButton>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            hidden
            data-testid="photo-input"
            onChange={onPicked}
          />
        </div>
      </div>
    </SettingsCard>
  )
}
