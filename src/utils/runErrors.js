// Plain-language text for the backend's run error codes (RunErrorCode, in the
// error body as `errorCode`). The wording lives in utils/runResultMessages.js
// (the one mapping file); this keeps the single-string helper the outbox uses.
// The server's own `message` is never shown - an unknown code gets the generic
// line.
import { PERMANENT_UPLOAD_CODES, uploadErrorText } from './runResultMessages'

export function runErrorMessage(err) {
  return uploadErrorText(err)
}

// Codes where the run can never be accepted: retrying is pointless.
export const PERMANENT_RUN_CODES = PERMANENT_UPLOAD_CODES
