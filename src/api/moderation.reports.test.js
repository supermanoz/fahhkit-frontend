import { beforeEach, describe, expect, it, vi } from 'vitest'

const getJson = vi.fn()
const postJson = vi.fn()
vi.mock('./client', () => ({
  getJson: (...a) => getJson(...a),
  postJson: (...a) => postJson(...a),
}))

import {
  findContentReports,
  resolveContentReport,
  restoreReportedClub,
} from './moderation'
import { REPORT_TARGETS, reportContent } from './ugc'

beforeEach(() => vi.clearAllMocks())

describe('content report API', () => {
  it('lists open reports from page 0 by default, never from a cache', () => {
    findContentReports()
    expect(getJson).toHaveBeenCalledWith(
      '/v1/moderator/report?status=OPEN&page=0&size=20',
      { fresh: true }
    )
  })

  it('passes the status and page through', () => {
    findContentReports('ALL', 2, 5)
    expect(getJson.mock.calls[0][0]).toBe(
      '/v1/moderator/report?status=ALL&page=2&size=5'
    )
  })

  it('resolves with the action and a trimmed note', () => {
    resolveContentReport('r 1', 'WARN', '  be nice  ')
    expect(postJson).toHaveBeenCalledWith(
      '/v1/moderator/report/r%201/resolve',
      { action: 'WARN', note: 'be nice' }
    )
  })

  it('restores a club', () => {
    restoreReportedClub('c1', '')
    expect(postJson).toHaveBeenCalledWith(
      '/v1/moderator/report/club/c1/restore',
      { note: undefined }
    )
  })
})

describe('report sender target types', () => {
  it('uses only the server enum', () => {
    expect(Object.values(REPORT_TARGETS).sort()).toEqual([
      'CHAT_MESSAGE',
      'CLUB',
      'CLUB_EMBLEM',
      'NICKNAME',
      'PROFILE_PHOTO',
      'USER',
    ])
  })

  it('sends PHOTO as PROFILE_PHOTO', () => {
    reportContent({ targetType: 'PHOTO', targetId: 1, reason: 'SPAM' })
    expect(postJson.mock.calls[0][1].targetType).toBe('PROFILE_PHOTO')
  })
})
