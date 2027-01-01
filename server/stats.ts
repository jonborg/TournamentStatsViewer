import type Database from 'better-sqlite3'
import {
  getCharacterSelections,
  getEntries,
  getEvents,
  getRoundGames,
  getRoundSetEntrants,
  getRoundSets,
  getUpsetSetEntrants,
  getStageSelections,
  listYears,
} from './db.js'
import type {
  CharacterUsage,
  DashboardStats,
  EntryRow,
  EventStats,
  PotyStats,
  PlayerStats,
  PodiumEntry,
  RoundsStats,
  RunsStats,
  StageUsage,
  TournamentStats,
  TournamentWinStreak,
  UpsetsStats,
} from './types.js'
import { isMainEvent } from '../src/eventClassification.js'
import { tournamentEditionNumber } from '../src/shared/utils/tournamentEdition.js'
import { utcYearFromUnixSeconds } from '../src/shared/utils/time.js'

const COMPLETED_SET_STATE = 3
const ROUNDS_RESULTS_LIMIT = 10

function isDoubleEliminationBracketType(bracketType: number | string | null): boolean {
  return formatBracketType(bracketType) === 'Double elimination'
}

function formatBracketType(bracketType: number | string | null): string | null {
  const normalized = String(bracketType ?? '').toUpperCase()
  const bracketTypes: Record<string, string> = {
    '1': 'Single elimination',
    SINGLE_ELIMINATION: 'Single elimination',
    '2': 'Double elimination',
    DOUBLE_ELIMINATION: 'Double elimination',
    '3': 'Round robin',
    ROUND_ROBIN: 'Round robin',
    '4': 'Swiss',
    SWISS: 'Swiss',
    '5': 'Matchmaking',
    MATCHMAKING: 'Matchmaking',
    '6': 'Circuit',
    CIRCUIT: 'Circuit',
  }
  return bracketTypes[normalized] ?? null
}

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
  const mainEventIds = new Set(startedEvents
    .filter((event) => isMainEvent(event))
    .map((event) => event.id))
  const distinctMainEventWinners = new Set(entries
    .filter((entry) => entry.placement === 1 && mainEventIds.has(entry.event_id))
    .map((entry) => entry.player_id))
  const playedSetIds = new Set(getRoundSets(db)
    .filter((set) => matchesYear(set.tournament_start_at, year)
      && set.state === COMPLETED_SET_STATE
      && set.is_dq === 0)
    .map((set) => set.id))
  const gamesPlayed = getRoundGames(db)
    .filter((game) => playedSetIds.has(game.set_id))
    .length
  const rounds = buildRoundsStats(db, year)
  const runs = buildRunsStats(db, year, entries)
  const upsets = buildUpsetsStats(db, year)
  const tournaments = [...tournamentMap.values()]
    .sort((left, right) => (right.startAt ?? 0) - (left.startAt ?? 0))
  const tournamentWinStreaks = buildTournamentWinStreaks(tournaments, mainEventIds, entries)

  return {
    year,
    tournamentCount: tournaments.length,
    distinctMainEventWinners: distinctMainEventWinners.size,
    distinctCharacterCount: characterUsage.length,
    setsPlayed: playedSetIds.size,
    gamesPlayed,
    eventCount: startedEvents.length,
    podiumFinishes: startedEvents.reduce((total, event) => total + event.podiums.length, 0),
    tournaments,
    tournamentWinStreaks,
    players,
    characterUsage,
    stageUsage,
    rounds,
    runs,
    upsets,
    poty: buildPotyStats(db, year, entries, startedEvents),
  }
}

function buildTournamentWinStreaks(
  tournaments: TournamentStats[],
  mainEventIds: Set<string>,
  entries: EntryRow[],
): TournamentWinStreak[] {
  const winnersByTournament = new Map<string, Map<string, string>>()

  for (const entry of entries) {
    if (entry.placement !== 1 || !mainEventIds.has(entry.event_id)) continue
    let winners = winnersByTournament.get(entry.tournament_id)
    if (!winners) {
      winners = new Map()
      winnersByTournament.set(entry.tournament_id, winners)
    }
    winners.set(entry.player_id, entry.gamer_tag)
  }

  const chronologicalTournaments = [...tournaments].sort(compareTournamentChronology)
  const streaks: TournamentWinStreak[] = []
  const activeStreaks = new Map<string, {
    gamerTag: string
    tournaments: TournamentStats[]
  }>()

  const finishStreak = (playerId: string, streak: {
    gamerTag: string
    tournaments: TournamentStats[]
  }) => {
    if (streak.tournaments.length < 2) return
    streaks.push({
      playerId,
      gamerTag: streak.gamerTag,
      tournamentsWon: streak.tournaments.length,
      tournaments: streak.tournaments.map(({ id, name, slug, startAt }) => ({
        id,
        name,
        slug,
        startAt,
      })),
    })
  }

  for (const tournament of chronologicalTournaments) {
    const winners = winnersByTournament.get(tournament.id) ?? new Map()
    for (const [playerId, streak] of activeStreaks) {
      const previousTournament = streak.tournaments[streak.tournaments.length - 1]!
      const previousEdition = tournamentEditionNumber(previousTournament.slug)
      const currentEdition = tournamentEditionNumber(tournament.slug)
      const editionGap = previousEdition !== null
        && currentEdition !== null
        && currentEdition !== previousEdition + 1
      if (!winners.has(playerId) || editionGap) {
        finishStreak(playerId, streak)
        activeStreaks.delete(playerId)
      }
    }

    for (const [playerId, gamerTag] of winners) {
      const streak = activeStreaks.get(playerId)
      if (streak) {
        streak.tournaments.push(tournament)
      } else {
        activeStreaks.set(playerId, { gamerTag, tournaments: [tournament] })
      }
    }
  }

  for (const [playerId, streak] of activeStreaks) finishStreak(playerId, streak)

  return streaks.sort((left, right) => {
    const leftEnd = left.tournaments[left.tournaments.length - 1]!
    const rightEnd = right.tournaments[right.tournaments.length - 1]!
    return right.tournamentsWon - left.tournamentsWon
      || compareTournamentChronology(leftEnd, rightEnd)
      || left.gamerTag.localeCompare(right.gamerTag)
  })
}

