import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getPaaTournamentsForYear } from './discovery.js'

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
