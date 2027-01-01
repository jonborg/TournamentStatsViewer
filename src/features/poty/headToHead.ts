import type { PotyStats } from '../../shared/api.js'

const PAGE_SIZE = 10

export function getPlayerHeadToHeads(
  playerId: string,
  headToHeads: PotyStats['headToHeads'],
) {
  return headToHeads.flatMap((matchup) => {
    if (matchup.playerOneId === playerId) {
      return [{
        opponentId: matchup.playerTwoId,
        opponent: matchup.playerTwo,
        playerWins: matchup.playerOneWins,
        opponentWins: matchup.playerTwoWins,
      }]
    }
    if (matchup.playerTwoId === playerId) {
      return [{
        opponentId: matchup.playerOneId,
        opponent: matchup.playerOne,
        playerWins: matchup.playerTwoWins,
        opponentWins: matchup.playerOneWins,
      }]
    }
    return []
  })
}

export function paginateHeadToHeads<T>(items: T[], requestedPage: number) {
  const pageCount = Math.ceil(items.length / PAGE_SIZE)
  const page = Math.max(0, Math.min(requestedPage, Math.max(pageCount - 1, 0)))
  return {
    items: items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    page,
    pageCount,
  }
}
