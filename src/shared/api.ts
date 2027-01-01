export interface ApiStatus {
  startggConfigured: boolean
  tournamentCount: number
  years: number[]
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

export interface PlayerStats {
  id: string
  gamerTag: string
  tournamentCount: number
  tournaments: Array<{
    id: string
    name: string
    slug: string
    startAt: number | null
    events: string[]
  }>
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
  characterUsage: Array<{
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
  }>
  stageUsage: Array<{
    stageId: string
    stageName: string
    mainGames: number
    extraGames: number
    games: number
  }>
  rounds: RoundsStats
  runs: RunsStats
  upsets: UpsetsStats
  poty: PotyStats
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  const payload: unknown = await response.json()
  if (!response.ok) {
    const message = isApiError(payload)
      ? payload.error
      : `Request failed with HTTP ${response.status}.`
    throw new Error(message)
  }
  return payload as T
}

function isApiError(payload: unknown): payload is { error: string } {
  return typeof payload === 'object'
    && payload !== null
    && 'error' in payload
    && typeof payload.error === 'string'
}

export function getApiStatus(): Promise<ApiStatus> {
  return request<ApiStatus>('/api/status')
}

export function getDashboardStats(year: string): Promise<DashboardStats> {
  return request<DashboardStats>(`/api/stats?year=${encodeURIComponent(year)}`)
}

export function syncTournament(slug: string): Promise<{
  tournament: { name: string; slug: string }
  eventCount: number
  entrantCount: number
  characterSelectionCount: number
}> {
  return request('/api/tournaments/sync', {
    method: 'POST',
    body: JSON.stringify({ slug }),
  })
}

export interface DiscoveryJob {
  id: string
  year: number
  status: 'running' | 'completed' | 'failed'
  phase: 'discovering' | 'importing' | 'completed' | 'failed'
  matchedTournamentCount: number
  processedTournamentCount: number
  importedTournamentCount: number
  eventCount: number
  entrantCount: number
  characterSelectionCount: number
  failures: Array<{ slug: string; error: string }>
  currentSlug: string | null
  rateLimitWaitUntil: number | null
  error: string | null
}

export function startTournamentDiscovery(year: string): Promise<DiscoveryJob> {
  return request('/api/tournaments/discover', {
    method: 'POST',
    body: JSON.stringify({ year }),
  })
}

export function getActiveDiscoveryJob(): Promise<DiscoveryJob | null> {
  return request('/api/tournaments/discover/active')
}

export function getTournamentDiscoveryJob(id: string): Promise<DiscoveryJob> {
  return request(`/api/tournaments/discover/${encodeURIComponent(id)}`)
}
