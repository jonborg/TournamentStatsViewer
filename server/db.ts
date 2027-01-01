import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import type {
  DiscoveryCursor,
  DiscoveryJob,
  DiscoveryJobFailure,
  EntryRow,
  EventRow,
  PaaTournament,
  TournamentImport,
} from './types.js'
import {
  currentUnixTimestamp,
  utcYearFromUnixSeconds,
} from '../src/shared/utils/time.js'

interface DiscoveryJobRow {
  id: string
  year: number
  status: DiscoveryJob['status']
  phase: DiscoveryJob['phase']
  time_filters_json: string
  filter_index: number
  next_page: number
  matched_tournament_count: number
  processed_tournament_count: number
  imported_tournament_count: number
  event_count: number
  entrant_count: number
  character_selection_count: number
  current_slug: string | null
  rate_limit_wait_until: number | null
  error: string | null
}

interface DiscoveryJobTournamentRow extends PaaTournament {
  status: 'pending' | 'importing' | 'completed' | 'failed'
}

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
      start_at INTEGER,
      bracket_started INTEGER NOT NULL DEFAULT 0,
      videogame_name TEXT
    );

    CREATE TABLE IF NOT EXISTS entrants (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      placement INTEGER,
      seed INTEGER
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

    CREATE TABLE IF NOT EXISTS game_stages (
      game_id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      stage_id TEXT NOT NULL,
      stage_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sets (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      state INTEGER NOT NULL,
      round_text TEXT,
      bracket_type TEXT,
      is_dq INTEGER NOT NULL DEFAULT 0,
      winner_entrant_id TEXT REFERENCES entrants(id) ON DELETE SET NULL,
      started_at INTEGER,
      completed_at INTEGER,
      went_on_stream INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS set_entrants (
      set_id TEXT NOT NULL REFERENCES sets(id) ON DELETE CASCADE,
      entrant_id TEXT NOT NULL REFERENCES entrants(id) ON DELETE CASCADE,
      PRIMARY KEY (set_id, entrant_id)
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      set_id TEXT NOT NULL REFERENCES sets(id) ON DELETE CASCADE,
      order_num INTEGER NOT NULL,
      winner_entrant_id TEXT REFERENCES entrants(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS discovery_jobs (
      id TEXT PRIMARY KEY,
      year INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
      phase TEXT NOT NULL CHECK (phase IN ('discovering', 'importing', 'completed', 'failed')),
      time_filters_json TEXT NOT NULL,
      filter_index INTEGER NOT NULL DEFAULT 0,
      next_page INTEGER NOT NULL DEFAULT 1,
      matched_tournament_count INTEGER NOT NULL DEFAULT 0,
      processed_tournament_count INTEGER NOT NULL DEFAULT 0,
      imported_tournament_count INTEGER NOT NULL DEFAULT 0,
      event_count INTEGER NOT NULL DEFAULT 0,
      entrant_count INTEGER NOT NULL DEFAULT 0,
      character_selection_count INTEGER NOT NULL DEFAULT 0,
      current_slug TEXT,
      rate_limit_wait_until INTEGER,
      error TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS discovery_jobs_one_active_idx
      ON discovery_jobs(status) WHERE status = 'running';

    CREATE TABLE IF NOT EXISTS discovery_job_tournaments (
      job_id TEXT NOT NULL REFERENCES discovery_jobs(id) ON DELETE CASCADE,
      tournament_id TEXT NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      start_at INTEGER,
      ordinal INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'importing', 'completed', 'failed')),
      error TEXT,
      PRIMARY KEY (job_id, tournament_id),
      UNIQUE (job_id, ordinal)
    );

    CREATE INDEX IF NOT EXISTS events_tournament_id_idx
      ON events(tournament_id);
    CREATE INDEX IF NOT EXISTS entrants_event_id_idx
      ON entrants(event_id);
    CREATE INDEX IF NOT EXISTS entrant_players_player_id_idx
      ON entrant_players(player_id);
    CREATE INDEX IF NOT EXISTS character_selections_event_id_idx
      ON character_selections(event_id);
    CREATE INDEX IF NOT EXISTS sets_event_id_idx
      ON sets(event_id);
    CREATE INDEX IF NOT EXISTS set_entrants_entrant_id_idx
      ON set_entrants(entrant_id);
    CREATE INDEX IF NOT EXISTS games_set_id_idx
      ON games(set_id);
  `)

  const eventColumns = db.pragma('table_info(events)') as Array<{ name: string }>
  const entrantColumns = db.pragma('table_info(entrants)') as Array<{ name: string }>
  const setColumns = db.pragma('table_info(sets)') as Array<{ name: string }>
  if (!entrantColumns.some(({ name }) => name === 'seed')) {
    db.exec('ALTER TABLE entrants ADD COLUMN seed INTEGER')
  }
  if (!setColumns.some(({ name }) => name === 'bracket_type')) {
    db.exec('ALTER TABLE sets ADD COLUMN bracket_type TEXT')
  }
  if (!setColumns.some(({ name }) => name === 'is_dq')) {
    db.exec('ALTER TABLE sets ADD COLUMN is_dq INTEGER NOT NULL DEFAULT 0')
  }
  if (!setColumns.some(({ name }) => name === 'went_on_stream')) {
    db.exec('ALTER TABLE sets ADD COLUMN went_on_stream INTEGER NOT NULL DEFAULT 0')
  }
  if (!eventColumns.some(({ name }) => name === 'start_at')) {
    db.exec('ALTER TABLE events ADD COLUMN start_at INTEGER')
  }
  if (!eventColumns.some(({ name }) => name === 'bracket_started')) {
    db.exec('ALTER TABLE events ADD COLUMN bracket_started INTEGER NOT NULL DEFAULT 0')
    db.exec(`
      UPDATE events
      SET bracket_started = 1
      WHERE EXISTS (
        SELECT 1 FROM entrants
        WHERE entrants.event_id = events.id AND entrants.placement IS NOT NULL
      ) OR EXISTS (
        SELECT 1 FROM character_selections
        WHERE character_selections.event_id = events.id
      )
    `)
  }

  return db
}

function mapDiscoveryJob(db: Database.Database, row: DiscoveryJobRow): DiscoveryJob {
  const failures = db.prepare(`
    SELECT slug, error
    FROM discovery_job_tournaments
    WHERE job_id = ? AND status = 'failed'
    ORDER BY ordinal
  `).all(row.id) as Array<{ slug: string; error: string | null }>

  return {
    id: row.id,
    year: row.year,
    status: row.status,
    phase: row.phase,
    matchedTournamentCount: row.matched_tournament_count,
    processedTournamentCount: row.processed_tournament_count,
    importedTournamentCount: row.imported_tournament_count,
    eventCount: row.event_count,
    entrantCount: row.entrant_count,
    characterSelectionCount: row.character_selection_count,
    currentSlug: row.current_slug,
    rateLimitWaitUntil: row.rate_limit_wait_until,
    error: row.error,
    failures: failures.map(({ slug, error }): DiscoveryJobFailure => ({
      slug,
      error: error ?? 'Tournament import failed without an error message.',
    })),
  }
}

function getDiscoveryJobRow(db: Database.Database, id: string): DiscoveryJobRow | undefined {
  return db.prepare('SELECT * FROM discovery_jobs WHERE id = ?').get(id) as DiscoveryJobRow | undefined
}

export function createDiscoveryJob(
  db: Database.Database,
  id: string,
  year: number,
  timeFilters: Array<'past' | 'upcoming'>,
): DiscoveryJob {
  db.prepare(`
    INSERT INTO discovery_jobs (id, year, status, phase, time_filters_json)
    VALUES (?, ?, 'running', 'discovering', ?)
  `).run(id, year, JSON.stringify(timeFilters))
  const row = getDiscoveryJobRow(db, id)
  if (!row) throw new Error('Could not create tournament discovery job.')
  return mapDiscoveryJob(db, row)
}

export function getDiscoveryJob(db: Database.Database, id: string): DiscoveryJob | null {
  const row = getDiscoveryJobRow(db, id)
  return row ? mapDiscoveryJob(db, row) : null
}

export function getActiveDiscoveryJob(db: Database.Database): DiscoveryJob | null {
  const row = db.prepare(`
    SELECT * FROM discovery_jobs
    WHERE status = 'running'
    ORDER BY rowid DESC
    LIMIT 1
  `).get() as DiscoveryJobRow | undefined
  return row ? mapDiscoveryJob(db, row) : null
}

export function getDiscoveryCursor(db: Database.Database, id: string): {
  cursor: DiscoveryCursor
  timeFilters: Array<'past' | 'upcoming'>
} | null {
  const row = getDiscoveryJobRow(db, id)
  if (!row || row.phase !== 'discovering') return null
  const parsedFilters: unknown = JSON.parse(row.time_filters_json)
  if (
    !Array.isArray(parsedFilters)
    || !parsedFilters.every(
      (filter): filter is 'past' | 'upcoming' => filter === 'past' || filter === 'upcoming',
    )
  ) {
    throw new Error(`Discovery job ${id} has an invalid time-filter checkpoint.`)
  }
  return {
    cursor: { filterIndex: row.filter_index, page: row.next_page },
    timeFilters: parsedFilters,
  }
}

export function saveDiscoveryPage(
  db: Database.Database,
  id: string,
  tournaments: PaaTournament[],
  cursor: DiscoveryCursor,
): void {
  const transaction = db.transaction(() => {
    const current = getDiscoveryJobRow(db, id)
    if (!current || current.status !== 'running' || current.phase !== 'discovering') return
    const existing = db.prepare(`
      SELECT COALESCE(MAX(ordinal), -1) + 1 AS next_ordinal
      FROM discovery_job_tournaments
      WHERE job_id = ?
    `).get(id) as { next_ordinal: number }
    const insert = db.prepare(`
      INSERT OR IGNORE INTO discovery_job_tournaments
        (job_id, tournament_id, name, slug, start_at, ordinal, status)
      VALUES (?, ?, ?, ?, ?, ?, 'pending')
    `)
    let nextOrdinal = existing.next_ordinal
    for (const tournament of tournaments) {
      const result = insert.run(
        id,
        tournament.id,
        tournament.name,
        tournament.slug,
        tournament.startAt,
        nextOrdinal,
      )
      if (result.changes > 0) nextOrdinal += 1
    }

    const filters = JSON.parse(current.time_filters_json) as unknown[]
    const discoveryComplete = cursor.filterIndex >= filters.length
    db.prepare(`
      UPDATE discovery_jobs
      SET filter_index = ?,
          next_page = ?,
          matched_tournament_count = (
            SELECT COUNT(*) FROM discovery_job_tournaments WHERE job_id = ?
          ),
          phase = ?,
          current_slug = NULL,
          rate_limit_wait_until = NULL
      WHERE id = ?
    `).run(
      cursor.filterIndex,
      cursor.page,
      id,
      discoveryComplete ? 'importing' : 'discovering',
      id,
    )
  })
  transaction()
}

export function setDiscoveryJobImporting(db: Database.Database, id: string): void {
  db.prepare(`
    UPDATE discovery_jobs
    SET phase = 'importing', rate_limit_wait_until = NULL
    WHERE id = ? AND status = 'running'
  `).run(id)
}

export function getNextDiscoveryTournament(
  db: Database.Database,
  id: string,
): DiscoveryJobTournamentRow | null {
  const row = db.prepare(`
    SELECT tournament_id AS id, name, slug, start_at AS startAt, status
    FROM discovery_job_tournaments
    WHERE job_id = ? AND status IN ('pending', 'importing')
    ORDER BY ordinal
    LIMIT 1
  `).get(id) as (Omit<DiscoveryJobTournamentRow, 'id'> & { id: string }) | undefined
  if (!row) return null
  return { ...row, id: row.id }
}

export function startDiscoveryTournament(db: Database.Database, id: string, tournamentId: string): void {
  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE discovery_job_tournaments
      SET status = 'importing', error = NULL
      WHERE job_id = ? AND tournament_id = ? AND status IN ('pending', 'importing')
    `).run(id, tournamentId)
    db.prepare(`
      UPDATE discovery_jobs
      SET phase = 'importing',
          current_slug = (
            SELECT slug FROM discovery_job_tournaments
            WHERE job_id = ? AND tournament_id = ?
          ),
          rate_limit_wait_until = NULL
      WHERE id = ? AND status = 'running'
    `).run(id, tournamentId, id)
  })
  transaction()
}

