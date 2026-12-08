import { getJson } from './client'

// Staff growth report (GrowthReportController, under /v1/moderator/** so the
// server limits it to ADMIN/MODERATOR). Dates are yyyy-MM-dd Kathmandu days.
// Every rate in the responses is a 0..1 ratio; null = not measurable yet.

function qs(params) {
  const q = Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')
  return q ? `?${q}` : ''
}

const base = '/v1/moderator/report/growth'

export const getGrowthOverview = (asOf) =>
  getJson(`${base}/overview${qs({ asOf })}`)
export const getGrowthActivity = (from, to) =>
  getJson(`${base}/activity${qs({ from, to })}`)
export const getGrowthRetention = (from, to) =>
  getJson(`${base}/retention${qs({ from, to })}`)
export const getGrowthAcquisition = (from, to) =>
  getJson(`${base}/acquisition${qs({ from, to })}`)
export const getGrowthGame = (from, to) =>
  getJson(`${base}/game${qs({ from, to })}`)