function compareTournamentChronology(
  left: Pick<TournamentStats, 'id' | 'slug' | 'startAt'>,
  right: Pick<TournamentStats, 'id' | 'slug' | 'startAt'>,
): number {
  return (left.startAt ?? 0) - (right.startAt ?? 0)
    || (tournamentEditionNumber(left.slug) ?? 0) - (tournamentEditionNumber(right.slug) ?? 0)
    || left.id.localeCompare(right.id)
}

export function seedTier(seed: number): number {
  if (!Number.isInteger(seed) || seed < 1) {
    throw new Error('Seed must be an integer greater than or equal to 1.')
  }
  if (seed <= 4) return seed - 1

  const seedValue = BigInt(seed)
  let remaining = seedValue - 1n
  let k = 0n
  while (remaining > 1n) {
    remaining >>= 1n
    k += 1n
  }
  const midpoint = (1n << k) + (1n << (k - 1n))
  return seedValue <= midpoint ? Number(2n * k) : Number(2n * k + 1n)
}

type UpsetEntrant = {
  entrantId: string
  entrantName: string
  seed: number | null
  players: Map<string, { playerId: string; gamerTag: string }>
}

function buildRunsStats(
  db: Database.Database,
  year: number | 'all',
  entries: EntryRow[],
): RunsStats {
  const yearSets = getRoundSets(db).filter((set) => matchesYear(set.tournament_start_at, year))
  const eventTypes = new Map<string, Set<string>>()
  for (const set of yearSets) {
    const eventType = formatBracketType(set.bracket_type)
    if (eventType === null) continue
    let types = eventTypes.get(set.event_id)
    if (!types) {
      types = new Set()
      eventTypes.set(set.event_id, types)
    }
    types.add(eventType)
  }
  const sets = yearSets.filter((set) =>
    set.state === COMPLETED_SET_STATE
    && set.is_dq === 0)
  const tournamentWinners = new Set(entries
    .filter((entry) => entry.placement === 1)
    .map((entry) => `${entry.event_id}\u0000${entry.player_id}`))
  const setsById = new Map(sets.map((set) => [set.id, set]))
  const entrantsBySet = new Map<string, Map<string, Map<string, {
    playerId: string
    gamerTag: string
  }>>>()
  for (const entrant of getRoundSetEntrants(db)) {
    if (!setsById.has(entrant.set_id)) continue
    let entrants = entrantsBySet.get(entrant.set_id)
    if (!entrants) {
      entrants = new Map()
      entrantsBySet.set(entrant.set_id, entrants)
    }
    let players = entrants.get(entrant.entrant_id)
    if (!players) {
      players = new Map()
      entrants.set(entrant.entrant_id, players)
    }
    players.set(entrant.player_id, {
      playerId: entrant.player_id,
      gamerTag: entrant.gamer_tag,
    })
  }

  const runCounts = new Map<string, RunsStats['undefeatedRuns'][number] & {
    gamesPlayed: number
    gamesWon: number
  }>()
  const gamesBySet = new Map<string, ReturnType<typeof getRoundGames>>()
  for (const game of getRoundGames(db)) {
    let games = gamesBySet.get(game.set_id)
    if (!games) {
      games = []
      gamesBySet.set(game.set_id, games)
    }
    games.push(game)
  }
  for (const set of sets) {
    for (const [entrantId, players] of entrantsBySet.get(set.id) ?? []) {
      for (const player of players.values()) {
        const key = `${set.event_id}\u0000${player.playerId}`
        let run = runCounts.get(key)
        if (!run) {
          run = {
            playerId: player.playerId,
            gamerTag: player.gamerTag,
            eventId: set.event_id,
            tournamentName: set.tournament_name,
            tournamentSlug: set.tournament_slug,
            tournamentStartAt: set.tournament_start_at,
            eventName: set.event_name,
            eventType: [...(eventTypes.get(set.event_id) ?? [])].sort().join(', ') || 'Unknown',
            setsWon: 0,
            gamesPlayed: 0,
            gamesWon: 0,
          }
          runCounts.set(key, run)
        }
        if (set.winner_entrant_id === entrantId) run.setsWon += 1
        for (const game of gamesBySet.get(set.id) ?? []) {
          run.gamesPlayed += 1
          if (game.winner_entrant_id === entrantId) run.gamesWon += 1
        }
      }
    }
  }

  const undefeatedRuns = [...runCounts.values()]
    .filter((run) => tournamentWinners.has(`${run.eventId}\u0000${run.playerId}`)
      && run.gamesWon > 0
      && run.gamesWon === run.gamesPlayed
      && run.setsWon > 0)
    .sort((left, right) =>
      (left.tournamentStartAt ?? Number.MAX_SAFE_INTEGER)
        - (right.tournamentStartAt ?? Number.MAX_SAFE_INTEGER)
      || left.tournamentName.localeCompare(right.tournamentName)
      || left.eventName.localeCompare(right.eventName)
      || left.gamerTag.localeCompare(right.gamerTag)
      || left.eventId.localeCompare(right.eventId)
      || left.playerId.localeCompare(right.playerId),
    )
    .map(({ gamesPlayed: _gamesPlayed, gamesWon: _gamesWon, ...run }) => run)

  return {
    undefeatedRuns,
    longestLosersRuns: buildLongestLosersRuns(
      getRoundSets(db).filter((set) => matchesYear(set.tournament_start_at, year)),
      buildUpsetEntrants(db),
    ),
  }
}

