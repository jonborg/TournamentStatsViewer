import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createDatabase } from './db.js'
import { getDashboardStats, parseYearFilter } from './stats.js'
import { tournamentEditionLabel } from '../src/shared/utils/tournamentEdition.js'

const db = createDatabase(':memory:')

afterEach(() => {
  db.exec(`
    DELETE FROM games;
    DELETE FROM set_entrants;
    DELETE FROM sets;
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
  assert.deepEqual(stats.rounds, {
    grandFinals: [],
    gameFiveWins: [],
    gameFourWins: [],
    headToHeads: [],
    longestSets: [],
  })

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

test('builds top-ten Rounds rankings from completed sets in the selected year', () => {
  const start2026 = Math.floor(Date.UTC(2026, 0, 1) / 1000)
  const start2027 = Math.floor(Date.UTC(2027, 0, 1) / 1000)
  db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES ('rounds-26', 'PAA 2026', 'paa-2026', ?, 1),
      ('rounds-27', 'PAA 2027', 'paa-2027', ?, 1)
  `).run(start2026, start2027)
  db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES ('main-26', 'rounds-26', 'Singles', ?, 1, 'Example Game'),
      ('extra-26', 'rounds-26', 'Amateur Bracket', ?, 1, 'Example Game'),
      ('main-27', 'rounds-27', 'Singles', ?, 1, 'Example Game')
  `).run(start2026 + 54_000, start2026 + 54_000, start2027 + 54_000)

  const insertPlayer = db.prepare('INSERT INTO players (id, gamer_tag) VALUES (?, ?)')
  const insertEntrant = db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement) VALUES (?, ?, ?, 1)
  `)
  const linkPlayer = db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id) VALUES (?, ?)
  `)
  for (let index = 1; index <= 12; index += 1) {
    const playerId = `round-player-${index}`
    const entrantId = `round-entrant-${index}`
    const gamerTag = `Player ${String(index).padStart(2, '0')}`
    insertPlayer.run(playerId, gamerTag)
    insertEntrant.run(entrantId, 'main-26', gamerTag)
    linkPlayer.run(entrantId, playerId)
  }
  insertEntrant.run('extra-n1', 'extra-26', 'Player 01')
  linkPlayer.run('extra-n1', 'round-player-3')
  insertEntrant.run('year27-n1', 'main-27', 'Player 01')
  linkPlayer.run('year27-n1', 'round-player-1')

  const insertSet = db.prepare(`
    INSERT INTO sets
      (id, event_id, state, round_text, is_dq, winner_entrant_id, started_at, completed_at, went_on_stream)
    VALUES (?, ?, 3, ?, ?, ?, ?, ?, ?)
  `)
  const insertSetEntrant = db.prepare('INSERT INTO set_entrants (set_id, entrant_id) VALUES (?, ?)')
  const insertGame = db.prepare(`
    INSERT INTO games (id, set_id, order_num, winner_entrant_id) VALUES (?, ?, ?, ?)
  `)
  const makeSet = (
    id: string,
    eventId: string,
    entrantIds: [string, string],
    winnerId: string,
    startedAt: number,
    duration: number,
    roundText = 'Grand Final',
    isDq = false,
    wentOnStream = false,
  ) => {
    insertSet.run(
      id,
      eventId,
      roundText,
      Number(isDq),
      winnerId,
      startedAt,
      startedAt + duration,
      Number(wentOnStream),
    )
    for (const entrantId of entrantIds) insertSetEntrant.run(id, entrantId)
    for (let order = 1; order <= 5; order += 1) {
      insertGame.run(`${id}-game-${order}`, id, order, order >= 4 ? winnerId : null)
    }
  }
  makeSet('final-1', 'main-26', ['round-entrant-1', 'round-entrant-2'], 'round-entrant-1', start2026 + 60_000, 900)
  for (let index = 1; index < 6; index += 1) {
    const left = index * 2 + 1
    makeSet(
      `final-pair-${index}`,
      'main-26',
      [`round-entrant-${left}`, `round-entrant-${left + 1}`],
      `round-entrant-${left}`,
      start2026 + 65_000 + index * 1_000,
      300,
    )
  }
  for (let index = 0; index < 10; index += 1) {
    makeSet(
      `final-repeat-${index}`,
      'main-26',
      ['round-entrant-1', 'round-entrant-2'],
      index === 0 ? 'round-entrant-2' : 'round-entrant-1',
      start2026 + 70_000 + index * 1_000,
      300,
    )
  }
  makeSet(
    'grand-final-reset',
    'main-26',
    ['round-entrant-1', 'round-entrant-2'],
    'round-entrant-1',
    start2026 + 85_000,
    800,
    'Grand Final Reset',
    false,
    true,
  )
  makeSet(
    'dq-final',
    'main-26',
    ['round-entrant-1', 'round-entrant-2'],
    'round-entrant-2',
    start2026 + 86_000,
    20_000,
    'Grand Final',
    true,
  )
  makeSet('extra-final', 'extra-26', ['round-entrant-1', 'extra-n1'], 'extra-n1', start2026 + 90_000, 120)
  makeSet('next-year-final', 'main-27', ['round-entrant-1', 'year27-n1'], 'year27-n1', start2027 + 90_000, 10_000)

  const rounds = getDashboardStats(db, 2026).rounds
  assert.equal(rounds.grandFinals.length, 10)
  assert.deepEqual(rounds.grandFinals.slice(0, 2).map(({ participations }) => participations), [11, 11])
  assert.deepEqual(rounds.grandFinals[0], {
    playerId: 'round-player-1',
    gamerTag: 'Player 01',
    participations: 11,
    grandFinalsWon: 10,
    grandFinalsWonCausingReset: 1,
    grandFinalResetsWon: 1,
    grandFinalResetsWonCausedByPlayer: 1,
  })
  assert.deepEqual(rounds.grandFinals[1], {
    playerId: 'round-player-2',
    gamerTag: 'Player 02',
    participations: 11,
    grandFinalsWon: 1,
    grandFinalsWonCausingReset: 0,
    grandFinalResetsWon: 0,
    grandFinalResetsWonCausedByPlayer: 0,
  })
  assert.equal(rounds.gameFourWins[0]?.wins, 11)
  assert.equal(rounds.gameFiveWins[0]?.wins, 11)
  assert.equal(rounds.gameFourWins.find(({ playerId }) => playerId === 'round-player-2')?.wins, 1)
  assert.equal(rounds.gameFiveWins.find(({ playerId }) => playerId === 'round-player-2')?.wins, 1)
  assert.deepEqual(rounds.headToHeads[0], {
    playerOne: 'Player 01',
    playerTwo: 'Player 02',
    playerOneWins: 11,
    playerTwoWins: 1,
  })
  assert.equal(rounds.longestSets[0]?.setId, 'final-1')
  assert.equal(rounds.longestSets[0]?.durationSeconds, 900)
  assert.equal(rounds.longestSets.find(({ setId }) => setId === 'grand-final-reset')?.wentOnStream, true)
  assert.ok(rounds.longestSets.every(({ setId }) => setId !== 'dq-final'))
  assert.ok(rounds.longestSets.every(({ setId }) => !setId.includes('extra') && !setId.includes('next-year')))
})
