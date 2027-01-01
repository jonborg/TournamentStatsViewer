import type Database from 'better-sqlite3'
import {
  getCharacterSelections,
  getEntries,
  getEvents,
  getStageSelections,
  listYears,
} from './db.js'
import type {
  CharacterUsage,
  DashboardStats,
  EntryRow,
  EventStats,
  PlayerStats,
  PodiumEntry,
  StageUsage,
  TournamentStats,
} from './types.js'
import { isMainEvent } from '../src/eventClassification.js'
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
  const startedEvents = eventStats.filter((event) => event.bracketStarted)
  const characterUsage = buildCharacterUsage(db, year)
  const stageUsage = buildStageUsage(db, year)
  const tournaments = [...tournamentMap.values()]
    .sort((left, right) => (right.startAt ?? 0) - (left.startAt ?? 0))

  return {
    year,
    tournamentCount: tournaments.length,
    eventCount: startedEvents.length,
    podiumFinishes: startedEvents.reduce((total, event) => total + event.podiums.length, 0),
    tournaments,
    players,
    characterUsage,
    stageUsage,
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
    right.tournamentCount - left.tournamentCount
    || left.gamerTag.localeCompare(right.gamerTag),
  )
}

function buildCharacterUsage(db: Database.Database, year: number | 'all'): CharacterUsage[] {
  const counts = new Map<string, {
    characterId: string
    characterName: string
    mainSelections: number
    extraSelections: number
    selections: number
    selectionIds: Set<string>
    players: Map<string, { playerId: string; gamerTag: string; selections: number }>
    tournaments: Map<string, {
      tournamentId: string
      tournamentName: string
      tournamentSlug: string
      startAt: number | null
      mainSelections: number
      extraSelections: number
      selections: number
    }>
  }>()
  for (const selection of getCharacterSelections(db)) {
    if (!matchesYear(selection.start_at, year)) continue
    let usage = counts.get(selection.character_id)
    if (!usage) {
      usage = {
        characterId: selection.character_id,
        characterName: selection.character_name,
        mainSelections: 0,
        extraSelections: 0,
        selections: 0,
        selectionIds: new Set(),
        players: new Map(),
        tournaments: new Map(),
      }
      counts.set(selection.character_id, usage)
    }
    const isNewSelection = !usage.selectionIds.has(selection.selection_id)
    const isMain = isMainEvent({
      name: selection.event_name,
      startAt: selection.event_start_at,
    })
    if (isNewSelection) {
      usage.selectionIds.add(selection.selection_id)
      usage.selections += 1
      if (isMain) {
        usage.mainSelections += 1
      } else {
        usage.extraSelections += 1
      }
    }
    if (selection.player_id !== null && selection.gamer_tag !== null) {
      const player = usage.players.get(selection.player_id)
      if (player) {
        player.selections += 1
      } else {
        usage.players.set(selection.player_id, {
          playerId: selection.player_id,
          gamerTag: selection.gamer_tag,
          selections: 1,
        })
      }
    }
    if (isNewSelection) {
      const tournament = usage.tournaments.get(selection.tournament_id)
      if (tournament) {
        tournament.selections += 1
        if (isMain) {
          tournament.mainSelections += 1
        } else {
          tournament.extraSelections += 1
        }
      } else {
        usage.tournaments.set(selection.tournament_id, {
          tournamentId: selection.tournament_id,
          tournamentName: selection.tournament_name,
          tournamentSlug: selection.tournament_slug,
          startAt: selection.start_at,
          mainSelections: Number(isMain),
          extraSelections: Number(!isMain),
          selections: 1,
        })
      }
    }
  }
  return [...counts.values()]
    .map((usage) => ({
      characterId: usage.characterId,
      characterName: usage.characterName,
      mainSelections: usage.mainSelections,
      extraSelections: usage.extraSelections,
      selections: usage.selections,
      players: [...usage.players.values()].sort((left, right) =>
        right.selections - left.selections || left.gamerTag.localeCompare(right.gamerTag),
      ),
      tournaments: [...usage.tournaments.values()].sort((left, right) =>
        (right.startAt ?? 0) - (left.startAt ?? 0)
        || left.tournamentName.localeCompare(right.tournamentName),
      ),
    }))
    .sort((left, right) =>
      right.selections - left.selections || left.characterName.localeCompare(right.characterName),
    )
}

function buildStageUsage(db: Database.Database, year: number | 'all'): StageUsage[] {
  const counts = new Map<string, StageUsage>()
  for (const stage of getStageSelections(db)) {
    if (!matchesYear(stage.start_at, year)) continue
    let usage = counts.get(stage.stage_id)
    if (!usage) {
      usage = {
        stageId: stage.stage_id,
        stageName: stage.stage_name,
        mainGames: 0,
        extraGames: 0,
        games: 0,
      }
      counts.set(stage.stage_id, usage)
    }
    if (isMainEvent({ name: stage.event_name, startAt: stage.event_start_at })) {
      usage.mainGames += 1
    } else {
      usage.extraGames += 1
    }
    usage.games += 1
  }
  return [...counts.values()].sort((left, right) =>
    right.games - left.games || left.stageName.localeCompare(right.stageName),
  )
}

export function getAvailableYears(db: Database.Database): number[] {
  return listYears(db)
}