function buildUpsetEntrants(db: Database.Database): Map<string, Map<string, UpsetEntrant>> {
  const entrantsBySet = new Map<string, Map<string, UpsetEntrant>>()
  for (const row of getUpsetSetEntrants(db)) {
    let entrants = entrantsBySet.get(row.set_id)
    if (!entrants) {
      entrants = new Map()
      entrantsBySet.set(row.set_id, entrants)
    }
    let entrant = entrants.get(row.entrant_id)
    if (!entrant) {
      entrant = {
        entrantId: row.entrant_id,
        entrantName: row.entrant_name,
        seed: row.seed,
        players: new Map(),
      }
      entrants.set(row.entrant_id, entrant)
    }
    if (row.player_id !== null && row.gamer_tag !== null) {
      entrant.players.set(row.player_id, {
        playerId: row.player_id,
        gamerTag: row.gamer_tag,
      })
    }
  }
  return entrantsBySet
}

function buildUpsetsStats(db: Database.Database, year: number | 'all'): UpsetsStats {
  const entrantsBySet = buildUpsetEntrants(db)
  const topUpsets: UpsetsStats['topUpsets'] = []
  const runs = new Map<string, UpsetsStats['topRuns'][number]>()
  const sets = getRoundSets(db).filter((set) => matchesYear(set.tournament_start_at, year))
  for (const set of sets) {
    if (
      !isDoubleEliminationBracketType(set.bracket_type)
      || set.state !== COMPLETED_SET_STATE
      || set.is_dq !== 0
      || set.winner_entrant_id === null
    ) continue
    const entrants = [...(entrantsBySet.get(set.id)?.values() ?? [])]
    if (entrants.length !== 2) continue
    const winner = entrants.find(({ entrantId }) => entrantId === set.winner_entrant_id)
    const loser = entrants.find(({ entrantId }) => entrantId !== set.winner_entrant_id)
    if (
      !winner
      || !loser
      || winner.seed === null
      || loser.seed === null
      || !Number.isInteger(winner.seed)
      || !Number.isInteger(loser.seed)
      || winner.seed < 1
      || loser.seed < 1
    ) continue

    const upsetFactor = Math.max(0, seedTier(winner.seed) - seedTier(loser.seed))
    if (upsetFactor === 0) continue
    topUpsets.push({
      setId: set.id,
      tournamentName: set.tournament_name,
      tournamentSlug: set.tournament_slug,
      eventName: set.event_name,
      roundText: set.round_text,
      winnerName: winner.entrantName,
      winnerSeed: winner.seed,
      loserName: loser.entrantName,
      loserSeed: loser.seed,
      upsetFactor,
    })

    for (const player of winner.players.values()) {
      const key = `${set.event_id}\u0000${player.playerId}`
      const run = runs.get(key)
      if (run) {
        run.upsetFactor += upsetFactor
        run.upsetWins += 1
      } else {
        runs.set(key, {
          playerId: player.playerId,
          gamerTag: player.gamerTag,
          eventId: set.event_id,
          tournamentName: set.tournament_name,
          tournamentSlug: set.tournament_slug,
          eventName: set.event_name,
          upsetFactor,
          upsetWins: 1,
        })
      }
    }
  }

  return {
    topUpsets: topUpsets
      .sort((left, right) => right.upsetFactor - left.upsetFactor
        || left.tournamentName.localeCompare(right.tournamentName)
        || left.eventName.localeCompare(right.eventName)
        || left.setId.localeCompare(right.setId))
      .slice(0, ROUNDS_RESULTS_LIMIT),
    topRuns: [...runs.values()]
      .sort((left, right) => right.upsetFactor - left.upsetFactor
        || right.upsetWins - left.upsetWins
        || left.gamerTag.localeCompare(right.gamerTag)
        || left.tournamentName.localeCompare(right.tournamentName)
        || left.eventName.localeCompare(right.eventName)
        || left.eventId.localeCompare(right.eventId)
        || left.playerId.localeCompare(right.playerId))
      .slice(0, ROUNDS_RESULTS_LIMIT),
  }
}

