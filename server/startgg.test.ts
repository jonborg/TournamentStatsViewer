import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importTournament } from './startgg.js'

test('imports tournament entrants and recorded game character selections', async (context) => {
  const originalFetch = globalThis.fetch
  const originalToken = process.env.STARTGG_API_TOKEN
  context.after(() => {
    globalThis.fetch = originalFetch
    if (originalToken === undefined) {
      delete process.env.STARTGG_API_TOKEN
    } else {
      process.env.STARTGG_API_TOKEN = originalToken
    }
  })
  process.env.STARTGG_API_TOKEN = 'test-token'

  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as { query: string }
    if (request.query.includes('TournamentForStats')) {
      return Response.json({
        data: {
          tournament: {
            id: 't26',
            name: 'PAA 2026',
            slug: 'paa-2026',
            startAt: Math.floor(Date.UTC(2026, 0, 1) / 1000),
            events: [{ id: 'e26', name: 'Singles', videogame: { name: 'Example Game' } }],
          },
        },
      })
    }
    if (request.query.includes('EventEntrantsForStats')) {
      return Response.json({
        data: {
          event: {
            entrants: {
              nodes: [{
                id: 'n26',
                name: 'Player One',
                standing: { placement: 1 },
                participants: [{
                  id: 'participant-1',
                  gamerTag: 'Player One',
                  checkedIn: true,
                  verified: true,
                  player: { id: 'player-1' },
                }],
              }],
            },
          },
        },
      })
    }
    if (request.query.includes('EventSelectionsForStats')) {
      return Response.json({
        data: {
          event: {
            sets: {
              nodes: [{
                id: 'set-1',
                games: [{
                  id: 'game-1',
                  selections: [{
                    id: 'selection-1',
                    entrant: { id: 'n26' },
                    character: { id: 'character-1', name: 'Character A' },
                  }],
                }],
              }],
            },
          },
        },
      })
    }
    throw new Error('Unexpected GraphQL request.')
  }

  const imported = await importTournament('https://www.start.gg/tournament/paa-2026')
  assert.equal(imported.tournament.slug, 'paa-2026')
  assert.equal(imported.events[0].entrants[0].placement, 1)
  assert.equal(imported.events[0].entrants[0].participants[0].playerId, 'player-1')
  assert.equal(imported.events[0].selections[0].characterName, 'Character A')
})
