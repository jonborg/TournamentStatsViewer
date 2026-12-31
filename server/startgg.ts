import type {
  DiscoveryCursor,
  ImportedCharacterSelection,
  ImportedEntrant,
  ImportedEvent,
  ImportedParticipant,
  PaaTournament,
  TournamentImport,
} from './types.js'

const STARTGG_API_URL = 'https://api.start.gg/gql/alpha'
const PAGE_SIZE = 100
const REQUEST_INTERVAL_MS = 1_000
const INITIAL_RATE_LIMIT_BACKOFF_MS = 1_000
const MAX_RATE_LIMIT_BACKOFF_MS = 60_000
const PAA_OWNER_SLUG_PREFIX = /^tournament\/por-gua-abaixo-\d+-/i

interface GraphQLResponse<T> {
  data?: T
  errors?: Array<{ message: string }>
}

interface RawTournament {
  id: string
  name: string
  slug: string
  startAt: number | null
  events: Array<{
    id: string
    name: string
    startAt: number | null
    phaseGroups: Array<{
      startAt: number | null
      wave: { startAt: number | null } | null
    }> | null
    videogame: { name: string } | null
  }> | null
}

interface CurrentUserResponse {
  currentUser: { id: string } | null
}

interface OwnerTournamentPage {
  tournaments: {
    nodes: PaaTournament[] | null
  } | null
}

interface RawParticipant {
  id: string
  gamerTag: string | null
  checkedIn: boolean | null
  verified: boolean | null
  player: { id: string } | null
}

interface RawEntrant {
  id: string
  name: string
  standing: { placement: number | null } | null
  participants: RawParticipant[] | null
}

interface EntrantPage {
  event: {
    entrants: {
      nodes: RawEntrant[] | null
    } | null
  } | null
}

interface RawSetPage {
  event: {
    sets: {
      nodes: Array<{
        id: string
      state: number
        games: Array<{
          id: string
          selections: Array<{
            id: string
            entrant: { id: string } | null
            character: { id: string; name: string } | null
          }> | null
        }> | null
      }> | null
    } | null
  } | null
}

function apiToken(): string {
  const token = process.env.STARTGG_API_TOKEN?.trim()
  if (!token) {
    throw new Error('STARTGG_API_TOKEN is not configured. Add it to your local .env file.')
  }
  return token
}

async function delay(milliseconds: number): Promise<void> {
  const maximumTimeout = 2_147_483_647
  let remaining = milliseconds
  while (remaining > 0) {
    const chunk = Math.min(remaining, maximumTimeout)
    await new Promise<void>((resolve) => setTimeout(resolve, chunk))
    remaining -= chunk
  }
}

function retryAfterMilliseconds(value: string | null, now: number): number | null {
  if (value === null) return null
  const seconds = Number(value)
  if (value.trim() !== '' && Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1_000)
  }
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, date - now) : null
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
  const now = options.now ?? Date.now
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
      const pacingDelay = Math.max(0, nextRequestAt - now())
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

async function graphQL<T>(query: string, variables: Record<string, string | number>): Promise<T> {
  return graphQLClient.request<T>(query, variables, apiToken())
}

export function setStartggRateLimitWaitListener(
  listener: ((waitUntil: number | null) => void) | null,
): void {
  graphQLClient.setRateLimitWaitListener(listener)
}

export function waitForStartggRateLimitUntil(waitUntil: number): Promise<void> {
  return delay(Math.max(0, waitUntil - Date.now()))
}

const TOURNAMENT_QUERY = `
  query TournamentForStats($slug: String!) {
    tournament(slug: $slug) {
      id
      name
      slug
      startAt
      events(limit: 100) {
        id
        name
        startAt
        phaseGroups {
          startAt
          wave {
            startAt
          }
        }
        videogame { name }
      }
    }
  }
`

const CURRENT_USER_QUERY = `
  query CurrentUserForTournamentDiscovery {
    currentUser {
      id
    }
  }
`

function ownerTournamentsQuery(timeFilter: 'past' | 'upcoming'): string {
  return `
    query OwnerTournamentsForStats(
      $ownerId: ID!,
      $page: Int!,
      $perPage: Int!,
      $afterDate: Timestamp!,
      $beforeDate: Timestamp!
    ) {
      tournaments(query: {
        page: $page,
        perPage: $perPage,
        filter: {
          ownerId: $ownerId,
          afterDate: $afterDate,
          beforeDate: $beforeDate,
          ${timeFilter}: true
        }
      }) {
        nodes {
          id
          name
          slug
          startAt
        }
      }
    }
  `
}