function buildLongestLosersRuns(
  sets: ReturnType<typeof getRoundSets>,
  entrantsBySet: Map<string, Map<string, UpsetEntrant>>,
): RunsStats['longestLosersRuns'] {
  type RunState = RunsStats['longestLosersRuns'][number] & {
    currentWins: number
    currentStartRound: string | null
  }
  const runs = new Map<string, RunState>()
  const losersSets = sets
    .filter((set) =>
      isDoubleEliminationBracketType(set.bracket_type)
      && set.state === COMPLETED_SET_STATE
      && set.is_dq === 0
      && set.winner_entrant_id !== null
      && set.round_text !== null
      && /\blosers?\b/i.test(set.round_text),
    )
    .sort((left, right) => (left.started_at ?? 0) - (right.started_at ?? 0)
      || (left.completed_at ?? 0) - (right.completed_at ?? 0)
      || left.id.localeCompare(right.id))

  for (const set of losersSets) {
    const entrants = [...(entrantsBySet.get(set.id)?.values() ?? [])]
    if (entrants.length !== 2) continue
    const winner = entrants.find(({ entrantId }) => entrantId === set.winner_entrant_id)
    const loser = entrants.find(({ entrantId }) => entrantId !== set.winner_entrant_id)
    if (!winner || !loser || !set.round_text) continue

    for (const player of loser.players.values()) {
      const run = runs.get(`${set.event_id}\u0000${player.playerId}`)
      if (run) {
        run.currentWins = 0
        run.currentStartRound = null
      }
    }

    for (const player of winner.players.values()) {
      const key = `${set.event_id}\u0000${player.playerId}`
      let run = runs.get(key)
      if (!run) {
        run = {
          playerId: player.playerId,
          gamerTag: player.gamerTag,
          eventId: set.event_id,
          tournamentName: set.tournament_name,
          tournamentSlug: set.tournament_slug,
          eventName: set.event_name,
          consecutiveWins: 0,
          startRound: set.round_text,
          endRound: set.round_text,
          currentWins: 0,
          currentStartRound: null,
        }
        runs.set(key, run)
      }
      if (run.currentWins === 0) run.currentStartRound = set.round_text
      run.currentWins += 1
      if (run.currentWins > run.consecutiveWins) {
        run.consecutiveWins = run.currentWins
        run.startRound = run.currentStartRound ?? set.round_text
        run.endRound = set.round_text
      }
    }
  }

  return [...runs.values()]
    .sort((left, right) => right.consecutiveWins - left.consecutiveWins
      || (tournamentEditionNumber(left.tournamentSlug) ?? Number.MAX_SAFE_INTEGER)
        - (tournamentEditionNumber(right.tournamentSlug) ?? Number.MAX_SAFE_INTEGER)
      || left.gamerTag.localeCompare(right.gamerTag)
      || left.tournamentName.localeCompare(right.tournamentName)
      || left.eventName.localeCompare(right.eventName)
      || left.eventId.localeCompare(right.eventId)
      || left.playerId.localeCompare(right.playerId))
    .slice(0, ROUNDS_RESULTS_LIMIT)
}

