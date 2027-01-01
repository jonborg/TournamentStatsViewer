import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importTournament } from './importer.js'

test('normalizes owner-list tournament slugs before the single-tournament lookup', async (context) => {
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
    const request = JSON.parse(String(init?.body)) as {
      query: string
      variables: { slug?: string }
    }
    assert.match(request.query, /TournamentForStats/)
    assert.equal(request.variables.slug, 'por-gua-abaixo-23-weekly')
    return Response.json({ data: { tournament: null } })
  }

  await assert.rejects(
    importTournament('tournament/por-gua-abaixo-23-weekly'),
    /No start.gg tournament was found/,
  )
})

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
      assert.match(request.query, /startAt/)
      assert.match(request.query, /phaseGroups/)
      return Response.json({
        data: {
          tournament: {
            id: 't26',
            name: 'PAA 2026',
            slug: 'paa-2026',
            startAt: Math.floor(Date.UTC(2026, 0, 1) / 1000),
            events: [{
              id: 'e26',
              name: 'Singles',
              startAt: null,
              phaseGroups: [
                {
                  startAt: Math.floor(Date.UTC(2026, 0, 1, 16) / 1000),
                  wave: null,
                },
                {
                  startAt: null,
                  wave: { startAt: Math.floor(Date.UTC(2026, 0, 1, 15) / 1000) },
                },
              ],
              videogame: { name: 'Example Game' },
            }],
          },
        },
      })
    }
    if (request.query.includes('EventEntrantsForStats')) {
      assert.match(request.query, /initialSeedNum/)
      return Response.json({
        data: {
          event: {
            entrants: {
              nodes: [{
                id: 'n26',
                name: 'Player One',
                initialSeedNum: 12,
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
    if (request.query.includes('EventSetsForStats')) {
      assert.match(request.query, /state/)
      assert.match(request.query, /fullRoundText/)
      assert.match(request.query, /displayScore/)
      assert.match(request.query, /winnerId/)
      assert.match(request.query, /stream\s*\{\s*id\s*\}/)
      assert.match(request.query, /phaseGroup\s*\{\s*phase\s*\{\s*bracketType\s*\}\s*\}/)
      assert.match(request.query, /stage\s*\{\s*id\s+name\s*\}/)
      return Response.json({
        data: {
          event: {
            sets: {
              nodes: [{
                id: 'set-1',
                state: 3,
                fullRoundText: 'Grand Final',
                displayScore: 'DQ',
                winnerId: 'n26',
                startedAt: 1_767_264_000,
                completedAt: 1_767_264_300,
                vodUrl: null,
                stream: { id: 'stream-1' },
                phaseGroup: { phase: { bracketType: 'DOUBLE_ELIMINATION' } },
                slots: [{ entrant: { id: 'n26' } }],
                games: [{
                  id: 'game-1',
                  orderNum: 1,
                  winnerId: 'n26',
                  stage: { id: 'stage-1', name: 'Stage A' },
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
  assert.equal(imported.events[0].startAt, Math.floor(Date.UTC(2026, 0, 1, 15) / 1000))
  assert.equal(imported.events[0].bracketStarted, true)
  assert.equal(imported.events[0].entrants[0].placement, 1)
  assert.equal(imported.events[0].entrants[0].seed, 12)
  assert.equal(imported.events[0].entrants[0].participants[0].playerId, 'player-1')
  assert.equal(imported.events[0].selections[0].characterName, 'Character A')
  assert.deepEqual(imported.events[0].sets, [{
    id: 'set-1',
    state: 3,
    roundText: 'Grand Final',
    bracketType: 'DOUBLE_ELIMINATION',
    isDq: true,
    winnerEntrantId: 'n26',
    startedAt: 1_767_264_000,
    completedAt: 1_767_264_300,
    wentOnStream: true,
    entrantIds: ['n26'],
    games: [{ id: 'game-1', orderNum: 1, winnerEntrantId: 'n26' }],
  }])
  assert.deepEqual(imported.events[0].stageUsage, [{
    gameId: 'game-1',
    stageId: 'stage-1',
    stageName: 'Stage A',
  }])
})

test('paginates nested set results in complexity-safe batches', async (context) => {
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
  const requestedPages: number[] = []
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as {
      query: string
      variables: { page?: number; perPage?: number }
    }
    if (request.query.includes('TournamentForStats')) {
      return Response.json({
        data: {
          tournament: {
            id: 't-pagination',
            name: 'PAA pagination',
            slug: 'paa-pagination',
            startAt: null,
            events: [{
              id: 'e-pagination',
              name: 'Singles',
              startAt: null,
              phaseGroups: [],
              videogame: null,
            }],
          },
        },
      })
    }
    if (request.query.includes('EventEntrantsForStats')) {
      return Response.json({ data: { event: { entrants: { nodes: [] } } } })
    }
    if (request.query.includes('EventSetsForStats')) {
      requestedPages.push(request.variables.page ?? 0)
      assert.equal(request.variables.perPage, 20)
      const page = request.variables.page
      const sets = page === 1
        ? Array.from({ length: 20 }, (_, index) => ({
          id: `set-${index}`,
          state: 3,
          fullRoundText: 'Round 1',
          displayScore: null,
          winnerId: null,
          startedAt: null,
          completedAt: null,
          vodUrl: null,
          stream: null,
          phaseGroup: { phase: { bracketType: 'DOUBLE_ELIMINATION' } },
          slots: [],
          games: [],
        }))
        : page === 2
          ? [{
            id: 'set-last',
            state: 3,
            fullRoundText: 'Final',
            displayScore: null,
            winnerId: null,
            startedAt: null,
            completedAt: null,
            vodUrl: null,
            stream: null,
            phaseGroup: { phase: { bracketType: 'DOUBLE_ELIMINATION' } },
            slots: [],
            games: [],
          }]
          : []
      return Response.json({ data: { event: { sets: { nodes: sets } } } })
    }
    throw new Error('Unexpected start.gg request.')
  }

  const imported = await importTournament('paa-pagination')
  assert.deepEqual(requestedPages, [1, 2])
  assert.equal(imported.events[0].sets.length, 21)
})
