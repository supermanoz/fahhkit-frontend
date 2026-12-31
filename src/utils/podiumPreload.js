// Warms everything the Top Players podium needs before it is opened: the list,
// the top-3 profiles (which hero each wears) and each hero's poster.
import { loadPodiumHero, PODIUM_MAX } from '../hooks/usePodiumHeroes'
import { prefetchTopIndividuals } from '../hooks/useIndividualLeaderboard'
import { pickPodiumAsset } from '../components/PodiumHero'
import { preloadPoster } from './posterCache'

// `visibleRows` drops the players the podium won't show (blocked ones).
export async function prefetchPodium({
  scope,
  userId,
  storeCatalog,
  visibleRows = (rows) => rows,
}) {
  try {
    const rows = await prefetchTopIndividuals(scope, userId)
    await Promise.all(
      visibleRows(rows)
        .slice(0, PODIUM_MAX)
        .map(async (row) => {
          const hero = await loadPodiumHero(row.userId, storeCatalog)
          if (!hero) return
          const asset = pickPodiumAsset(hero.heroName, hero.emoteName)
          await preloadPoster(asset?.posterLoadUrl)
        })
    )
  } catch {
    // Only a head start: opening the leaderboard loads (and reports) as usual.
  }
}