function buildRoundsStats(db: Database.Database, year: number | 'all'): RoundsStats {
  const sets = getRoundSets(db).filter((set) => matchesYear(set.tournament_start_at, year))
  const setsById = new Map(sets.map((set) => [set.id, set]))
  const entrantsBySet = new Map<string, Map<string, Map<string, {
    playerId: string
    gamerTag: string
  }>>>()
  for (const entrant of getRoundSetEntrants(db)) {
    if (!setsById.has(entrant.set_id)) continue
    let entrants = entrantsBySet.get(entrant.set_id)
    if (!entrants) {
      entrants = new Map()
      entrantsBySet.set(entrant.set_id, entrants)
    }
    let players = entrants.get(entrant.entrant_id)
    if (!players) {
      players = new Map()
      entrants.set(entrant.entrant_id, players)
    }
    players.set(entrant.player_id, {
      playerId: entrant.player_id,
      gamerTag: entrant.gamer_tag,
    })
  }

  const grandFinalCounts = new Map<string, RoundsStats['grandFinals'][number]>()
  const gameTenWins: RoundsStats['gameTenWins'] = []
  const winRateCounts = new Map<string, {
    playerId: string
    gamerTag: string
    wins: number
    losses: number
    tournamentIds: Set<string>
  }>()
  const gameFourCounts = new Map<string, { playerId: string; gamerTag: string; count: number }>()
  const gameFiveCounts = new Map<string, { playerId: string; gamerTag: string; count: number }>()
  const headToHeadCounts = new Map<string, {
    playerOne: string
    playerTwo: string
    playerOneWins: number
    playerTwoWins: number
  }>()
  const longestSets: RoundsStats['longestSets'] = []

  const completedSets = sets.filter((set) =>
    set.state === COMPLETED_SET_STATE && set.is_dq === 0,
  )
  const roundGames = getRoundGames(db)
  const gameWinnersBySet = new Map<string, Map<number, string>>()
  for (const game of roundGames) {
    if (game.winner_entrant_id === null) continue
    let winners = gameWinnersBySet.get(game.set_id)
    if (!winners) {
      winners = new Map()
      gameWinnersBySet.set(game.set_id, winners)
    }
    winners.set(game.order_num, game.winner_entrant_id)
  }

  const grandFinalSets = completedSets.filter((set) =>
    set.round_text !== null
    && /grand\s*final/i.test(set.round_text)
    && isMainEvent({ name: set.event_name, startAt: set.event_start_at }),
  )
  const normalGrandFinalSets = grandFinalSets.filter((set) =>
    !/reset/i.test(set.round_text ?? ''),
  )
  const resetSets = grandFinalSets.filter((set) => /reset/i.test(set.round_text ?? ''))

  for (const set of completedSets) {
    const entrants = entrantsBySet.get(set.id)
    const participants = [...(entrants?.values() ?? [])].flatMap((players) => [...players.values()])
    const uniqueParticipants = new Map(participants.map((player) => [player.playerId, player]))

    const setEntrants = [...(entrants?.entries() ?? [])]
    if (set.winner_entrant_id !== null && setEntrants.length === 2) {
      const [leftEntrant, rightEntrant] = setEntrants
      if (
        leftEntrant
        && rightEntrant
        && (set.winner_entrant_id === leftEntrant[0]
          || set.winner_entrant_id === rightEntrant[0])
      ) {
        const leftWon = set.winner_entrant_id === leftEntrant[0]
        const winnerEntrant = leftWon ? leftEntrant : rightEntrant
        const loserEntrant = leftWon ? rightEntrant : leftEntrant
        for (const player of winnerEntrant[1].values()) {
          let stats = winRateCounts.get(player.playerId)
          if (!stats) {
            stats = {
              playerId: player.playerId,
              gamerTag: player.gamerTag,
              wins: 0,
              losses: 0,
              tournamentIds: new Set(),
            }
            winRateCounts.set(player.playerId, stats)
          }
          stats.wins += 1
          stats.tournamentIds.add(set.tournament_id)
        }
        for (const player of loserEntrant[1].values()) {
          let stats = winRateCounts.get(player.playerId)
          if (!stats) {
            stats = {
              playerId: player.playerId,
              gamerTag: player.gamerTag,
              wins: 0,
              losses: 0,
              tournamentIds: new Set(),
            }
            winRateCounts.set(player.playerId, stats)
          }
          stats.losses += 1
          stats.tournamentIds.add(set.tournament_id)
        }
        for (const leftPlayer of leftEntrant[1].values()) {
          for (const rightPlayer of rightEntrant[1].values()) {
            if (leftPlayer.playerId === rightPlayer.playerId) continue
            const [first, second] = [leftPlayer, rightPlayer]
              .sort((left, right) => left.gamerTag.localeCompare(right.gamerTag)
                || left.playerId.localeCompare(right.playerId))
            const key = `${first.playerId}\u0000${second.playerId}`
            const matchup = headToHeadCounts.get(key)
            const firstPlayerWon = leftWon
              ? leftPlayer.playerId === first.playerId
              : rightPlayer.playerId === first.playerId
            if (matchup) {
              if (firstPlayerWon) matchup.playerOneWins += 1
              else matchup.playerTwoWins += 1
            } else {
              headToHeadCounts.set(key, {
                playerOne: first.gamerTag,
                playerTwo: second.gamerTag,
                playerOneWins: firstPlayerWon ? 1 : 0,
                playerTwoWins: firstPlayerWon ? 0 : 1,
              })
            }
          }
        }
      }
    }

    if (
      set.completed_at !== null
      && set.started_at !== null
      && set.completed_at > set.started_at
      && uniqueParticipants.size > 0
    ) {
      longestSets.push({
        setId: set.id,
        tournamentName: set.tournament_name,
        tournamentSlug: set.tournament_slug,
        eventName: set.event_name,
        players: [...uniqueParticipants.values()]
          .map(({ gamerTag }) => gamerTag)
          .sort((left, right) => left.localeCompare(right)),
        durationSeconds: set.completed_at - set.started_at,
        startedAt: set.started_at,
        completedAt: set.completed_at,
        timingSource: 'set-start',
        wentOnStream: set.went_on_stream === 1,
      })
    }
  }

  for (const set of normalGrandFinalSets) {
    const entrants = entrantsBySet.get(set.id)
    if (!entrants) continue
    for (const player of [...entrants.values()].flatMap((players) => [...players.values()])) {
      getGrandFinalPlayer(grandFinalCounts, player.playerId, player.gamerTag).participations += 1
    }
    if (set.winner_entrant_id !== null) {
      for (const player of entrants.get(set.winner_entrant_id)?.values() ?? []) {
        getGrandFinalPlayer(grandFinalCounts, player.playerId, player.gamerTag).grandFinalsWon += 1
      }
    }
  }

  const normalGrandFinalsByMatch = new Map<string, typeof normalGrandFinalSets>()
  for (const set of normalGrandFinalSets) {
    const entrantKey = setEntrantKey(entrantsBySet.get(set.id))
    if (entrantKey === null) continue
    const key = `${set.event_id}\u0000${entrantKey}`
    const matches = normalGrandFinalsByMatch.get(key) ?? []
    matches.push(set)
    normalGrandFinalsByMatch.set(key, matches)
  }
  for (const matches of normalGrandFinalsByMatch.values()) {
    matches.sort((left, right) => (left.started_at ?? 0) - (right.started_at ?? 0)
      || left.id.localeCompare(right.id))
  }

  for (const set of resetSets) {
    const entrants = entrantsBySet.get(set.id)
    if (!entrants) continue
    const entrantKey = setEntrantKey(entrants)
    if (entrantKey === null) continue
    const key = `${set.event_id}\u0000${entrantKey}`
    const matchingFinals = normalGrandFinalsByMatch.get(key) ?? []
    const priorFinal = matchingFinals
      .filter((finalSet) => set.started_at === null
        || finalSet.started_at === null
        || finalSet.started_at <= set.started_at)
      .at(-1)
    if (priorFinal?.winner_entrant_id !== null && priorFinal?.winner_entrant_id !== undefined) {
      const resetCauserPlayers = entrantsBySet.get(priorFinal.id)?.get(priorFinal.winner_entrant_id)
      for (const player of resetCauserPlayers?.values() ?? []) {
        getGrandFinalPlayer(grandFinalCounts, player.playerId, player.gamerTag)
          .grandFinalsWonCausingReset += 1
      }
    }
    const grandFinalGameFiveWinner = priorFinal
      ? gameWinnersBySet.get(priorFinal.id)?.get(5)
      : undefined
    const resetGameFiveWinner = gameWinnersBySet.get(set.id)?.get(5)
    if (priorFinal && grandFinalGameFiveWinner && resetGameFiveWinner) {
      const resetCauserPlayerIds = new Set(
        entrantsBySet.get(priorFinal.id)?.get(grandFinalGameFiveWinner)?.keys() ?? [],
      )
      for (const player of entrants.get(resetGameFiveWinner)?.values() ?? []) {
        gameTenWins.push({
          setId: set.id,
          tournamentName: set.tournament_name,
          eventName: set.event_name,
          playerId: player.playerId,
          gamerTag: player.gamerTag,
          causedReset: resetCauserPlayerIds.has(player.playerId),
        })
      }
    }
    if (set.winner_entrant_id !== null) {
      for (const player of entrants.get(set.winner_entrant_id)?.values() ?? []) {
        const stats = getGrandFinalPlayer(grandFinalCounts, player.playerId, player.gamerTag)
        stats.grandFinalResetsWon += 1
        if (priorFinal?.winner_entrant_id === set.winner_entrant_id) {
          stats.grandFinalResetsWonCausedByPlayer += 1
        }
      }
    }
  }

  for (const game of roundGames) {
    const set = setsById.get(game.set_id)
    if (
      !set
      || set.state !== COMPLETED_SET_STATE
      || set.is_dq !== 0
      || game.winner_entrant_id === null
      || (game.order_num !== 4 && game.order_num !== 5)
    ) continue
    const winners = entrantsBySet.get(game.set_id)?.get(game.winner_entrant_id)
    if (!winners) continue
    const counts = game.order_num === 4 ? gameFourCounts : gameFiveCounts
    for (const player of winners.values()) {
      incrementPlayerCount(counts, player.playerId, player.gamerTag)
    }
  }

  return {
    grandFinals: [...grandFinalCounts.values()]
      .sort((left, right) => right.participations - left.participations
        || left.gamerTag.localeCompare(right.gamerTag)
        || left.playerId.localeCompare(right.playerId))
      .slice(0, ROUNDS_RESULTS_LIMIT),
    gameTenWins: gameTenWins.sort((left, right) =>
      left.tournamentName.localeCompare(right.tournamentName)
      || left.eventName.localeCompare(right.eventName)
      || left.setId.localeCompare(right.setId)
      || left.gamerTag.localeCompare(right.gamerTag)
      || left.playerId.localeCompare(right.playerId)),
    topWinRate: [...winRateCounts.values()]
      .map((player) => {
        const setsPlayed = player.wins + player.losses
        return {
          playerId: player.playerId,
          gamerTag: player.gamerTag,
          wins: player.wins,
          losses: player.losses,
          winRate: setsPlayed === 0 ? 0 : (player.wins / setsPlayed) * 100,
          tournamentCount: player.tournamentIds.size,
        }
      })
      .sort((left, right) => right.winRate - left.winRate
        || right.tournamentCount - left.tournamentCount
        || right.wins - left.wins
        || left.gamerTag.localeCompare(right.gamerTag)
        || left.playerId.localeCompare(right.playerId))
      .slice(0, ROUNDS_RESULTS_LIMIT),
    gameFiveWins: topPlayerCounts(gameFiveCounts).map(({ playerId, gamerTag, count }) => ({
      playerId,
      gamerTag,
      wins: count,
    })),
    gameFourWins: topPlayerCounts(gameFourCounts).map(({ playerId, gamerTag, count }) => ({
      playerId,
      gamerTag,
      wins: count,
    })),
    headToHeads: [...headToHeadCounts.values()]
      .sort((left, right) => (right.playerOneWins + right.playerTwoWins)
        - (left.playerOneWins + left.playerTwoWins)
        || left.playerOne.localeCompare(right.playerOne)
        || left.playerTwo.localeCompare(right.playerTwo))
      .slice(0, ROUNDS_RESULTS_LIMIT),
    longestSets: longestSets
      .sort((left, right) => right.durationSeconds - left.durationSeconds
        || left.tournamentName.localeCompare(right.tournamentName)
        || left.eventName.localeCompare(right.eventName)
        || left.setId.localeCompare(right.setId))
      .slice(0, ROUNDS_RESULTS_LIMIT),
  }
}

