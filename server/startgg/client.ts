import {
  currentTimeMilliseconds,
  delay,
  millisecondsUntilTimestamp,
  retryAfterMilliseconds,
} from '../../src/shared/utils/time.js'

const STARTGG_API_URL = 'https://api.start.gg/gql/alpha'
const REQUEST_INTERVAL_MS = 1_000
const INITIAL_RATE_LIMIT_BACKOFF_MS = 1_000
const MAX_RATE_LIMIT_BACKOFF_MS = 60_000

interface GraphQLResponse<T> {
  data?: T
  errors?: Array<{ message: string }>
}

function apiToken(): string {
  const token = process.env.STARTGG_API_TOKEN?.trim()
  if (!token) {
    throw new Error('STARTGG_API_TOKEN is not configured. Add it to your local .env file.')
  }
  return token
}

function isRateLimitError(payload: GraphQLResponse<unknown> | undefined): boolean {
  return payload?.errors?.some(({ message }) => /rate limit exceeded/i.test(message)) ?? false
}

export interface GraphQLClientOptions {
  minimumRequestIntervalMs?: number
  fetchRequest?: typeof fetch
  sleep?: (milliseconds: number) => Promise<void>
  now?: () => number
}

export function createGraphQLClient(options: GraphQLClientOptions = {}) {
  const interval = options.minimumRequestIntervalMs ?? REQUEST_INTERVAL_MS
  const fetchRequest = options.fetchRequest ?? ((input, init) => fetch(input, init))
  const sleep = options.sleep ?? delay
  const now = options.now ?? currentTimeMilliseconds
  let queued: Promise<void> = Promise.resolve()
  let nextRequestAt = 0
  let rateLimitWaitListener: ((waitUntil: number | null) => void) | null = null

  async function execute<T>(
    query: string,
    variables: Record<string, string | number>,
    token: string,
  ): Promise<T> {
    let backoff = INITIAL_RATE_LIMIT_BACKOFF_MS

    while (true) {
      const pacingDelay = millisecondsUntilTimestamp(nextRequestAt, now())
      if (pacingDelay > 0) await sleep(pacingDelay)
      nextRequestAt = now() + interval

      const response = await fetchRequest(STARTGG_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
      })

      let payload: GraphQLResponse<T> | undefined
      if (response.status === 429) {
        await response.text()
      } else {
        const responseText = await response.text()
        try {
          payload = JSON.parse(responseText) as GraphQLResponse<T>
        } catch {
          throw new Error('start.gg returned an invalid GraphQL response.')
        }
      }

      if (response.status === 429 || isRateLimitError(payload)) {
        const wait = retryAfterMilliseconds(response.headers.get('Retry-After'), now())
          ?? backoff
        rateLimitWaitListener?.(now() + wait)
        await sleep(wait)
        rateLimitWaitListener?.(null)
        backoff = Math.min(backoff * 2, MAX_RATE_LIMIT_BACKOFF_MS)
        continue
      }

      if (!response.ok) {
        throw new Error(`start.gg API returned HTTP ${response.status}.`)
      }
      if (payload?.errors?.length) {
        throw new Error(`start.gg GraphQL error: ${payload.errors.map(({ message }) => message).join('; ')}`)
      }
      if (!payload?.data) {
        throw new Error('start.gg returned an empty GraphQL response.')
      }

      return payload.data
    }
  }

  return {
    request<T>(
      query: string,
      variables: Record<string, string | number>,
      token: string,
    ): Promise<T> {
      const pending = queued.then(() => execute<T>(query, variables, token))
      queued = pending.then(() => undefined, () => undefined)
      return pending
    },
    setRateLimitWaitListener(listener: ((waitUntil: number | null) => void) | null): void {
      rateLimitWaitListener = listener
    },
  }
}

const graphQLClient = createGraphQLClient()

export async function requestStartggGraphQL<T>(
  query: string,
  variables: Record<string, string | number>,
): Promise<T> {
  return graphQLClient.request<T>(query, variables, apiToken())
}

export function setStartggRateLimitWaitListener(
  listener: ((waitUntil: number | null) => void) | null,
): void {
  graphQLClient.setRateLimitWaitListener(listener)
}

export function waitForStartggRateLimitUntil(waitUntil: number): Promise<void> {
  return delay(millisecondsUntilTimestamp(waitUntil))
}

export function isStartggTokenConfigured(): boolean {
  return Boolean(process.env.STARTGG_API_TOKEN?.trim())
}
