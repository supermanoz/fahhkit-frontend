// The 250-player scenario as the backend's JSON, built from the independent
// model: same field names and the same unrounded numbers as
// RaidLatestResponse / RaidLeaderboardResponse / RaidRewardsResponse.
import { judgeRuns, leaderboard, total } from './model'
import { buildScenario } from './scenario'

export function buildApi() {
  const scenario = buildScenario()
  const verdicts = judgeRuns(scenario, scenario.runs)
  const board = leaderboard(verdicts, scenario.targetScore)
  const score = total(verdicts)

  const top = board.map((r) => ({
    ...r,
    fullName: `Runner ${r.userId}`,
    nickname: null,
    profilePictureUrl: `/files/${r.userId}.jpg`,
  }))

  const reward = (o) => ({
    id: o.key,
    rewardType: o.type,
    amount: o.amount ?? 1,
    minContributionScore: o.min,
    isDefault: Boolean(o.isDefault),
    storeItemName: o.item ?? null,
  })
  const { automatic, choice } = scenario.rewards
  const rewards = {
    claimWindowHours: 24,
    rewards: automatic.map(reward),
    // RaidRewardGroupResponse names the group `id`, not `groupId`.
    choiceGroups: [
      {
        id: 'g1',
        label: choice.label,
        maxPicks: choice.maxPicks,
        options: choice.options.map(reward),
      },
    ],
  }
  const myChoices = (damage) => [
    {
      groupId: 'g1',
      label: choice.label,
      maxPicks: choice.maxPicks,
      claimDeadline: '2099-01-01T12:00:00',
      options: choice.options.filter((o) => damage >= o.min).map(reward),
    },
  ]
  return { scenario, verdicts, board, score, top, rewards, myChoices }
}
