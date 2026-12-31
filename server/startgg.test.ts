import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createGraphQLClient,
  getPaaTournamentsForYear,
  importTournament,
} from './startgg.js'

test('paces concurrent GraphQL requests through one shared queue', async () => {
  let now = 0
  const requestTimes: number[] = []
  const client = createGraphQLClient({
    minimumRequestIntervalMs: 1_000,
    now: () => now,
    sleep: async (milliseconds) => {
      now += milliseconds
    },
    fetchRequest: async () => {
      requestTimes.push(now)
      return Response.json({ data: { ok: true } })
    },
  })

  await Promise.all([
    client.request<{ ok: boolean }>('query First', {}, 'test-token'),
    client.request<{ ok: boolean }>('query Second', {}, 'test-token'),
  ])

  assert.deepEqual(requestTimes, [0, 1_000])
})

test('retries HTTP and GraphQL rate limits using Retry-After and backoff', async () => {
  let now = 5_000
  let attempts = 0
  const waits: number[] = []
  const waitUntilUpdates: Array<number | null> = []
  const client = createGraphQLClient({
    minimumRequestIntervalMs: 0,
    now: () => now,
    sleep: async (milliseconds) => {
      waits.push(milliseconds)
      now += milliseconds
    },
    fetchRequest: async () => {
      attempts += 1
      if (attempts === 1) {
        return new Response('rate limited', {
          status: 429,
          headers: { 'Retry-After': '3' },
        })
      }
      if (attempts === 2) {
        return Response.json({
          errors: [{ message: 'Rate limit exceeded - api-token' }],
        })
      }
      return Response.json({ data: { ok: true } })
    },
  })
  client.setRateLimitWaitListener((waitUntil) => waitUntilUpdates.push(waitUntil))

  const result = await client.request<{ ok: boolean }>('query Retry', {}, 'test-token')

  assert.deepEqual(result, { ok: true })
  assert.equal(attempts, 3)
  assert.deepEqual(waits, [3_000, 2_000])
  assert.deepEqual(waitUntilUpdates, [8_000, null, 10_000, null])
})

test('caps fallback rate-limit backoff at one minute', async () => {
  let now = 0
  let attempts = 0
  const waits: number[] = []
  const client = createGraphQLClient({
    minimumRequestIntervalMs: 0,
    now: () => now,
    sleep: async (milliseconds) => {
      waits.push(milliseconds)
      now += milliseconds
    },
    fetchRequest: async () => {
      attempts += 1
      return attempts <= 7
        ? new Response('', { status: 429 })
        : Response.json({ data: { ok: true } })
    },
  })

  await client.request<{ ok: boolean }>('query Backoff', {}, 'test-token')

  assert.equal(attempts, 8)
  assert.deepEqual(waits, [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000])
})

test('does not retry non-rate-limit GraphQL errors', async () => {
  let attempts = 0
  const client = createGraphQLClient({
    minimumRequestIntervalMs: 0,
    fetchRequest: async () => {
      attempts += 1
      return Response.json({ errors: [{ message: 'Invalid query.' }] })
    },
  })

  await assert.rejects(
    client.request('query Invalid', {}, 'test-token'),
    /start.gg GraphQL error: Invalid query/,
  )
  assert.equal(attempts, 1)
})

test('discovers unique owner-created PAA tournaments by UTC start year', async (context) => {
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

  const year = new Date().getUTCFullYear() + 1
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as {
      query: string
      variables: Record<string, string | number>
    }
    if (request.query.includes('CurrentUserForTournamentDiscovery')) {
      return Response.json({ data: { currentUser: { id: 'owner-1' } } })
    }
    assert.match(request.query, /tournaments\(query:/)
    assert.match(request.query, /ownerId: \$ownerId/)
    assert.match(request.query, /upcoming: true/)
    assert.equal(
      [...request.query].filter((character) => character === '{').length,
      [...request.query].filter((character) => character === '}').length,
    )
    assert.equal(request.variables.ownerId, 'owner-1')
    assert.equal(request.variables.page, 1)
    return Response.json({
      data: {
        tournaments: {
          nodes: [
            {
              id: 't-before',
              name: 'Previous PAA',
              slug: 'tournament/por-gua-abaixo-22-weekly',
              startAt: Math.floor(Date.UTC(year - 1, 11, 31, 23, 59, 59) / 1000),
            },
            {
              id: 't-current',
              name: `PAA ${year}`,
              slug: 'tournament/por-gua-abaixo-23-weekly',
              startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
            },
            {
              id: 't-current',
              name: `PAA ${year}`,
              slug: 'tournament/por-gua-abaixo-23-weekly',
              startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
            },
            {
              id: 't-unrelated',
              name: 'Other series',
              slug: 'tournament/other-series-23-weekly',
              startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
            },
            {
              id: 't-no-date',
              name: 'PAA date unavailable',
              slug: 'tournament/por-gua-abaixo-24-weekly',
              startAt: null,
            },
          ],
        },
      },
    })
  }

  assert.deepEqual(await getPaaTournamentsForYear(year), [{
    id: 't-current',
    name: `PAA ${year}`,
    slug: 'tournament/por-gua-abaixo-23-weekly',
    startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
  }])
})