const ENTRANTS_QUERY = `
  query EventEntrantsForStats($eventId: ID!, $page: Int!, $perPage: Int!) {
    event(id: $eventId) {
      entrants(query: { page: $page, perPage: $perPage }) {
        nodes {
          id
          name
          standing { placement }
          participants {
            id
            gamerTag
            checkedIn
            verified
            player { id }
          }
        }
      }
    }
  }
`

const SETS_QUERY = `
  query EventSelectionsForStats($eventId: ID!, $page: Int!, $perPage: Int!) {
    event(id: $eventId) {
      sets(page: $page, perPage: $perPage) {
        nodes {
          id
          state
          games {
            id
            selections {
              id
              entrant { id }
              character { id name }
            }
          }
        }
      }
    }
  }
`

export function getPaaTournamentTimeFilters(year: number): Array<'past' | 'upcoming'> {
  const currentYear = new Date().getUTCFullYear()
  return year < currentYear
    ? ['past']
    : year > currentYear
      ? ['upcoming']
      : ['past', 'upcoming']
}

export async function getPaaTournamentsForYear(
  year: number,
  options: {
    cursor?: DiscoveryCursor
    timeFilters?: Array<'past' | 'upcoming'>
    onPage?: (tournaments: PaaTournament[], nextCursor: DiscoveryCursor) => void | Promise<void>
  } = {},
): Promise<PaaTournament[]> {
  const userData = await graphQL<CurrentUserResponse>(CURRENT_USER_QUERY, {})
  const ownerId = userData.currentUser?.id
  if (!ownerId) {
    throw new Error('start.gg did not return the API token owner.')
  }

  const timeFilters = options.timeFilters ?? getPaaTournamentTimeFilters(year)
  const cursor = options.cursor ?? { filterIndex: 0, page: 1 }
  const afterDate = Math.floor(Date.UTC(year, 0, 1) / 1000) - 1
  const beforeDate = Math.floor(Date.UTC(year + 1, 0, 1) / 1000) + 1
  const tournaments = new Map<string, PaaTournament>()

  for (let filterIndex = cursor.filterIndex; filterIndex < timeFilters.length; filterIndex += 1) {
    const timeFilter = timeFilters[filterIndex]
    if (!timeFilter) continue
    const firstPage = filterIndex === cursor.filterIndex ? cursor.page : 1
    for (let page = firstPage; ; page += 1) {
      const data = await graphQL<OwnerTournamentPage>(ownerTournamentsQuery(timeFilter), {
        ownerId,
        page,
        perPage: PAGE_SIZE,
        afterDate,
        beforeDate,
      })
      const nodes = data.tournaments?.nodes
      if (!nodes) {
        throw new Error('start.gg did not return the API token owner tournament list.')
      }
      const matchingPage: PaaTournament[] = []
      for (const tournament of nodes) {
        if (!PAA_OWNER_SLUG_PREFIX.test(tournament.slug)) continue
        if (
          tournament.startAt !== null
          && new Date(tournament.startAt * 1000).getUTCFullYear() === year
        ) {
          tournaments.set(tournament.id, tournament)
          matchingPage.push(tournament)
        }
      }
      const nextCursor = nodes.length < PAGE_SIZE
        ? { filterIndex: filterIndex + 1, page: 1 }
        : { filterIndex, page: page + 1 }
      await options.onPage?.(matchingPage, nextCursor)
      if (nodes.length < PAGE_SIZE) break
    }
  }

  if (timeFilters.length === 0) {
    await options.onPage?.([], { filterIndex: 0, page: 1 })
  } else if (cursor.filterIndex >= timeFilters.length) {
    await options.onPage?.([], cursor)
  }

  return [...tournaments.values()].sort((left, right) =>
    (left.startAt ?? 0) - (right.startAt ?? 0) || left.name.localeCompare(right.name),
  )
}

function normalizeSlug(input: string): string {
  const trimmed = input.trim()
  let slug = trimmed

  if (trimmed.includes('://')) {
    let url: URL
    try {
      url = new URL(trimmed)
    } catch {
      throw new Error('Enter a valid start.gg tournament URL or tournament slug.')
    }
    const segments = url.pathname.split('/').filter(Boolean)
    const tournamentIndex = segments.indexOf('tournament')
    slug = tournamentIndex >= 0 ? segments[tournamentIndex + 1] ?? '' : ''
  } else if (trimmed.includes('/')) {
    const segments = trimmed.split('/').filter(Boolean)
    const tournamentIndex = segments.indexOf('tournament')
    slug = tournamentIndex >= 0 ? segments[tournamentIndex + 1] ?? '' : ''
  }

  if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug)) {
    throw new Error('Enter a valid start.gg tournament URL or tournament slug.')
  }

  return slug
}

