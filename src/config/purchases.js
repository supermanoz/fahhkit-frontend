import { isNative } from '../utils/geo'

// App Store guideline 3.1.1 / Play payments: the Android and iOS apps do not
// sell Fahhcoin at all - no bundle prices, no Buy buttons, no link out to a
// payment page. Only the web version does. A function (not a constant) so
// tests can flip the platform.
export function canBuyCoins() {
  return !isNative
}