function buildPotyStats(
  db: Database.Database,
  year: number | 'all',
  entries: EntryRow[],
  startedEvents: EventStats[],
): PotyStats {
  const startedEventIds = new Set(startedEvents.map(({ id }) => id))
  const mainEventIds = new Set(startedEvents
    .filter((event) => isMainEvent({ name: event.name, startAt: event.startAt }))
    .map(({ id }) => id))
  const players = new Map<string, {
    playerId: string
    gamerTag: string
    mainEventIds: Set<string>
    podiumEventIds: Set<string>
    tournamentIds: Set<string>
    characterIds: Set<string>
    tournaments: Map<string, PotyStats['players'][number]['tournaments'][number]>
    grandFinalsPlayed: number
    setsPlayed: number
    setsWon: number
  }>()

  for (const entry of entries) {
    let player = players.get(entry.player_id)
    if (!player) {
      player = {
        playerId: entry.player_id,
        gamerTag: entry.gamer_tag,
        mainEventIds: new Set(),
        podiumEventIds: new Set(),
        tournamentIds: new Set(),
        characterIds: new Set(),
        tournaments: new Map(),
        grandFinalsPlayed: 0,
        setsPlayed: 0,
        setsWon: 0,
      }
      players.set(entry.player_id, player)
    }
    player.tournamentIds.add(entry.tournament_id)
    if (!player.tournaments.has(entry.tournament_id)) {
      player.tournaments.set(entry.tournament_id, {
        tournamentId: entry.tournament_id,
        tournamentName: entry.tournament_name,
        startAt: entry.start_at,
        setsPlayed: 0,
        setsWon: 0,
        setsDq: 0,
        gamesWon: 0,
        gamesPlayed: 0,
      })
    }
    if (
      startedEventIds.has(entry.event_id)
      && entry.placement !== null
      && entry.placement >= 1
      && entry.placement <= 3
    ) {
      player.podiumEventIds.add(entry.event_id)
    }
    if (mainEventIds.has(entry.event_id) && entry.placement === 1) {
      player.mainEventIds.add(entry.event_id)
    }
  }

  const candidateIds = new Set([...players.values()]
    .filter((player) => player.mainEventIds.size > 0)
    .map(({ playerId }) => playerId))
  if (candidateIds.size === 0) return { players: [], headToHeads: [] }

  for (const selection of getCharacterSelections(db)) {
    if (
      selection.player_id === null
      || !candidateIds.has(selection.player_id)
      || !matchesYear(selection.start_at, year)
    ) continue
    const normalizedName = selection.character_name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
    const characterId = /^(pyra|mythra|pyra and mythra|pyra mythra)$/.test(normalizedName)
      ? 'pyra_mythra'
      : selection.character_id
    players.get(selection.player_id)?.characterIds.add(characterId)
  }

  const sets = getRoundSets(db).filter((set) => matchesYear(set.tournament_start_at, year))
  const setsById = new Map(sets.map((set) => [set.id, set]))
  const gamesBySet = new Map<string, ReturnType<typeof getRoundGames>>()
  for (const game of getRoundGames(db)) {
    if (!setsById.has(game.set_id)) continue
    let games = gamesBySet.get(game.set_id)
    if (!games) {
      games = []
      gamesBySet.set(game.set_id, games)
    }
    games.push(game)
  }
  const entrantsBySet = new Map<string, Map<string, Map<string, string>>>()
  for (const entrant of getRoundSetEntrants(db)) {
    if (!setsById.has(entrant.set_id)) continue
    let entrants = entrantsBySet.get(entrant.set_id)
    if (!entrants) {
      entrants = new Map()
      entrantsBySet.set(entrant.set_id, entrants)
    }
    let participants = entrants.get(entrant.entrant_id)
    if (!participants) {
      participants = new Map()
      entrants.set(entrant.entrant_id, participants)
    }
    participants.set(entrant.player_id, entrant.gamer_tag)
  }

  for (const set of sets) {
    const entrants = entrantsBySet.get(set.id)
    if (!entrants) continue
    for (const [entrantId, participants] of entrants) {
      for (const playerId of participants.keys()) {
        if (!candidateIds.has(playerId)) continue
        const tournament = players.get(playerId)?.tournaments.get(set.tournament_id)
        if (!tournament) continue
        if (set.is_dq !== 0) {
          tournament.setsDq += 1
          continue
        }
        if (set.state !== COMPLETED_SET_STATE) continue
        tournament.setsPlayed += 1
        if (set.winner_entrant_id === entrantId) tournament.setsWon += 1
        const games = gamesBySet.get(set.id) ?? []
        tournament.gamesPlayed += games.length
        tournament.gamesWon += games.filter((game) =>
          game.winner_entrant_id === entrantId,
        ).length
      }
    }
  }

  const headToHeads = new Map<string, PotyStats['headToHeads'][number]>()
  const completedSets = sets.filter((set) =>
    set.state === COMPLETED_SET_STATE && set.is_dq === 0,
  )
  for (const set of completedSets) {
    const entrants = entrantsBySet.get(set.id)
    if (!entrants) continue

    if (
      set.round_text !== null
      && /grand\s*final/i.test(set.round_text)
      && !/reset/i.test(set.round_text)
      && isMainEvent({ name: set.event_name, startAt: set.event_start_at })
    ) {
      const seenPlayers = new Set<string>()
      for (const participants of entrants.values()) {
        for (const [playerId] of participants) {
          if (candidateIds.has(playerId) && !seenPlayers.has(playerId)) {
            const player = players.get(playerId)
            if (player) player.grandFinalsPlayed += 1
            seenPlayers.add(playerId)
          }
        }
      }
    }

    if (set.winner_entrant_id === null || entrants.size !== 2) continue
    const [leftEntrant, rightEntrant] = [...entrants.entries()]
    if (
      !leftEntrant
      || !rightEntrant
      || (set.winner_entrant_id !== leftEntrant[0]
        && set.winner_entrant_id !== rightEntrant[0])
    ) continue

    const winnerEntrant = set.winner_entrant_id === leftEntrant[0] ? leftEntrant : rightEntrant
    const loserEntrant = winnerEntrant === leftEntrant ? rightEntrant : leftEntrant
    for (const playerId of winnerEntrant[1].keys()) {
      if (!candidateIds.has(playerId)) continue
      const player = players.get(playerId)
      if (!player) continue
      player.setsPlayed += 1
      player.setsWon += 1
    }
    for (const playerId of loserEntrant[1].keys()) {
      if (!candidateIds.has(playerId)) continue
      const player = players.get(playerId)
      if (player) player.setsPlayed += 1
    }

    for (const [leftPlayerId, leftGamerTag] of leftEntrant[1]) {
      for (const [rightPlayerId, rightGamerTag] of rightEntrant[1]) {
        if (
          leftPlayerId === rightPlayerId
          || (!candidateIds.has(leftPlayerId) && !candidateIds.has(rightPlayerId))
        ) continue
        const leftPlayer = { playerId: leftPlayerId, gamerTag: leftGamerTag }
        const rightPlayer = { playerId: rightPlayerId, gamerTag: rightGamerTag }
        const [first, second] = [leftPlayer, rightPlayer].sort((left, right) =>
          left.gamerTag.localeCompare(right.gamerTag)
          || left.playerId.localeCompare(right.playerId),
        )
        const key = `${first.playerId}\u0000${second.playerId}`
        const firstWon = winnerEntrant[1].has(first.playerId)
        const matchup = headToHeads.get(key)
        if (matchup) {
          if (firstWon) matchup.playerOneWins += 1
          else matchup.playerTwoWins += 1
        } else {
          headToHeads.set(key, {
            playerOneId: first.playerId,
            playerOne: first.gamerTag,
            playerTwoId: second.playerId,
            playerTwo: second.gamerTag,
            playerOneWins: firstWon ? 1 : 0,
            playerTwoWins: firstWon ? 0 : 1,
          })
        }
      }
    }
  }

  const potyPlayers = [...candidateIds]
    .map((playerId) => players.get(playerId))
    .filter((player): player is NonNullable<typeof player> => player !== undefined)
    .map((player) => ({
      playerId: player.playerId,
      gamerTag: player.gamerTag,
      mainEventsWon: player.mainEventIds.size,
      podiumsReached: player.podiumEventIds.size,
      grandFinalsPlayed: player.grandFinalsPlayed,
      winRate: player.setsPlayed === 0 ? 0 : (player.setsWon / player.setsPlayed) * 100,
      setsWon: player.setsWon,
      totalGamesWon: [...player.tournaments.values()].reduce(
        (total, tournament) => total + tournament.gamesWon,
        0,
      ),
      totalParticipations: player.tournamentIds.size,
      totalCharactersUsed: player.characterIds.size,
      tournaments: [...player.tournaments.values()].sort((left, right) =>
        (right.startAt ?? 0) - (left.startAt ?? 0)
        || left.tournamentName.localeCompare(right.tournamentName)
        || left.tournamentId.localeCompare(right.tournamentId),
      ),
    }))
    .sort((left, right) => right.mainEventsWon - left.mainEventsWon
      || right.podiumsReached - left.podiumsReached
      || right.winRate - left.winRate
      || left.gamerTag.localeCompare(right.gamerTag)
      || left.playerId.localeCompare(right.playerId))

  return {
    players: potyPlayers,
    headToHeads: [...headToHeads.values()].sort((left, right) =>
      (right.playerOneWins + right.playerTwoWins)
        - (left.playerOneWins + left.playerTwoWins)
      || left.playerOne.localeCompare(right.playerOne)
      || left.playerTwo.localeCompare(right.playerTwo),
    ),
  }
}