test('paginates the API token owner tournament list', async (context) => {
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

  const year = new Date().getUTCFullYear() + 1
  const pages: Array<Array<{
    id: string
    name: string
    slug: string
    startAt: number
  }>> = [
    Array.from({ length: 100 }, (_, index) => ({
      id: `t-${index}`,
      name: `PAA ${year} edition ${index}`,
      slug: `tournament/por-gua-abaixo-${index + 1}-weekly`,
      startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
    })),
    [{
      id: 't-100',
      name: `PAA ${year} edition 100`,
      slug: 'tournament/por-gua-abaixo-101-weekly',
      startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
    }],
  ]
  const requestedPages: number[] = []

  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as {
      query: string
      variables: Record<string, string | number>
    }
    if (request.query.includes('CurrentUserForTournamentDiscovery')) {
      return Response.json({ data: { currentUser: { id: 'owner-1' } } })
    }
    const page = Number(request.variables.page)
    requestedPages.push(page)
    return Response.json({ data: { tournaments: { nodes: pages[page - 1] } } })
  }

  const tournaments = await getPaaTournamentsForYear(year)
  assert.deepEqual(requestedPages, [1, 2])
  assert.equal(tournaments.length, 101)
})

test('resumes owner-tournament discovery from its saved page cursor', async (context) => {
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

  const year = new Date().getUTCFullYear() + 1
  const requestedPages: number[] = []
  const checkpoints: Array<{ count: number; filterIndex: number; page: number }> = []
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as {
      query: string
      variables: Record<string, string | number>
    }
    if (request.query.includes('CurrentUserForTournamentDiscovery')) {
      return Response.json({ data: { currentUser: { id: 'owner-1' } } })
    }
    requestedPages.push(Number(request.variables.page))
    return Response.json({
      data: {
        tournaments: {
          nodes: [{
            id: 't-resumed',
            name: 'PAA resumed',
            slug: 'tournament/por-gua-abaixo-102-weekly',
            startAt: Math.floor(Date.UTC(year, 0, 1) / 1000),
          }],
        },
      },
    })
  }

  const tournaments = await getPaaTournamentsForYear(year, {
    cursor: { filterIndex: 0, page: 2 },
    timeFilters: ['upcoming'],
    onPage: (page, cursor) => {
      checkpoints.push({
        count: page.length,
        filterIndex: cursor.filterIndex,
        page: cursor.page,
      })
    },
  })

  assert.deepEqual(requestedPages, [2])
  assert.equal(tournaments[0]?.id, 't-resumed')
  assert.deepEqual(checkpoints, [{ count: 1, filterIndex: 1, page: 1 }])
})

test('rejects a missing authenticated API token owner', async (context) => {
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
  globalThis.fetch = async () => Response.json({ data: { currentUser: null } })

  await assert.rejects(
    getPaaTournamentsForYear(new Date().getUTCFullYear()),
    /did not return the API token owner/,
  )
})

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
      assert.match(request.query, /state/)
      return Response.json({
        data: {
          event: {
            sets: {
              nodes: [{
                id: 'set-1',
                state: 3,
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
  assert.equal(imported.events[0].startAt, Math.floor(Date.UTC(2026, 0, 1, 15) / 1000))
  assert.equal(imported.events[0].bracketStarted, true)
  assert.equal(imported.events[0].entrants[0].placement, 1)
  assert.equal(imported.events[0].entrants[0].participants[0].playerId, 'player-1')
  assert.equal(imported.events[0].selections[0].characterName, 'Character A')
})
