import type {
  ImportedCharacterSelection,
  ImportedEntrant,
  ImportedEvent,
  ImportedGame,
  ImportedParticipant,
  ImportedSet,
  ImportedStageUsage,
  TournamentImport,
} from '../types.js'
import {
  ENTRANTS_QUERY,
  SETS_QUERY,
  TOURNAMENT_QUERY,
} from './queries.js'
import { requestStartggGraphQL } from './client.js'

const ENTRANTS_PAGE_SIZE = 100
const SETS_PAGE_SIZE = 20

enum StartggSetState {
  Active = 2,
  Completed = 3,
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
  initialSeedNum: number | null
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
        fullRoundText: string | null
        phaseGroup: { phase: { bracketType: number | string | null } | null } | null
        displayScore: string | null
        winnerId: string | null
        startedAt: number | null
        completedAt: number | null
        vodUrl: string | null
        stream: { id: string } | null
        slots: Array<{ entrant: { id: string } | null } | null> | null
        games: Array<{
          id: string
          orderNum: number
          winnerId: string | null
          stage: { id: string; name: string } | null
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
    const data = await requestStartggGraphQL<EntrantPage>(ENTRANTS_QUERY, {
      eventId,
      page,
      perPage: ENTRANTS_PAGE_SIZE,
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
        seed: raw.initialSeedNum ?? null,
        participants,
      }
    }))
    if (nodes.length < ENTRANTS_PAGE_SIZE) break
  }
  return entrants
}

async function fetchEventResults(eventId: string): Promise<{
  selections: ImportedCharacterSelection[]
  stageUsage: ImportedStageUsage[]
  sets: ImportedSet[]
  bracketStarted: boolean
}> {
  const selections: ImportedCharacterSelection[] = []
  const stageUsage: ImportedStageUsage[] = []
  const importedSets: ImportedSet[] = []
  let bracketStarted = false
  for (let page = 1; ; page += 1) {
    const data = await requestStartggGraphQL<RawSetPage>(SETS_QUERY, {
      eventId,
      page,
      perPage: SETS_PAGE_SIZE,
    })
    const sets = data.event?.sets?.nodes ?? []
    for (const set of sets) {
      if (
        set.state === StartggSetState.Active
        || set.state === StartggSetState.Completed
      ) {
        bracketStarted = true
      }
      const games: ImportedGame[] = (set.games ?? []).map((game) => ({
        id: String(game.id),
        orderNum: game.orderNum,
        winnerEntrantId: game.winnerId ? String(game.winnerId) : null,
      }))
      importedSets.push({
        id: String(set.id),
        state: set.state,
        roundText: set.fullRoundText,
        bracketType: set.phaseGroup?.phase?.bracketType ?? null,
        isDq: typeof set.displayScore === 'string'
          && (/\bDQ\b/i.test(set.displayScore) || /disqualif/i.test(set.displayScore)),
        winnerEntrantId: set.winnerId ? String(set.winnerId) : null,
        startedAt: set.startedAt,
        completedAt: set.completedAt,
        wentOnStream: Boolean(set.stream) || Boolean(set.vodUrl),
        entrantIds: [...new Set((set.slots ?? [])
          .map((slot) => slot?.entrant?.id)
          .filter((id): id is string => Boolean(id))
          .map(String))],
        games,
      })
      for (const game of set.games ?? []) {
        if (game.stage?.id && game.stage.name) {
          stageUsage.push({
            gameId: String(game.id),
            stageId: String(game.stage.id),
            stageName: game.stage.name,
          })
        }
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
    if (sets.length < SETS_PAGE_SIZE) break
  }
  return { selections, stageUsage, sets: importedSets, bracketStarted }
}

export async function importTournament(input: string): Promise<TournamentImport> {
  const slug = normalizeSlug(input)
  const data = await requestStartggGraphQL<{ tournament: RawTournament | null }>(
    TOURNAMENT_QUERY,
    { slug },
  )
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