function setEntrantKey<T>(entrants: Map<string, T> | undefined): string | null {
  if (!entrants || entrants.size !== 2) return null
  return [...entrants.keys()].sort().join('\u0000')
}

function getGrandFinalPlayer(
  counts: Map<string, RoundsStats['grandFinals'][number]>,
  playerId: string,
  gamerTag: string,
): RoundsStats['grandFinals'][number] {
  let stats = counts.get(playerId)
  if (!stats) {
    stats = {
      playerId,
      gamerTag,
      participations: 0,
      grandFinalsWon: 0,
      grandFinalsWonCausingReset: 0,
      grandFinalResetsWon: 0,
      grandFinalResetsWonCausedByPlayer: 0,
    }
    counts.set(playerId, stats)
  }
  return stats
}

function incrementPlayerCount(
  counts: Map<string, { playerId: string; gamerTag: string; count: number }>,
  playerId: string,
  gamerTag: string,
): void {
  const player = counts.get(playerId)
  if (player) {
    player.count += 1
  } else {
    counts.set(playerId, { playerId, gamerTag, count: 1 })
  }
}

function topPlayerCounts(
  counts: Map<string, { playerId: string; gamerTag: string; count: number }>,
): Array<{ playerId: string; gamerTag: string; count: number }> {
  return [...counts.values()]
    .sort((left, right) => right.count - left.count
      || left.gamerTag.localeCompare(right.gamerTag)
      || left.playerId.localeCompare(right.playerId))
    .slice(0, ROUNDS_RESULTS_LIMIT)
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
