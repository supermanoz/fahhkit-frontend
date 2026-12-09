// What the redeem field accepts: A-Z 0-9 and dash, upper-cased, no spaces.
export function cleanRedeemCode(raw) {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
}
