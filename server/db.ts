import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import type { EntryRow, EventRow, TournamentImport } from './types.js'

export function createDatabase(filename: string): Database.Database {
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(filename), { recursive: true })
  }

  const db = new Database(filename)
  db.pragma('foreign_keys = ON')
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      start_at INTEGER,
      synced_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      videogame_name TEXT
    );

    CREATE TABLE IF NOT EXISTS entrants (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      placement INTEGER
    );

    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      gamer_tag TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entrant_players (
      entrant_id TEXT NOT NULL REFERENCES entrants(id) ON DELETE CASCADE,
      player_id TEXT NOT NULL REFERENCES players(id),
      checked_in INTEGER,
      verified INTEGER,
      PRIMARY KEY (entrant_id, player_id)
    );

    CREATE TABLE IF NOT EXISTS character_selections (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      entrant_id TEXT NOT NULL REFERENCES entrants(id) ON DELETE CASCADE,
      character_id TEXT NOT NULL,
      character_name TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS events_tournament_id_idx
      ON events(tournament_id);
    CREATE INDEX IF NOT EXISTS entrants_event_id_idx
      ON entrants(event_id);
    CREATE INDEX IF NOT EXISTS entrant_players_player_id_idx
      ON entrant_players(player_id);
    CREATE INDEX IF NOT EXISTS character_selections_event_id_idx
      ON character_selections(event_id);
  `)

  return db
}

export function saveTournament(db: Database.Database, data: TournamentImport): void {
  const transaction = db.transaction((tournament: TournamentImport) => {
    db.prepare('DELETE FROM tournaments WHERE slug = ? OR id = ?').run(
      tournament.tournament.slug,
      tournament.tournament.id,
    )
    db.prepare(`
      INSERT INTO tournaments (id, name, slug, start_at, synced_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      tournament.tournament.id,
      tournament.tournament.name,
      tournament.tournament.slug,
      tournament.tournament.startAt,
      Math.floor(Date.now() / 1000),
    )

    const insertEvent = db.prepare(`
      INSERT INTO events (id, tournament_id, name, videogame_name)
      VALUES (?, ?, ?, ?)
    `)
    const insertEntrant = db.prepare(`
      INSERT INTO entrants (id, event_id, name, placement)
      VALUES (?, ?, ?, ?)
    `)
    const insertPlayer = db.prepare(`
      INSERT INTO players (id, gamer_tag)
      VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET gamer_tag = excluded.gamer_tag
    `)
    const insertEntrantPlayer = db.prepare(`
      INSERT OR REPLACE INTO entrant_players
        (entrant_id, player_id, checked_in, verified)
      VALUES (?, ?, ?, ?)
    `)
    const insertSelection = db.prepare(`
      INSERT INTO character_selections
        (id, game_id, event_id, entrant_id, character_id, character_name)
      VALUES (?, ?, ?, ?, ?, ?)
    `)

    for (const event of tournament.events) {
      insertEvent.run(
        event.id,
        tournament.tournament.id,
        event.name,
        event.videogameName,
      )

      for (const entrant of event.entrants) {
        insertEntrant.run(entrant.id, event.id, entrant.name, entrant.placement)
        for (const participant of entrant.participants) {
          insertPlayer.run(participant.playerId, participant.gamerTag)
          insertEntrantPlayer.run(
            entrant.id,
            participant.playerId,
            participant.checkedIn === null ? null : Number(participant.checkedIn),
            participant.verified === null ? null : Number(participant.verified),
          )
        }
      }

      for (const selection of event.selections) {
        insertSelection.run(
          selection.id,
          selection.gameId,
          event.id,
          selection.entrantId,
          selection.characterId,
          selection.characterName,
        )
      }
    }
  })

  transaction(data)
}

export function countTournaments(db: Database.Database): number {
  const row = db.prepare('SELECT COUNT(*) AS count FROM tournaments').get() as { count: number }
  return row.count
}

export function listTournaments(db: Database.Database) {
  return db.prepare(`
    SELECT id, name, slug, start_at
    FROM tournaments
    ORDER BY start_at DESC, name COLLATE NOCASE
  `).all() as Array<{ id: string; name: string; slug: string; start_at: number | null }>
}

export function listYears(db: Database.Database): number[] {
  const rows = db.prepare(`
    SELECT DISTINCT CAST(strftime('%Y', start_at, 'unixepoch') AS INTEGER) AS year
    FROM tournaments
    WHERE start_at IS NOT NULL
    ORDER BY year DESC
  `).all() as Array<{ year: number | null }>
  return rows.flatMap(({ year }) => year === null ? [] : [year])
}

export function getEvents(db: Database.Database): EventRow[] {
  return db.prepare(`
    SELECT e.id, e.name, e.tournament_id, t.name AS tournament_name,
      t.slug AS tournament_slug, t.start_at, e.videogame_name
    FROM events e
    JOIN tournaments t ON t.id = e.tournament_id
    ORDER BY t.start_at DESC, e.name COLLATE NOCASE
  `).all() as EventRow[]
}

export function getEntries(db: Database.Database): EntryRow[] {
  return db.prepare(`
    SELECT e.id AS event_id, e.name AS event_name,
      t.id AS tournament_id, t.name AS tournament_name,
      t.slug AS tournament_slug, t.start_at,
      n.id AS entrant_id, n.name AS entrant_name, n.placement,
      p.id AS player_id, p.gamer_tag
    FROM entrants n
    JOIN events e ON e.id = n.event_id
    JOIN tournaments t ON t.id = e.tournament_id
    JOIN entrant_players ep ON ep.entrant_id = n.id
    JOIN players p ON p.id = ep.player_id
    ORDER BY t.start_at DESC, e.name COLLATE NOCASE, n.placement
  `).all() as EntryRow[]
}

export function getCharacterSelections(db: Database.Database) {
  return db.prepare(`
    SELECT c.character_id, c.character_name, t.start_at
    FROM character_selections c
    JOIN events e ON e.id = c.event_id
    JOIN tournaments t ON t.id = e.tournament_id
  `).all() as Array<{
    character_id: string
    character_name: string
    start_at: number | null
  }>
}

