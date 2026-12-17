import { postJson } from './client'
import { forgetMatching } from '../utils/requestCache'

// Redeem a promo / gift code (POST /v1/redeem/claim). Resolves
// { coins, balanceAfter }; rejects with an ApiError whose message is the
// backend's text (REDEEM_CODE_INVALID, _EXPIRED, _FULLY_REDEEMED,
// _ALREADY_REDEEMED) - shown to the player as is.
export function claimRedeemCode(code) {
  return postJson('/v1/redeem/claim', { code }).finally(() =>
    forgetMatching('store:')
  )
}
