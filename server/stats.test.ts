import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createDatabase } from './db.js'
import { getDashboardStats, parseYearFilter } from './stats.js'

const db = createDatabase(':memory:')

afterEach(() => {
  db.exec(`
    DELETE FROM character_selections;
    DELETE FROM entrant_players;
    DELETE FROM entrants;
    DELETE FROM events;
    DELETE FROM tournaments;
    DELETE FROM players;
  `)
})

test('parses supported year filters and rejects malformed values', () => {
  assert.equal(parseYearFilter('2026'), 2026)
  assert.equal(parseYearFilter('all'), 'all')
  assert.throws(() => parseYearFilter('26'), /four-digit/)
})

test('builds year-specific podium, character and player tournament statistics', () => {
  const start2026 = Math.floor(Date.UTC(2026, 0, 1) / 1000)
  const start2027 = Math.floor(Date.UTC(2027, 0, 1) / 1000)
  db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES ('t26', 'PAA 2026', 'paa-2026', ?, 1),
      ('t27', 'PAA 2027', 'paa-2027', ?, 1)
  `).run(start2026, start2027)
  db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES ('e26', 't26', 'Singles', ?, 1, 'Example Game'),
      ('e27', 't27', 'Singles', NULL, 0, 'Example Game')
  `).run(start2026 + 54_000)
  db.prepare(`INSERT INTO players (id, gamer_tag) VALUES ('p1', 'Player One')`).run()
  db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement)
    VALUES ('n26', 'e26', 'Player One', 1), ('n27', 'e27', 'Player One', 4)
  `).run()
  db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id)
    VALUES ('n26', 'p1'), ('n27', 'p1')
  `).run()
  db.prepare(`
    INSERT INTO character_selections (id, game_id, event_id, entrant_id, character_id, character_name)
    VALUES ('s26', 'g26', 'e26', 'n26', 'c1', 'Character A'),
      ('s27', 'g27', 'e27', 'n27', 'c1', 'Character A')
  `).run()

  const stats = getDashboardStats(db, 2026)
  assert.equal(stats.tournamentCount, 1)
  assert.equal(stats.eventCount, 1)
  assert.equal(stats.podiumFinishes, 1)
  assert.equal(stats.tournaments[0].events[0].startAt, start2026 + 54_000)
  assert.equal(stats.tournaments[0].events[0].bracketStarted, true)
  assert.equal(stats.players[0].tournamentCount, 1)
  assert.equal(stats.players[0].tournaments[0].name, 'PAA 2026')
  assert.deepEqual(stats.characterUsage.map(({ selections }) => selections), [1])

  const allYears = getDashboardStats(db, 'all')
  assert.equal(allYears.tournamentCount, 2)
  assert.equal(allYears.players[0].tournamentCount, 2)
  assert.equal(allYears.characterUsage[0].selections, 2)
  assert.equal(allYears.tournaments[0].events[0].bracketStarted, false)
})