function eventStartAt(event: NonNullable<RawTournament['events']>[number]): number | null {
  const phaseGroupStartAt = event.phaseGroups
    ?.map(({ startAt, wave }) => startAt ?? wave?.startAt ?? null)
    .filter((startAt): startAt is number => startAt !== null)
    .sort((left, right) => left - right)[0]
  return event.startAt ?? phaseGroupStartAt ?? null
}

function makeParticipant(raw: RawParticipant, entrantName: string): ImportedParticipant {
  const gamerTag = raw.gamerTag?.trim() || entrantName
  const normalizedTag = gamerTag.toLocaleLowerCase().replace(/\s+/g, ' ')
  return {
    id: String(raw.id),
    playerId: raw.player?.id ? String(raw.player.id) : `tag:${normalizedTag}`,
    gamerTag,
    checkedIn: raw.checkedIn,
    verified: raw.verified,
  }
}

async function fetchEntrants(eventId: string): Promise<ImportedEntrant[]> {
  const entrants: ImportedEntrant[] = []
  for (let page = 1; ; page += 1) {
    const data = await graphQL<EntrantPage>(ENTRANTS_QUERY, {
      eventId,
      page,
      perPage: PAGE_SIZE,
    })
    const nodes = data.event?.entrants?.nodes ?? []
    entrants.push(...nodes.map((raw) => {
      const participants = (raw.participants ?? []).map((participant) =>
        makeParticipant(participant, raw.name),
      )
      if (participants.length === 0) {
        participants.push({
          id: `entrant:${raw.id}`,
          playerId: `entrant:${raw.id}`,
          gamerTag: raw.name,
          checkedIn: null,
          verified: null,
        })
      }
      return {
        id: String(raw.id),
        name: raw.name,
        placement: raw.standing?.placement ?? null,
        participants,
      }
    }))
    if (nodes.length < PAGE_SIZE) break
  }
  return entrants
}

async function fetchEventResults(eventId: string): Promise<{
  selections: ImportedCharacterSelection[]
  bracketStarted: boolean
}> {
  const selections: ImportedCharacterSelection[] = []
  let bracketStarted = false
  for (let page = 1; ; page += 1) {
    const data = await graphQL<RawSetPage>(SETS_QUERY, {
      eventId,
      page,
      perPage: PAGE_SIZE,
    })
    const sets = data.event?.sets?.nodes ?? []
    for (const set of sets) {
      if (set.state === 2 || set.state === 3) bracketStarted = true
      for (const game of set.games ?? []) {
        for (const selection of game.selections ?? []) {
          if (!selection.entrant?.id || !selection.character?.id || !selection.character.name) continue
          selections.push({
            id: `${game.id}:${selection.id}`,
            gameId: String(game.id),
            entrantId: String(selection.entrant.id),
            characterId: String(selection.character.id),
            characterName: selection.character.name,
          })
        }
      }
    }
    if (sets.length < PAGE_SIZE) break
  }
  return { selections, bracketStarted }
}

export async function importTournament(input: string): Promise<TournamentImport> {
  const slug = normalizeSlug(input)
  const data = await graphQL<{ tournament: RawTournament | null }>(TOURNAMENT_QUERY, { slug })
  const tournament = data.tournament
  if (!tournament) {
    throw new Error(`No start.gg tournament was found for "${slug}".`)
  }

  const events: ImportedEvent[] = []
  for (const event of tournament.events ?? []) {
    const [entrants, results] = await Promise.all([
      fetchEntrants(event.id),
      fetchEventResults(event.id),
    ])
    events.push({
      id: String(event.id),
      name: event.name,
      startAt: eventStartAt(event),
      videogameName: event.videogame?.name ?? null,
      entrants,
      ...results,
    })
  }

  return {
    tournament: {
      id: String(tournament.id),
      name: tournament.name,
      slug: tournament.slug,
      startAt: tournament.startAt,
    },
    events,
  }
}

export function isStartggTokenConfigured(): boolean {
  return Boolean(process.env.STARTGG_API_TOKEN?.trim())
}
