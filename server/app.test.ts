import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { createApiApp } from './app.js'
import { createDatabase } from './db.js'
import type { DiscoveryJob } from './types.js'

test('starts a persisted discovery job and exposes its completion status', async () => {
  const db = createDatabase(':memory:')
  const app = createApiApp(db)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address() as AddressInfo
  const baseUrl = `http://127.0.0.1:${address.port}`
  const nativeFetch = globalThis.fetch
  const originalToken = process.env.STARTGG_API_TOKEN
  process.env.STARTGG_API_TOKEN = 'test-token'
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as { query: string }
    if (request.query.includes('CurrentUserForTournamentDiscovery')) {
      return Response.json({ data: { currentUser: { id: 'owner-1' } } })
    }
    if (request.query.includes('OwnerTournamentsForStats')) {
      return Response.json({ data: { tournaments: { nodes: [] } } })
    }
    throw new Error('Unexpected start.gg request.')
  }

  try {
    const statsResponse = await nativeFetch(`${baseUrl}/api/stats?year=all`)
    assert.equal(statsResponse.status, 200)
    const statsPayload = await statsResponse.json() as {
      rounds: {
        grandFinals: unknown[]
        gameTenWins: unknown[]
        topWinRate: unknown[]
        gameFourWins: unknown[]
        gameFiveWins: unknown[]
        headToHeads: unknown[]
        longestSets: unknown[]
      }
      upsets: {
        topUpsets: unknown[]
        topRuns: unknown[]
      }
      runs: {
        undefeatedRuns: unknown[]
        longestLosersRuns: unknown[]
      }
    }
    assert.deepEqual(statsPayload.rounds, {
      grandFinals: [],
      gameTenWins: [],
      topWinRate: [],
      gameFourWins: [],
      gameFiveWins: [],
      headToHeads: [],
      longestSets: [],
    })
    assert.deepEqual(statsPayload.upsets, {
      topUpsets: [],
      topRuns: [],
    })
    assert.deepEqual(statsPayload.runs, {
      undefeatedRuns: [],
      longestLosersRuns: [],
    })

    const year = new Date().getUTCFullYear() + 1
    const startResponse = await nativeFetch(`${baseUrl}/api/tournaments/discover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year: String(year) }),
    })
    assert.equal(startResponse.status, 202)
    const started = await startResponse.json() as DiscoveryJob
    assert.equal(started.status, 'running')
    assert.equal(started.phase, 'discovering')

    const activeResponse = await nativeFetch(`${baseUrl}/api/tournaments/discover/active`)
    assert.equal((await activeResponse.json() as DiscoveryJob).id, started.id)

    let finalJob: DiscoveryJob | null = null
    const deadline = Date.now() + 5_000
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      const response = await nativeFetch(`${baseUrl}/api/tournaments/discover/${started.id}`)
      finalJob = await response.json() as DiscoveryJob
      if (finalJob.status !== 'running') break
    }

    assert.equal(finalJob?.status, 'completed')
    assert.equal(finalJob?.matchedTournamentCount, 0)
    assert.equal(finalJob?.processedTournamentCount, 0)
  } finally {
    globalThis.fetch = nativeFetch
    if (originalToken === undefined) {
      delete process.env.STARTGG_API_TOKEN
    } else {
      process.env.STARTGG_API_TOKEN = originalToken
    }
    server.close()
    await once(server, 'close')
    db.close()
  }
})
