export interface TournamentImport {
  tournament: {
    id: string
    name: string
    slug: string
    startAt: number | null
  }
  events: ImportedEvent[]
}

export type DiscoveryJobStatus = 'running' | 'completed' | 'failed'
export type DiscoveryJobPhase = 'discovering' | 'importing' | 'completed' | 'failed'

export interface DiscoveryJobFailure {
  slug: string
  error: string
}

export interface DiscoveryJob {
  id: string
  year: number
  status: DiscoveryJobStatus
  phase: DiscoveryJobPhase
  matchedTournamentCount: number
  processedTournamentCount: number
  importedTournamentCount: number
  eventCount: number
  entrantCount: number
  characterSelectionCount: number
  currentSlug: string | null
  rateLimitWaitUntil: number | null
  error: string | null
  failures: DiscoveryJobFailure[]
}

export interface DiscoveryCursor {
  filterIndex: number
  page: number
}

export interface PaaTournament {
  id: string
  name: string
  slug: string
  startAt: number | null
}

export interface ImportedEvent {
  id: string
  name: string
  startAt: number | null
  videogameName: string | null
  bracketStarted: boolean
  entrants: ImportedEntrant[]
  selections: ImportedCharacterSelection[]
  stageUsage: ImportedStageUsage[]
  sets: ImportedSet[]
}

export interface ImportedSet {
  id: string
  state: number
  roundText: string | null
  bracketType: number | string | null
  isDq: boolean
  winnerEntrantId: string | null
  startedAt: number | null
  completedAt: number | null
  wentOnStream: boolean
  entrantIds: string[]
  games: ImportedGame[]
}

export interface ImportedGame {
  id: string
  orderNum: number
  winnerEntrantId: string | null
}

export interface ImportedEntrant {
  id: string
  name: string
  placement: number | null
  seed: number | null
  participants: ImportedParticipant[]
}

export interface ImportedParticipant {
  id: string
  playerId: string
  gamerTag: string
  checkedIn: boolean | null
  verified: boolean | null
}

export interface ImportedCharacterSelection {
  id: string
  gameId: string
  entrantId: string
  characterId: string
  characterName: string
}

export interface ImportedStageUsage {
  gameId: string
  stageId: string
  stageName: string
}

export interface TournamentRow {
  id: string
  name: string
  slug: string
  start_at: number | null
}

export interface EventRow {
  id: string
  name: string
  tournament_id: string
  tournament_name: string
  tournament_slug: string
  start_at: number | null
  event_start_at: number | null
  bracket_started: number
  videogame_name: string | null
}

export interface EntryRow {
  event_id: string
  event_name: string
  tournament_id: string
  tournament_name: string
  tournament_slug: string
  start_at: number | null
  entrant_id: string
  entrant_name: string
  placement: number | null
  player_id: string
  gamer_tag: string
}

export interface PodiumEntry {
  entrantId: string
  entrantName: string
  placement: number
  players: string[]
}

export interface EventStats {
  id: string
  name: string
  tournamentId: string
  tournamentName: string
  tournamentSlug: string
  startAt: number | null
  bracketStarted: boolean
  videogameName: string | null
  podiums: PodiumEntry[]
}

export interface TournamentStats {
  id: string
  name: string
  slug: string
  startAt: number | null
  events: EventStats[]
}

export interface TournamentWinStreak {
  playerId: string
  gamerTag: string
  tournamentsWon: number
  tournaments: Array<Pick<TournamentStats, 'id' | 'name' | 'slug' | 'startAt'>>
}

export interface PlayerTournament {
  id: string
  name: string
  slug: string
  startAt: number | null
  events: string[]
}

export interface PlayerStats {
  id: string
  gamerTag: string
  tournamentCount: number
  tournaments: PlayerTournament[]
}

