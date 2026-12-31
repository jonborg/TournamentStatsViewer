import type {
  ImportedCharacterSelection,
  ImportedEntrant,
  ImportedEvent,
  ImportedParticipant,
  TournamentImport,
} from './types.js'

const STARTGG_API_URL = 'https://api.start.gg/gql/alpha'
const PAGE_SIZE = 100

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
    videogame: { name: string } | null
  }> | null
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

async function graphQL<T>(query: string, variables: Record<string, string | number>): Promise<T> {
  const response = await fetch(STARTGG_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  })

  if (!response.ok) {
    throw new Error(`start.gg API returned HTTP ${response.status}.`)
  }

  const payload = await response.json() as GraphQLResponse<T>
  if (payload.errors?.length) {
    throw new Error(`start.gg GraphQL error: ${payload.errors.map(({ message }) => message).join('; ')}`)
  }
  if (!payload.data) {
    throw new Error('start.gg returned an empty GraphQL response.')
  }

  return payload.data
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
        videogame { name }
      }
    }
  }
`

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

async function fetchCharacterSelections(eventId: string): Promise<ImportedCharacterSelection[]> {
  const selections: ImportedCharacterSelection[] = []
  for (let page = 1; ; page += 1) {
    const data = await graphQL<RawSetPage>(SETS_QUERY, {
      eventId,
      page,
      perPage: PAGE_SIZE,
    })
    const sets = data.event?.sets?.nodes ?? []
    for (const set of sets) {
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
  return selections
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
    const [entrants, selections] = await Promise.all([
      fetchEntrants(event.id),
      fetchCharacterSelections(event.id),
    ])
    events.push({
      id: String(event.id),
      name: event.name,
      videogameName: event.videogame?.name ?? null,
      entrants,
      selections,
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
