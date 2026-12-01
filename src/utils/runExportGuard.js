import { getUser } from '../api/client'

// Only the owner may turn a run into an image (Save to Photos, Share,
// Transparent Route, ...). The backend already refuses GET /v1/run/{id} for
// someone else's run; this is the matching frontend guard so another player's
// run can never be rendered or exported even if a row reaches the share code.
export class RunExportForbiddenError extends Error {
  constructor() {
    super('You can only save or share your own runs.')
    this.name = 'RunExportForbiddenError'
  }
}

export function canExportRun(run, currentUserId = getUser()?.id) {
  if (!run || run.exportable === false) return false
  const owner = run.userId ?? run.ownerId ?? run.user?.id ?? null
  // Own-run endpoints carry no owner field: those runs are the player's own.
  if (owner == null) return true
  return Boolean(currentUserId) && owner === currentUserId
}

export function assertCanExportRun(run, currentUserId) {
  if (!canExportRun(run, currentUserId)) throw new RunExportForbiddenError()
}

// Props that make a drawn preview non-exportable by the usual gestures
// (screenshots can't be prevented and aren't).
export const NON_EXPORTABLE_PROPS = {
  draggable: false,
  onContextMenu: (e) => e.preventDefault(),
  onDragStart: (e) => e.preventDefault(),
  style: {
    userSelect: 'none',
    WebkitUserSelect: 'none',
    WebkitTouchCallout: 'none',
  },
}
