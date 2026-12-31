import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createDatabase,
  createDiscoveryJob,
  getDiscoveryJob,
  listTournaments,
  saveDiscoveryPage,
  setDiscoveryRateLimitWaitUntil,
  startDiscoveryTournament,
} from './db.js'
import { startDiscoveryJob } from './discovery.js'

test('resumes an interrupted tournament import from its persisted job', async (context) => {
  const db = createDatabase(':memory:')
  const originalFetch = globalThis.fetch
  const originalToken = process.env.STARTGG_API_TOKEN
  context.after(() => {
    db.close()
    globalThis.fetch = originalFetch
    if (originalToken === undefined) {
      delete process.env.STARTGG_API_TOKEN
    } else {
      process.env.STARTGG_API_TOKEN = originalToken
    }
  })
  process.env.STARTGG_API_TOKEN = 'test-token'
  let firstRequestAt: number | null = null
  globalThis.fetch = async (_input, init) => {
    firstRequestAt ??= Date.now()
    const request = JSON.parse(String(init?.body)) as { query: string }
    assert.match(request.query, /TournamentForStats/)
    return Response.json({
      data: {
        tournament: {
          id: 't-1',
          name: 'PAA 2027',
          slug: 'tournament/por-gua-abaixo-1-weekly',
          startAt: 1_800_000_000,
          events: [],
        },
      },
    })
  }

  createDiscoveryJob(db, 'resume-1', 2027, ['upcoming'])
  saveDiscoveryPage(db, 'resume-1', [{
    id: 't-1',
    name: 'PAA 2027',
    slug: 'tournament/por-gua-abaixo-1-weekly',
    startAt: 1_800_000_000,
  }], { filterIndex: 1, page: 1 })
  startDiscoveryTournament(db, 'resume-1', 't-1')
  const waitUntil = Date.now() + 100
  setDiscoveryRateLimitWaitUntil(db, 'resume-1', waitUntil)

  startDiscoveryJob(db, 'resume-1')
  const deadline = Date.now() + 2_000
  while (Date.now() < deadline && getDiscoveryJob(db, 'resume-1')?.status === 'running') {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }

  assert.equal(getDiscoveryJob(db, 'resume-1')?.status, 'completed')
  assert.equal(getDiscoveryJob(db, 'resume-1')?.importedTournamentCount, 1)
  assert.ok(firstRequestAt !== null && firstRequestAt >= waitUntil)
  assert.equal(listTournaments(db).length, 1)
})
