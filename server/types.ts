export interface TournamentImport {
  tournament: {
    id: string
    name: string
    slug: string
    startAt: number | null
  }
  events: ImportedEvent[]
}

export interface ImportedEvent {
  id: string
  name: string
  videogameName: string | null
  entrants: ImportedEntrant[]
  selections: ImportedCharacterSelection[]
}

export interface ImportedEntrant {
  id: string
  name: string
  placement: number | null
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
  selections: number
}

export interface DashboardStats {
  year: number | 'all'
  tournamentCount: number
  eventCount: number
  podiumFinishes: number
  tournaments: TournamentStats[]
  players: PlayerStats[]
  characterUsage: CharacterUsage[]
}