export function finishDiscoveryTournament(
  db: Database.Database,
  id: string,
  tournamentId: string,
  counts: { eventCount: number; entrantCount: number; characterSelectionCount: number },
): void {
  const transaction = db.transaction(() => {
    const result = db.prepare(`
      UPDATE discovery_job_tournaments
      SET status = 'completed', error = NULL
      WHERE job_id = ? AND tournament_id = ? AND status = 'importing'
    `).run(id, tournamentId)
    if (result.changes === 0) return
    db.prepare(`
      UPDATE discovery_jobs
      SET processed_tournament_count = processed_tournament_count + 1,
          imported_tournament_count = imported_tournament_count + 1,
          event_count = event_count + ?,
          entrant_count = entrant_count + ?,
          character_selection_count = character_selection_count + ?,
          current_slug = NULL,
          rate_limit_wait_until = NULL
      WHERE id = ?
    `).run(
      counts.eventCount,
      counts.entrantCount,
      counts.characterSelectionCount,
      id,
    )
  })
  transaction()
}

export function failDiscoveryTournament(
  db: Database.Database,
  id: string,
  tournamentId: string,
  error: string,
): void {
  const transaction = db.transaction(() => {
    const result = db.prepare(`
      UPDATE discovery_job_tournaments
      SET status = 'failed', error = ?
      WHERE job_id = ? AND tournament_id = ? AND status IN ('pending', 'importing')
    `).run(error, id, tournamentId)
    if (result.changes === 0) return
    db.prepare(`
      UPDATE discovery_jobs
      SET processed_tournament_count = processed_tournament_count + 1,
          current_slug = NULL,
          rate_limit_wait_until = NULL
      WHERE id = ?
    `).run(id)
  })
  transaction()
}