export interface CharacterUsage {
  characterId: string
  characterName: string
  mainSelections: number
  extraSelections: number
  selections: number
  players: Array<{
    playerId: string
    gamerTag: string
    selections: number
  }>
  tournaments: Array<{
    tournamentId: string
    tournamentName: string
    tournamentSlug: string
    startAt: number | null
    mainSelections: number
    extraSelections: number
    selections: number
  }>
}

export interface StageUsage {
  stageId: string
  stageName: string
  mainGames: number
  extraGames: number
  games: number
}

export interface RoundsStats {
  grandFinals: Array<{
    playerId: string
    gamerTag: string
    participations: number
    grandFinalsWon: number
    grandFinalsWonCausingReset: number
    grandFinalResetsWon: number
    grandFinalResetsWonCausedByPlayer: number
  }>
  gameTenWins: Array<{
    setId: string
    tournamentName: string
    eventName: string
    playerId: string
    gamerTag: string
    causedReset: boolean
  }>
  topWinRate: Array<{
    playerId: string
    gamerTag: string
    wins: number
    losses: number
    winRate: number
    tournamentCount: number
  }>
  gameFiveWins: Array<{ playerId: string; gamerTag: string; wins: number }>
  gameFourWins: Array<{ playerId: string; gamerTag: string; wins: number }>
  headToHeads: Array<{
    playerOne: string
    playerTwo: string
    playerOneWins: number
    playerTwoWins: number
  }>
  longestSets: Array<{
    setId: string
    tournamentName: string
    tournamentSlug: string
    eventName: string
    players: string[]
    durationSeconds: number
    startedAt: number
    completedAt: number
    timingSource: 'set-start'
    wentOnStream: boolean
  }>
}

export interface UpsetsStats {
  topUpsets: Array<{
    setId: string
    tournamentName: string
    tournamentSlug: string
    eventName: string
    roundText: string | null
    winnerName: string
    winnerSeed: number
    loserName: string
    loserSeed: number
    upsetFactor: number
  }>
  topRuns: Array<{
    playerId: string
    gamerTag: string
    eventId: string
    tournamentName: string
    tournamentSlug: string
    eventName: string
    upsetFactor: number
    upsetWins: number
  }>
}

export interface RunsStats {
  undefeatedRuns: Array<{
    playerId: string
    gamerTag: string
    eventId: string
    tournamentName: string
    tournamentSlug: string
    tournamentStartAt: number | null
    eventName: string
    eventType: string
    setsWon: number
  }>
  longestLosersRuns: Array<{
    playerId: string
    gamerTag: string
    eventId: string
    tournamentName: string
    tournamentSlug: string
    eventName: string
    consecutiveWins: number
    startRound: string
    endRound: string
  }>
}

export interface PotyStats {
  players: Array<{
    playerId: string
    gamerTag: string
    mainEventsWon: number
    podiumsReached: number
    grandFinalsPlayed: number
    winRate: number
    setsWon: number
    totalGamesWon: number
    totalParticipations: number
    totalCharactersUsed: number
    tournaments: Array<{
      tournamentId: string
      tournamentName: string
      startAt: number | null
      setsPlayed: number
      setsWon: number
      setsDq: number
      gamesWon: number
      gamesPlayed: number
    }>
  }>
  headToHeads: Array<{
    playerOneId: string
    playerOne: string
    playerTwoId: string
    playerTwo: string
    playerOneWins: number
    playerTwoWins: number
  }>
}

export interface DashboardStats {
  year: number | 'all'
  tournamentCount: number
  distinctMainEventWinners: number
  distinctCharacterCount: number
  setsPlayed: number
  gamesPlayed: number
  eventCount: number
  podiumFinishes: number
  tournaments: TournamentStats[]
  tournamentWinStreaks: TournamentWinStreak[]
  players: PlayerStats[]
  characterUsage: CharacterUsage[]
  stageUsage: StageUsage[]
  rounds: RoundsStats
  runs: RunsStats
  upsets: UpsetsStats
  poty: PotyStats
}
