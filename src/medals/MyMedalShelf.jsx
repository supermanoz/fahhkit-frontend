import { useState } from 'react'
import MedalShelf from './MedalShelf'
import MedalPicker from './MedalPicker'
import { useMyMedals } from './medalStore'

// My shelf: showcased medals + Manage medals (when I own any).
export default function MyMedalShelf() {
  const { owned, shown } = useMyMedals()
  const [managing, setManaging] = useState(false)
  if (!owned.length) return null
  return (
    <>
      <MedalShelf medals={shown} onManage={() => setManaging(true)} />
      {managing && (
        <MedalPicker
          owned={owned}
          shown={shown}
          onClose={() => setManaging(false)}
        />
      )}
    </>
  )
}
