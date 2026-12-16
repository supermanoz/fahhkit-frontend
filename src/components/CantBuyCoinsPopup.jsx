/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import { GameActions, GameModal } from '../game/ui/GameModal'
import GameButton from './ui/GameButton'
import RedeemFooter from './RedeemFooter'

// What every "buy Fahhcoin" tap (HUD coin +, Get more, "Get Fahhcoin" on a
// short purchase, ...) shows in the Android / iOS apps instead of a shop.
// Deliberately says nothing about where coins can be bought, shows no price
// and links nowhere. "Redeem code" swaps to the code field.
export const CANT_BUY_COPY = Object.freeze({
  title: "Can't buy Fahhcoins",
  body: "Fahhcoin purchases aren't available in this app.",
  redeem: 'Redeem code',
  ok: 'OK',
})

export default function CantBuyCoinsPopup({ open, onClose }) {
  const [redeeming, setRedeeming] = useState(false)
  useEffect(() => {
    if (open) setRedeeming(false)
  }, [open])
  return (
    <GameModal
      open={open}
      onClose={onClose}
      tone="warning"
      title={CANT_BUY_COPY.title}
    >
      <p className="club-confirm-text" data-testid="cant-buy-body">
        {CANT_BUY_COPY.body}
      </p>
      {redeeming && <RedeemFooter startOpen />}
      <GameActions>
        {!redeeming && (
          <GameButton
            variant="gold"
            data-testid="cant-buy-redeem"
            onClick={() => setRedeeming(true)}
          >
            {CANT_BUY_COPY.redeem}
          </GameButton>
        )}
        <GameButton
          variant="neutral"
          data-testid="cant-buy-ok"
          onClick={onClose}
        >
          {CANT_BUY_COPY.ok}
        </GameButton>
      </GameActions>
    </GameModal>
  )
}
