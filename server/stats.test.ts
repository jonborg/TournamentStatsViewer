import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createDatabase } from './db.js'
import { getDashboardStats, parseYearFilter } from './stats.js'
import { tournamentEditionLabel } from '../src/shared/utils/tournamentEdition.js'

const db = createDatabase(':memory:')

afterEach(() => {
  db.exec(`
    DELETE FROM character_selections;
    DELETE FROM game_stages;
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

test('formats tournament edition links and falls back when a slug has no edition', () => {
  assert.equal(
    tournamentEditionLabel('Por Água Abaixo #22 - Gala', 'tournament/por-gua-abaixo-22-gala'),
    '#22',
  )
  assert.equal(tournamentEditionLabel('Other tournament', 'other-event'), 'Other tournament')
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
  db.prepare(`
    INSERT INTO players (id, gamer_tag)
    VALUES ('p1', 'Player One'), ('p2', 'Player Two')
  `).run()
  db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement)
    VALUES ('n26', 'e26', 'Player One', 1), ('n27', 'e27', 'Player One', 1)
  `).run()
  db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id)
    VALUES ('n26', 'p1'), ('n26', 'p2'), ('n27', 'p1')
  `).run()
  db.prepare(`
    INSERT INTO character_selections (id, game_id, event_id, entrant_id, character_id, character_name)
    VALUES ('s26', 'g26', 'e26', 'n26', 'c1', 'Character A'),
      ('s26b', 'g26b', 'e26', 'n26', 'c1', 'Character A'),
      ('s27', 'g27', 'e27', 'n27', 'c1', 'Character A')
  `).run()
  db.prepare(`
    INSERT INTO game_stages (game_id, event_id, stage_id, stage_name)
    VALUES ('g26', 'e26', 'stage-1', 'Stage A'),
      ('g26b', 'e26', 'stage-1', 'Stage A'),
      ('g27', 'e27', 'stage-2', 'Stage B')
  `).run()

  const stats = getDashboardStats(db, 2026)
  assert.equal(stats.tournamentCount, 1)
  assert.equal(stats.eventCount, 1)
  assert.equal(stats.podiumFinishes, 1)
  assert.equal(stats.tournaments[0].events[0].startAt, start2026 + 54_000)
  assert.equal(stats.tournaments[0].events[0].bracketStarted, true)
  assert.equal(stats.players[0].tournamentCount, 1)
  assert.equal(stats.players[0].tournaments[0].name, 'PAA 2026')
  assert.deepEqual(stats.characterUsage.map(({ selections }) => selections), [2])
  assert.equal(stats.characterUsage[0].mainSelections, 2)
  assert.equal(stats.characterUsage[0].extraSelections, 0)
  assert.deepEqual(stats.characterUsage[0].players.map(({ gamerTag, selections }) => ({
    gamerTag,
    selections,
  })), [
    { gamerTag: 'Player One', selections: 2 },
    { gamerTag: 'Player Two', selections: 2 },
  ])
  assert.deepEqual(stats.characterUsage[0].tournaments.map(({
    tournamentName,
    mainSelections,
    extraSelections,
    selections,
  }) => ({ tournamentName, mainSelections, extraSelections, selections })), [{
    tournamentName: 'PAA 2026',
    mainSelections: 2,
    extraSelections: 0,
    selections: 2,
  }])
  assert.deepEqual(stats.stageUsage, [{
    stageId: 'stage-1',
    stageName: 'Stage A',
    mainGames: 2,
    extraGames: 0,
    games: 2,
  }])

  const allYears = getDashboardStats(db, 'all')
  assert.equal(allYears.tournamentCount, 2)
  assert.equal(allYears.players[0].tournamentCount, 2)
  assert.deepEqual(allYears.players.map(({ gamerTag, tournamentCount }) => ({
    gamerTag,
    tournamentCount,
  })), [
    { gamerTag: 'Player One', tournamentCount: 2 },
    { gamerTag: 'Player Two', tournamentCount: 1 },
  ])
  assert.equal(allYears.characterUsage[0].selections, 3)
  assert.equal(allYears.characterUsage[0].mainSelections, 2)
  assert.equal(allYears.characterUsage[0].extraSelections, 1)
  assert.deepEqual(
    allYears.characterUsage[0].tournaments.map(({
      tournamentName,
      mainSelections,
      extraSelections,
      selections,
    }) => ({ tournamentName, mainSelections, extraSelections, selections })),
    [
      { tournamentName: 'PAA 2027', mainSelections: 0, extraSelections: 1, selections: 1 },
      { tournamentName: 'PAA 2026', mainSelections: 2, extraSelections: 0, selections: 2 },
    ],
  )
  assert.deepEqual(allYears.stageUsage.map(({ mainGames, extraGames, games }) => ({
    mainGames,
    extraGames,
    games,
  })), [
    { mainGames: 2, extraGames: 0, games: 2 },
    { mainGames: 0, extraGames: 1, games: 1 },
  ])
  assert.equal(allYears.tournaments[0].events[0].bracketStarted, false)
  assert.equal(allYears.eventCount, 1)
  assert.equal(allYears.podiumFinishes, 1)
})
