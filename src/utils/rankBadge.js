// className for the shared rank badge (components/RankBadge.css). Top 3 get
// a medal modifier; long numbers ("1,178") shrink to fit.
export function rankBadgeClass(rank, text = String(rank ?? '')) {
  const medal = rank === 1 || rank === 2 || rank === 3 ? ` rank-${rank}` : ''
  const size = text.length > 5 ? ' is-xlong' : text.length > 3 ? ' is-long' : ''
  return `rank-badge${medal}${size}`
}
