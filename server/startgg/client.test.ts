import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGraphQLClient } from './client.js'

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