export function completeDiscoveryJob(db: Database.Database, id: string): void {
  db.prepare(`
    UPDATE discovery_jobs
    SET status = 'completed', phase = 'completed',
        current_slug = NULL, rate_limit_wait_until = NULL, error = NULL
    WHERE id = ? AND status = 'running'
  `).run(id)
}

export function failDiscoveryJob(db: Database.Database, id: string, error: string): void {
  db.prepare(`
    UPDATE discovery_jobs
    SET status = 'failed', phase = 'failed',
        current_slug = NULL, rate_limit_wait_until = NULL, error = ?
    WHERE id = ? AND status = 'running'
  `).run(error, id)
}

export function setDiscoveryRateLimitWaitUntil(
  db: Database.Database,
  id: string,
  waitUntil: number | null,
): void {
  db.prepare(`
    UPDATE discovery_jobs
    SET rate_limit_wait_until = ?
    WHERE id = ? AND status = 'running'
  `).run(waitUntil, id)
}

export function prepareDiscoveryJobResume(db: Database.Database, id: string): void {
  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE discovery_job_tournaments
      SET status = 'pending'
      WHERE job_id = ? AND status = 'importing'
    `).run(id)
    db.prepare(`
      UPDATE discovery_jobs
      SET current_slug = NULL
      WHERE id = ? AND status = 'running'
    `).run(id)
  })
  transaction()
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
      currentUnixTimestamp(),
    )

    const insertEvent = db.prepare(`
      INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const insertEntrant = db.prepare(`
      INSERT INTO entrants (id, event_id, name, placement, seed)
      VALUES (?, ?, ?, ?, ?)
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
    const insertStage = db.prepare(`
      INSERT INTO game_stages (game_id, event_id, stage_id, stage_name)
      VALUES (?, ?, ?, ?)
    `)
    const insertSet = db.prepare(`
      INSERT INTO sets
        (id, event_id, state, round_text, bracket_type, is_dq, winner_entrant_id, started_at, completed_at, went_on_stream)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertSetEntrant = db.prepare(`
      INSERT OR IGNORE INTO set_entrants (set_id, entrant_id)
      VALUES (?, ?)
    `)
    const insertGame = db.prepare(`
      INSERT INTO games (id, set_id, order_num, winner_entrant_id)
      VALUES (?, ?, ?, ?)
    `)

    for (const event of tournament.events) {
      insertEvent.run(
        event.id,
        tournament.tournament.id,
        event.name,
        event.startAt,
        Number(event.bracketStarted),
        event.videogameName,
      )

      for (const entrant of event.entrants) {
        insertEntrant.run(entrant.id, event.id, entrant.name, entrant.placement, entrant.seed)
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

      for (const set of event.sets) {
        insertSet.run(
          set.id,
          event.id,
          set.state,
          set.roundText,
          set.bracketType,
          Number(set.isDq),
          set.winnerEntrantId,
          set.startedAt,
          set.completedAt,
          Number(set.wentOnStream),
        )
        for (const entrantId of set.entrantIds) {
          insertSetEntrant.run(set.id, entrantId)
        }
        for (const game of set.games) {
          insertGame.run(game.id, set.id, game.orderNum, game.winnerEntrantId)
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

      for (const stage of event.stageUsage) {
        insertStage.run(stage.gameId, event.id, stage.stageId, stage.stageName)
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
    SELECT DISTINCT start_at
    FROM tournaments
    WHERE start_at IS NOT NULL
  `).all() as Array<{ start_at: number }>
  const years = new Set<number>()
  for (const { start_at } of rows) {
    const year = utcYearFromUnixSeconds(start_at)
    if (year !== null) years.add(year)
  }
  return [...years].sort((left, right) => right - left)
}

export function getEvents(db: Database.Database): EventRow[] {
  return db.prepare(`
    SELECT e.id, e.name, e.tournament_id, t.name AS tournament_name,
      t.slug AS tournament_slug, t.start_at, e.start_at AS event_start_at,
      e.bracket_started, e.videogame_name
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
    SELECT c.id AS selection_id, c.character_id, c.character_name, p.id AS player_id,
      p.gamer_tag, e.name AS event_name, e.start_at AS event_start_at,
      t.id AS tournament_id, t.name AS tournament_name,
      t.slug AS tournament_slug, t.start_at
    FROM character_selections c
    JOIN events e ON e.id = c.event_id
    JOIN tournaments t ON t.id = e.tournament_id
    LEFT JOIN entrant_players ep ON ep.entrant_id = c.entrant_id
    LEFT JOIN players p ON p.id = ep.player_id
  `).all() as Array<{
    selection_id: string
    character_id: string
    character_name: string
    player_id: string | null
    gamer_tag: string | null
    event_name: string
    event_start_at: number | null
    tournament_id: string
    tournament_name: string
    tournament_slug: string
    start_at: number | null
  }>
}

export function getStageSelections(db: Database.Database) {
  return db.prepare(`
    SELECT s.stage_id, s.stage_name, e.name AS event_name,
      e.start_at AS event_start_at, t.start_at
    FROM game_stages s
    JOIN events e ON e.id = s.event_id
    JOIN tournaments t ON t.id = e.tournament_id
  `).all() as Array<{
    stage_id: string
    stage_name: string
    event_name: string
    event_start_at: number | null
    start_at: number | null
  }>
}

export interface RoundSetRow {
  id: string
  event_id: string
  event_name: string
  event_start_at: number | null
  tournament_id: string
  tournament_name: string
  tournament_slug: string
  tournament_start_at: number | null
  state: number
  round_text: string | null
  bracket_type: number | string | null
  is_dq: number
  winner_entrant_id: string | null
  started_at: number | null
  completed_at: number | null
  went_on_stream: number
}

export function getRoundSets(db: Database.Database): RoundSetRow[] {
  return db.prepare(`
    SELECT s.id, s.event_id, e.name AS event_name, e.start_at AS event_start_at,
      t.id AS tournament_id, t.name AS tournament_name, t.slug AS tournament_slug,
      t.start_at AS tournament_start_at, s.state, s.round_text, s.bracket_type,
      s.is_dq, s.winner_entrant_id, s.started_at, s.completed_at, s.went_on_stream
    FROM sets s
    JOIN events e ON e.id = s.event_id
    JOIN tournaments t ON t.id = e.tournament_id
    ORDER BY t.start_at DESC, e.name COLLATE NOCASE
  `).all() as RoundSetRow[]
}

export function getUpsetSetEntrants(db: Database.Database): Array<{
  set_id: string
  entrant_id: string
  entrant_name: string
  seed: number | null
  player_id: string | null
  gamer_tag: string | null
}> {
  return db.prepare(`
    SELECT se.set_id, n.id AS entrant_id, n.name AS entrant_name, n.seed,
      p.id AS player_id, p.gamer_tag
    FROM set_entrants se
    JOIN entrants n ON n.id = se.entrant_id
    LEFT JOIN entrant_players ep ON ep.entrant_id = n.id
    LEFT JOIN players p ON p.id = ep.player_id
    ORDER BY n.name COLLATE NOCASE, p.gamer_tag COLLATE NOCASE
  `).all() as Array<{
    set_id: string
    entrant_id: string
    entrant_name: string
    seed: number | null
    player_id: string | null
    gamer_tag: string | null
  }>
}

export function getRoundSetEntrants(db: Database.Database): Array<{
  set_id: string
  entrant_id: string
  player_id: string
  gamer_tag: string
}> {
  return db.prepare(`
    SELECT se.set_id, n.id AS entrant_id, p.id AS player_id, p.gamer_tag
    FROM set_entrants se
    JOIN entrants n ON n.id = se.entrant_id
    JOIN entrant_players ep ON ep.entrant_id = n.id
    JOIN players p ON p.id = ep.player_id
    ORDER BY p.gamer_tag COLLATE NOCASE
  `).all() as Array<{
    set_id: string
    entrant_id: string
    player_id: string
    gamer_tag: string
  }>
}

export function getRoundGames(db: Database.Database): Array<{
  set_id: string
  order_num: number
  winner_entrant_id: string | null
}> {
  return db.prepare(`
    SELECT set_id, order_num, winner_entrant_id
    FROM games
    ORDER BY set_id, order_num
  `).all() as Array<{
    set_id: string
    order_num: number
    winner_entrant_id: string | null
  }>
}

