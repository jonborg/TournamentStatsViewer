import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import Database from 'better-sqlite3'
import {
  completeDiscoveryJob,
  createDatabase,
  createDiscoveryJob,
  failDiscoveryTournament,
  finishDiscoveryTournament,
  getActiveDiscoveryJob,
  getDiscoveryCursor,
  getDiscoveryJob,
  getNextDiscoveryTournament,
  listYears,
  prepareDiscoveryJobResume,
  saveDiscoveryPage,
  saveTournament,
  startDiscoveryTournament,
} from './db.js'
import { utcYearStartUnixSeconds } from '../src/shared/utils/time.js'

test('lists available years using UTC timestamp boundaries', () => {
  const db = createDatabase(':memory:')
  try {
    const insertTournament = db.prepare(`
      INSERT INTO tournaments (id, name, slug, start_at, synced_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    insertTournament.run('t-2023', '2023', '2023', utcYearStartUnixSeconds(2024) - 1, 0)
    insertTournament.run('t-2024', '2024', '2024', utcYearStartUnixSeconds(2024), 0)
    insertTournament.run('t-2024b', '2024 duplicate', '2024b', utcYearStartUnixSeconds(2024) + 1, 0)
    insertTournament.run('t-2025', '2025', '2025', utcYearStartUnixSeconds(2025), 0)

    assert.deepEqual(listYears(db), [2025, 2024, 2023])
  } finally {
    db.close()
  }
})

test('adds event schedule and bracket progress columns to existing databases', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'tournament-stats-'))
  const filename = path.join(directory, 'legacy.sqlite')
  const legacyDb = new Database(filename)
  legacyDb.exec(`
    CREATE TABLE tournaments (id TEXT PRIMARY KEY);
    CREATE TABLE events (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      name TEXT NOT NULL,
      videogame_name TEXT
    );
    CREATE TABLE entrants (id TEXT PRIMARY KEY, event_id TEXT, placement INTEGER);
    CREATE TABLE character_selections (id TEXT PRIMARY KEY, event_id TEXT);
    INSERT INTO events (id, tournament_id, name) VALUES ('event-1', 'tournament-1', 'Singles');
    INSERT INTO entrants (id, event_id, placement) VALUES ('entrant-1', 'event-1', 1);
  `)
  legacyDb.close()

  let db: ReturnType<typeof createDatabase> | undefined
  try {
    db = createDatabase(filename)
    const columns = db.pragma('table_info(events)') as Array<{ name: string }>
    assert.ok(columns.some(({ name }) => name === 'start_at'))
    assert.ok(columns.some(({ name }) => name === 'bracket_started'))
    assert.deepEqual(
      db.prepare('SELECT start_at, bracket_started FROM events WHERE id = ?').get('event-1'),
      { start_at: null, bracket_started: 1 },
    )
  } finally {
    db?.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('persists imported stage usage and replaces it when a tournament is re-synced', () => {
  const db = createDatabase(':memory:')
  const makeTournament = (stageId: string, stageName: string) => ({
    tournament: {
      id: 't-1',
      name: 'PAA 2027',
      slug: 'paa-2027',
      startAt: utcYearStartUnixSeconds(2027),
    },
    events: [{
      id: 'e-1',
      name: 'Singles',
      startAt: null,
      videogameName: 'Example Game',
      bracketStarted: true,
      entrants: [{
        id: 'n-1',
        name: 'Player One',
        placement: 1,
        participants: [{
          id: 'participant-1',
          playerId: 'p-1',
          gamerTag: 'Player One',
          checkedIn: true,
          verified: true,
        }],
      }],
      selections: [],
      stageUsage: [{ gameId: 'g-1', stageId, stageName }],
    }],
  })

  try {
    saveTournament(db, makeTournament('stage-1', 'Stage A'))
    assert.deepEqual(
      db.prepare('SELECT stage_id, stage_name FROM game_stages').get(),
      { stage_id: 'stage-1', stage_name: 'Stage A' },
    )

    saveTournament(db, makeTournament('stage-2', 'Stage B'))
    assert.deepEqual(
      db.prepare('SELECT stage_id, stage_name FROM game_stages').get(),
      { stage_id: 'stage-2', stage_name: 'Stage B' },
    )
  } finally {
    db.close()
  }
})

test('checkpoints owner pages and resumes unfinished tournament imports', () => {
  const db = createDatabase(':memory:')
  try {
    createDiscoveryJob(db, 'job-1', 2027, ['past', 'upcoming'])
    saveDiscoveryPage(db, 'job-1', [{
      id: 't-1',
      name: 'PAA 1',
      slug: 'tournament/por-gua-abaixo-1-weekly',
      startAt: 1_800_000_000,
    }], { filterIndex: 0, page: 2 })
    saveDiscoveryPage(db, 'job-1', [
      {
        id: 't-1',
        name: 'PAA 1',
        slug: 'tournament/por-gua-abaixo-1-weekly',
        startAt: 1_800_000_000,
      },
      {
        id: 't-2',
        name: 'PAA 2',
        slug: 'tournament/por-gua-abaixo-2-weekly',
        startAt: 1_800_000_100,
      },
    ], { filterIndex: 1, page: 1 })

    assert.deepEqual(getDiscoveryCursor(db, 'job-1'), {
      cursor: { filterIndex: 1, page: 1 },
      timeFilters: ['past', 'upcoming'],
    })
    assert.equal(getDiscoveryJob(db, 'job-1')?.matchedTournamentCount, 2)

    saveDiscoveryPage(db, 'job-1', [], { filterIndex: 2, page: 1 })
    assert.equal(getDiscoveryCursor(db, 'job-1'), null)
    assert.equal(getDiscoveryJob(db, 'job-1')?.phase, 'importing')

    startDiscoveryTournament(db, 'job-1', 't-1')
    prepareDiscoveryJobResume(db, 'job-1')
    assert.equal(getNextDiscoveryTournament(db, 'job-1')?.id, 't-1')

    startDiscoveryTournament(db, 'job-1', 't-1')
    failDiscoveryTournament(db, 'job-1', 't-1', 'Tournament import failed.')
    assert.equal(getNextDiscoveryTournament(db, 'job-1')?.id, 't-2')

    startDiscoveryTournament(db, 'job-1', 't-2')
    finishDiscoveryTournament(db, 'job-1', 't-2', {
      eventCount: 2,
      entrantCount: 8,
      characterSelectionCount: 12,
    })
    completeDiscoveryJob(db, 'job-1')

    assert.equal(getActiveDiscoveryJob(db), null)
    assert.deepEqual(getDiscoveryJob(db, 'job-1'), {
      id: 'job-1',
      year: 2027,
      status: 'completed',
      phase: 'completed',
      matchedTournamentCount: 2,
      processedTournamentCount: 2,
      importedTournamentCount: 1,
      eventCount: 2,
      entrantCount: 8,
      characterSelectionCount: 12,
      currentSlug: null,
      rateLimitWaitUntil: null,
      error: null,
      failures: [{ slug: 'tournament/por-gua-abaixo-1-weekly', error: 'Tournament import failed.' }],
    })
  } finally {
    db.close()
  }
})
