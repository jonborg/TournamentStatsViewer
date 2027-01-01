import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getPlayerHeadToHeads,
  paginateHeadToHeads,
} from '../src/features/poty/headToHead.js'

test("returns each player's H2H opponents with scores from that player's perspective", () => {
  const headToHeads = [
    {
      playerOneId: 'player-a',
      playerOne: 'A',
      playerTwoId: 'player-b',
      playerTwo: 'B',
      playerOneWins: 3,
      playerTwoWins: 1,
    },
    {
      playerOneId: 'player-c',
      playerOne: 'C',
      playerTwoId: 'player-a',
      playerTwo: 'A',
      playerOneWins: 2,
      playerTwoWins: 4,
    },
  ]

  assert.deepEqual(getPlayerHeadToHeads('player-a', headToHeads), [
    { opponentId: 'player-b', opponent: 'B', playerWins: 3, opponentWins: 1 },
    { opponentId: 'player-c', opponent: 'C', playerWins: 4, opponentWins: 2 },
  ])
})

test('paginates head-to-head results in groups of at most ten', () => {
  const items = Array.from({ length: 23 }, (_, index) => index)

  assert.deepEqual(paginateHeadToHeads(items, 0), {
    items: items.slice(0, 10),
    page: 0,
    pageCount: 3,
  })
  assert.deepEqual(paginateHeadToHeads(items, 1), {
    items: items.slice(10, 20),
    page: 1,
    pageCount: 3,
  })
  assert.deepEqual(paginateHeadToHeads(items, 2), {
    items: items.slice(20),
    page: 2,
    pageCount: 3,
  })
})

test('clamps a stale page when the H2H list shrinks', () => {
  assert.deepEqual(paginateHeadToHeads([1, 2, 3], 4), {
    items: [1, 2, 3],
    page: 0,
    pageCount: 1,
  })
  assert.deepEqual(paginateHeadToHeads([], -1), {
    items: [],
    page: 0,
    pageCount: 0,
  })
})
