import type Database from 'better-sqlite3'
import {
  getCharacterSelections,
  getEntries,
  getEvents,
  listYears,
} from './db.js'
import type {
  CharacterUsage,
  DashboardStats,
  EntryRow,
  EventStats,
  PlayerStats,
  PodiumEntry,
  TournamentStats,
} from './types.js'
import { utcYearFromUnixSeconds } from '../src/shared/utils/time.js'

export function parseYearFilter(value: unknown): number | 'all' {
  if (value === 'all' || value === undefined) return 'all'
  if (typeof value === 'string' && /^\d{4}$/.test(value)) {
    const year = Number(value)
    if (year >= 1900 && year <= 9999) return year
  }
  throw new Error('Year must be "all" or a four-digit calendar year.')
}

function matchesYear(timestamp: number | null, year: number | 'all'): boolean {
  return year === 'all' || (timestamp !== null && utcYearFromUnixSeconds(timestamp) === year)
}

export function getDashboardStats(db: Database.Database, year: number | 'all'): DashboardStats {
  const events = getEvents(db).filter((event) => matchesYear(event.start_at, year))
  const eventIds = new Set(events.map(({ id }) => id))
  const entries = getEntries(db).filter((entry) => eventIds.has(entry.event_id))

  const podiumsByEvent = new Map<string, Map<string, PodiumEntry>>()
  for (const entry of entries) {
    if (entry.placement === null || entry.placement < 1 || entry.placement > 3) continue
    let podiums = podiumsByEvent.get(entry.event_id)
    if (!podiums) {
      podiums = new Map()
      podiumsByEvent.set(entry.event_id, podiums)
    }
    let podium = podiums.get(entry.entrant_id)
    if (!podium) {
      podium = {
        entrantId: entry.entrant_id,
        entrantName: entry.entrant_name,
        placement: entry.placement,
        players: [],
      }
      podiums.set(entry.entrant_id, podium)
    }
    if (!podium.players.includes(entry.gamer_tag)) podium.players.push(entry.gamer_tag)
  }

  const tournamentMap = new Map<string, TournamentStats>()
  const eventStats: EventStats[] = events.map((event) => {
    let tournament = tournamentMap.get(event.tournament_id)
    if (!tournament) {
      tournament = {
        id: event.tournament_id,
        name: event.tournament_name,
        slug: event.tournament_slug,
        startAt: event.start_at,
        events: [],
      }
      tournamentMap.set(event.tournament_id, tournament)
    }
    const stats: EventStats = {
      id: event.id,
      name: event.name,
      tournamentId: event.tournament_id,
      tournamentName: event.tournament_name,
      tournamentSlug: event.tournament_slug,
      startAt: event.event_start_at,
      bracketStarted: event.bracket_started === 1,
      videogameName: event.videogame_name,
      podiums: [...(podiumsByEvent.get(event.id)?.values() ?? [])]
        .sort((left, right) => left.placement - right.placement),
    }
    tournament.events.push(stats)
    return stats
  })

  const players = buildPlayerStats(entries)
  const characterUsage = buildCharacterUsage(db, year)
  const tournaments = [...tournamentMap.values()]
    .sort((left, right) => (right.startAt ?? 0) - (left.startAt ?? 0))

  return {
    year,
    tournamentCount: tournaments.length,
    eventCount: eventStats.length,
    podiumFinishes: eventStats.reduce((total, event) => total + event.podiums.length, 0),
    tournaments,
    players,
    characterUsage,
  }
}

function buildPlayerStats(entries: EntryRow[]): PlayerStats[] {
  const playerMap = new Map<string, PlayerStats>()
  const tournamentEvents = new Map<string, Map<string, {
    id: string
    name: string
    slug: string
    startAt: number | null
    events: Set<string>
  }>>()

  for (const entry of entries) {
    let player = playerMap.get(entry.player_id)
    if (!player) {
      player = {
        id: entry.player_id,
        gamerTag: entry.gamer_tag,
        tournamentCount: 0,
        tournaments: [],
      }
      playerMap.set(entry.player_id, player)
      tournamentEvents.set(entry.player_id, new Map())
    }

    let visits = tournamentEvents.get(entry.player_id)
    if (!visits) {
      visits = new Map()
      tournamentEvents.set(entry.player_id, visits)
    }
    let visit = visits.get(entry.tournament_id)
    if (!visit) {
      visit = {
        id: entry.tournament_id,
        name: entry.tournament_name,
        slug: entry.tournament_slug,
        startAt: entry.start_at,
        events: new Set(),
      }
      visits.set(entry.tournament_id, visit)
    }
    visit.events.add(entry.event_name)
  }

  for (const [playerId, visits] of tournamentEvents) {
    const player = playerMap.get(playerId)
    if (!player) continue
    player.tournaments = [...visits.values()].map((visit) => ({
      id: visit.id,
      name: visit.name,
      slug: visit.slug,
      startAt: visit.startAt,
      events: [...visit.events].sort((left, right) => left.localeCompare(right)),
    })).sort((left, right) => (right.startAt ?? 0) - (left.startAt ?? 0))
    player.tournamentCount = player.tournaments.length
  }

  return [...playerMap.values()].sort((left, right) =>
    left.gamerTag.localeCompare(right.gamerTag),
  )
}

function buildCharacterUsage(db: Database.Database, year: number | 'all'): CharacterUsage[] {
  const counts = new Map<string, CharacterUsage>()
  for (const selection of getCharacterSelections(db)) {
    if (!matchesYear(selection.start_at, year)) continue
    let usage = counts.get(selection.character_id)
    if (!usage) {
      usage = {
        characterId: selection.character_id,
        characterName: selection.character_name,
        selections: 0,
      }
      counts.set(selection.character_id, usage)
    }
    usage.selections += 1
  }
  return [...counts.values()].sort((left, right) =>
    right.selections - left.selections || left.characterName.localeCompare(right.characterName),
  )
}

export function getAvailableYears(db: Database.Database): number[] {
  return listYears(db)
}
