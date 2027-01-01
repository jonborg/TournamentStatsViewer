import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createDatabase } from './db.js'
import { getDashboardStats, parseYearFilter, seedTier } from './stats.js'
import {
  tournamentEditionLabel,
  tournamentEditionNumber,
} from '../src/shared/utils/tournamentEdition.js'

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

test('maps seeds to the specified double-elimination tiers and validates input', () => {
  const expectedRanges: Array<[number, number, number]> = [
    [1, 1, 0],
    [2, 2, 1],
    [3, 3, 2],
    [4, 4, 3],
    [5, 6, 4],
    [7, 8, 5],
    [9, 12, 6],
    [13, 16, 7],
    [17, 24, 8],
    [25, 32, 9],
    [33, 48, 10],
    [49, 64, 11],
  ]
  for (const [firstSeed, lastSeed, tier] of expectedRanges) {
    for (let seed = firstSeed; seed <= lastSeed; seed += 1) {
      assert.equal(seedTier(seed), tier, `seed ${seed}`)
    }
  }
  for (const invalidSeed of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => seedTier(invalidSeed), /integer greater than or equal to 1/)
  }
})

test('formats tournament edition links and falls back when a slug has no edition', () => {
  assert.equal(
    tournamentEditionLabel('Por Água Abaixo #22 - Gala', 'tournament/por-gua-abaixo-22-gala'),
    '#22',
  )
  assert.equal(tournamentEditionLabel('Other tournament', 'other-event'), 'Other tournament')
  assert.equal(tournamentEditionNumber('tournament/por-gua-abaixo-22-gala'), 22)
  assert.equal(tournamentEditionNumber('other-event'), null)
})

test('lists every main-event win streak by length and first completion', () => {
  const firstTournament = Math.floor(Date.UTC(2026, 0, 1) / 1000)
  const tournamentRows = Array.from({ length: 7 }, (_, index) => {
    const edition = index + 1
    return [
      `streak-tournament-${edition}`,
      `Por Água Abaixo #${edition}`,
      `tournament/por-gua-abaixo-${edition}-streak`,
      firstTournament + index * 86_400,
    ] as const
  })
  const insertTournament = db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES (?, ?, ?, ?, 1)
  `)
  const insertEvent = db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES (?, ?, ?, ?, 1, 'Example Game')
  `)
  const insertPlayer = db.prepare('INSERT INTO players (id, gamer_tag) VALUES (?, ?)')
  const insertEntrant = db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement) VALUES (?, ?, ?, 1)
  `)
  const linkPlayer = db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id) VALUES (?, ?)
  `)
  insertPlayer.run('streak-player-one', 'Player One')
  insertPlayer.run('streak-player-two', 'Player Two')

  const winners = [
    'streak-player-one',
    'streak-player-one',
    'streak-player-one',
    'streak-player-two',
    'streak-player-two',
    'streak-player-one',
    'streak-player-one',
  ]
  for (const [index, [tournamentId, name, slug, startAt]] of tournamentRows.entries()) {
    const eventId = `streak-event-${index + 1}`
    const playerId = winners[index]!
    const entrantId = `streak-entrant-${index + 1}`
    insertTournament.run(tournamentId, name, slug, startAt)
    insertEvent.run(eventId, tournamentId, 'Singles', startAt + 54_000)
    insertEntrant.run(entrantId, eventId, playerId === 'streak-player-one' ? 'Player One' : 'Player Two')
    linkPlayer.run(entrantId, playerId)
    if (index === 3) {
      const extraEventId = 'streak-extra-event'
      const extraEntrantId = 'streak-extra-entrant'
      insertEvent.run(extraEventId, tournamentId, 'Amateur Bracket', startAt + 54_000)
      insertEntrant.run(extraEntrantId, extraEventId, 'Player One')
      linkPlayer.run(extraEntrantId, 'streak-player-one')
    }
  }

  assert.deepEqual(getDashboardStats(db, 'all').tournamentWinStreaks.map((streak) => ({
    gamerTag: streak.gamerTag,
    tournamentsWon: streak.tournamentsWon,
    editions: streak.tournaments.map(({ slug }) => tournamentEditionNumber(slug)),
  })), [
    { gamerTag: 'Player One', tournamentsWon: 3, editions: [1, 2, 3] },
    { gamerTag: 'Player Two', tournamentsWon: 2, editions: [4, 5] },
    { gamerTag: 'Player One', tournamentsWon: 2, editions: [6, 7] },
  ])
})

test('ranks seeded double-elimination upsets and cumulative player/event runs', () => {
  const start2026 = Math.floor(Date.UTC(2026, 0, 1) / 1000)
  const start2027 = Math.floor(Date.UTC(2027, 0, 1) / 1000)
  db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES ('upset-26', 'PAA Upsets 2026', 'paa-upsets-2026', ?, 1),
      ('upset-27', 'PAA Upsets 2027', 'paa-upsets-2027', ?, 1)
  `).run(start2026, start2027)
  db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES ('upset-event', 'upset-26', 'Singles', ?, 1, 'Example Game'),
      ('upset-event-27', 'upset-27', 'Singles', ?, 1, 'Example Game')
  `).run(start2026, start2027)

  const insertPlayer = db.prepare('INSERT INTO players (id, gamer_tag) VALUES (?, ?)')
  const insertEntrant = db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement, seed) VALUES (?, ?, ?, NULL, ?)
  `)
  const linkPlayer = db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id) VALUES (?, ?)
  `)
  for (const [entrantId, playerId, gamerTag, seed] of [
    ['seed-16', 'player-16', 'Seed Sixteen', 16],
    ['seed-1', 'player-1', 'Seed One', 1],
    ['seed-8', 'player-8', 'Seed Eight', 8],
    ['seed-2', 'player-2', 'Seed Two', 2],
    ['seed-4', 'player-4', 'Seed Four', 4],
    ['no-seed', 'no-seed-player', 'No Seed', null],
    ['next-year-seed', 'next-year-player', 'Next Year', 16],
    ['next-year-fav', 'next-year-fav-player', 'Next Year Favorite', 1],
  ] as Array<[string, string, string, number | null]>) {
    insertPlayer.run(playerId, gamerTag)
    insertEntrant.run(
      entrantId,
      entrantId.startsWith('next-year') ? 'upset-event-27' : 'upset-event',
      gamerTag,
      seed,
    )
    linkPlayer.run(entrantId, playerId)
  }
  insertPlayer.run('player-16-alt', 'Seed Sixteen Alt')
  linkPlayer.run('seed-16', 'player-16-alt')

  const insertSet = db.prepare(`
    INSERT INTO sets
      (id, event_id, state, round_text, bracket_type, is_dq, winner_entrant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const insertSetEntrant = db.prepare('INSERT INTO set_entrants (set_id, entrant_id) VALUES (?, ?)')
  const makeSet = (
    setId: string,
    winnerId: string,
    loserId: string,
    bracketType: number | string | null = 'DOUBLE_ELIMINATION',
    state = 3,
    isDq = false,
    eventId = 'upset-event',
  ) => {
    insertSet.run(setId, eventId, state, 'Round 1', bracketType, Number(isDq), winnerId)
    insertSetEntrant.run(setId, winnerId)
    insertSetEntrant.run(setId, loserId)
  }
  makeSet('upset-strong', 'seed-16', 'seed-1')
  makeSet('upset-second', 'seed-16', 'seed-8')
  makeSet('upset-third', 'seed-8', 'seed-2')
  makeSet('missing-seed', 'no-seed', 'seed-1')
  makeSet('single-elimination', 'seed-16', 'seed-1', 'SINGLE_ELIMINATION')
  makeSet('unknown-format', 'seed-16', 'seed-1', null)
  makeSet('disqualified', 'seed-16', 'seed-1', 2, 3, true)
  makeSet('incomplete', 'seed-16', 'seed-1', 2, 2)
  makeSet(
    'next-year-upset',
    'next-year-seed',
    'next-year-fav',
    'DOUBLE_ELIMINATION',
    3,
    false,
    'upset-event-27',
  )

  const upsets = getDashboardStats(db, 2026).upsets
  assert.deepEqual(upsets.topUpsets.map(({ setId, upsetFactor }) => ({ setId, upsetFactor })), [
    { setId: 'upset-strong', upsetFactor: 7 },
    { setId: 'upset-third', upsetFactor: 4 },
    { setId: 'upset-second', upsetFactor: 2 },
  ])
  assert.deepEqual(upsets.topRuns.map(({ gamerTag, upsetFactor, upsetWins }) => ({
    gamerTag,
    upsetFactor,
    upsetWins,
  })), [
    { gamerTag: 'Seed Sixteen', upsetFactor: 9, upsetWins: 2 },
    { gamerTag: 'Seed Sixteen Alt', upsetFactor: 9, upsetWins: 2 },
    { gamerTag: 'Seed Eight', upsetFactor: 4, upsetWins: 1 },
  ])
  assert.ok(getDashboardStats(db, 'all').upsets.topUpsets.some(({ setId }) =>
    setId === 'next-year-upset',
  ))
})

test('ranks longest consecutive Losers-bracket wins per player and event', () => {
  const start2026 = Math.floor(Date.UTC(2026, 0, 1) / 1000)
  db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES ('losers-run-tournament', 'PAA Losers Run 3', 'tournament/por-gua-abaixo-3-losers-run', ?, 1),
      ('losers-run-later-tournament', 'PAA Losers Run 8', 'tournament/por-gua-abaixo-8-losers-run', ?, 1)
  `).run(start2026, start2026 + 1)
  db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES ('losers-run-event', 'losers-run-tournament', 'Singles', ?, 1, 'Example Game'),
      ('losers-run-later-event', 'losers-run-later-tournament', 'Singles', ?, 1, 'Example Game')
  `).run(start2026, start2026 + 1)

  const players = [
    ['losers-run-player', 'Long Run'],
    ['losers-run-opponent-1', 'Opponent One'],
    ['losers-run-opponent-2', 'Opponent Two'],
    ['losers-run-finalist', 'Losers Finalist'],
    ['losers-run-opponent-3', 'Opponent Three'],
  ] as const
  const insertPlayer = db.prepare('INSERT INTO players (id, gamer_tag) VALUES (?, ?)')
  const insertEntrant = db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement, seed) VALUES (?, ?, ?, NULL, NULL)
  `)
  const linkPlayer = db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id) VALUES (?, ?)
  `)
  for (const [playerId, gamerTag] of players) {
    const entrantId = `entrant-${playerId}`
    insertPlayer.run(playerId, gamerTag)
    insertEntrant.run(entrantId, 'losers-run-event', gamerTag)
    linkPlayer.run(entrantId, playerId)
  }
  const laterPlayers = [
    ['later-run-player', 'Earlier Tag'],
    ['later-run-opponent-1', 'Later Opponent One'],
    ['later-run-opponent-2', 'Later Opponent Two'],
  ] as const
  for (const [playerId, gamerTag] of laterPlayers) {
    const entrantId = `entrant-${playerId}`
    insertPlayer.run(playerId, gamerTag)
    insertEntrant.run(entrantId, 'losers-run-later-event', gamerTag)
    linkPlayer.run(entrantId, playerId)
  }

  const insertSet = db.prepare(`
    INSERT INTO sets
      (id, event_id, state, round_text, bracket_type, is_dq, winner_entrant_id, started_at, completed_at)
    VALUES (?, ?, 3, ?, 'DOUBLE_ELIMINATION', ?, ?, ?, ?)
  `)
  const insertSetEntrant = db.prepare('INSERT INTO set_entrants (set_id, entrant_id) VALUES (?, ?)')
  const makeSet = (
    setId: string,
    roundText: string,
    winnerId: string,
    loserId: string,
    startedAt: number,
    isDq = false,
    eventId = 'losers-run-event',
  ) => {
    insertSet.run(setId, eventId, roundText, Number(isDq), winnerId, startedAt, startedAt + 30)
    insertSetEntrant.run(setId, winnerId)
    insertSetEntrant.run(setId, loserId)
  }
  const longRun = 'entrant-losers-run-player'
  const opponents = players.slice(1).map(([playerId]) => `entrant-${playerId}`)
  makeSet('losers-winners-round', 'Winners Round 1', longRun, opponents[0]!, start2026 + 50)
  makeSet('losers-round-1', 'Losers Round 1', longRun, opponents[0]!, start2026 + 100)
  makeSet('losers-interleaved-winners', 'Winners Semi-Final', longRun, opponents[1]!, start2026 + 150)
  makeSet('losers-round-2', 'Losers Round 2', longRun, opponents[1]!, start2026 + 200)
  makeSet('losers-final', 'Losers Semi-Final', opponents[2]!, longRun, start2026 + 300)
  makeSet('losers-dq', 'Losers Final', opponents[2]!, opponents[3]!, start2026 + 400, true)
  makeSet(
    'later-losers-round-1',
    'Losers Round 1',
    'entrant-later-run-player',
    'entrant-later-run-opponent-1',
    start2026 + 500,
    false,
    'losers-run-later-event',
  )
  makeSet(
    'later-losers-round-2',
    'Losers Round 2',
    'entrant-later-run-player',
    'entrant-later-run-opponent-2',
    start2026 + 600,
    false,
    'losers-run-later-event',
  )

  const runs = getDashboardStats(db, 2026).runs.longestLosersRuns
  assert.deepEqual(runs.map(({ gamerTag, consecutiveWins, startRound, endRound }) => ({
    gamerTag,
    consecutiveWins,
    startRound,
    endRound,
  })), [
    {
      gamerTag: 'Long Run',
      consecutiveWins: 2,
      startRound: 'Losers Round 1',
      endRound: 'Losers Round 2',
    },
    {
      gamerTag: 'Earlier Tag',
      consecutiveWins: 2,
      startRound: 'Losers Round 1',
      endRound: 'Losers Round 2',
    },
    {
      gamerTag: 'Losers Finalist',
      consecutiveWins: 1,
      startRound: 'Losers Semi-Final',
      endRound: 'Losers Semi-Final',
    },
  ])
})

test('lists tournament winners with only set wins, oldest tournament first', () => {
  const start2025 = Math.floor(Date.UTC(2025, 0, 1) / 1000)
  const start2026 = Math.floor(Date.UTC(2026, 0, 1) / 1000)
  db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES ('runs-old', 'Old tournament', 'old-tournament', ?, 1),
      ('runs-new', 'New tournament', 'new-tournament', ?, 1)
  `).run(start2025, start2026)
  db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES ('runs-old-event', 'runs-old', 'Singles', ?, 1, 'Example Game'),
      ('runs-new-event', 'runs-new', 'Singles', ?, 1, 'Example Game')
  `).run(start2025, start2026)

  const players = [
    ['runs-old-player', 'Oldest clean run', 'runs-old-event', 1],
    ['runs-old-opponent', 'Old opponent', 'runs-old-event', 2],
    ['runs-new-player', 'New clean run', 'runs-new-event', 1],
    ['runs-new-opponent', 'New opponent', 'runs-new-event', 2],
    ['runs-loser', 'Game loser', 'runs-old-event', null],
    ['runs-loser-opponent', 'Losing run opponent', 'runs-old-event', null],
    ['runs-unknown', 'Unknown game result', 'runs-old-event', null],
    ['runs-unknown-opponent', 'Unknown result opponent', 'runs-old-event', null],
    ['runs-non-champion', 'Undefeated non-champion', 'runs-old-event', 2],
    ['runs-non-champion-opponent', 'Non-champion opponent', 'runs-old-event', null],
    ['runs-game-loser', 'Champion with game loss', 'runs-old-event', 1],
    ['runs-game-loser-opponent', 'Champion game-loss opponent', 'runs-old-event', null],
  ] as const
  const insertPlayer = db.prepare('INSERT INTO players (id, gamer_tag) VALUES (?, ?)')
  const insertEntrant = db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement) VALUES (?, ?, ?, ?)
  `)
  const linkPlayer = db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id) VALUES (?, ?)
  `)
  for (const [playerId, gamerTag, eventId, placement] of players) {
    const entrantId = `entrant-${playerId}`
    insertPlayer.run(playerId, gamerTag)
    insertEntrant.run(entrantId, eventId, gamerTag, placement)
    linkPlayer.run(entrantId, playerId)
  }

  const insertSet = db.prepare(`
    INSERT INTO sets
      (id, event_id, state, round_text, bracket_type, is_dq, winner_entrant_id)
    VALUES (?, ?, 3, 'Round 1', ?, 0, ?)
  `)
  const insertSetEntrant = db.prepare('INSERT INTO set_entrants (set_id, entrant_id) VALUES (?, ?)')
  const insertGame = db.prepare(`
    INSERT INTO games (id, set_id, order_num, winner_entrant_id) VALUES (?, ?, ?, ?)
  `)
  const addSet = (
    setId: string,
    eventId: string,
    entrantIds: [string, string],
    setWinner: string,
    gameWinners: Array<string | null>,
    bracketType = 'SINGLE_ELIMINATION',
  ) => {
    insertSet.run(setId, eventId, bracketType, setWinner)
    for (const entrantId of entrantIds) insertSetEntrant.run(setId, entrantId)
    gameWinners.forEach((winner, index) => {
      insertGame.run(`${setId}-game-${index}`, setId, index, winner)
    })
  }
  const entrant = (playerId: string) => `entrant-${playerId}`
  addSet(
    'runs-old-set',
    'runs-old-event',
    [entrant('runs-old-player'), entrant('runs-old-opponent')],
    entrant('runs-old-player'),
    [entrant('runs-old-player'), entrant('runs-old-player')],
  )
  addSet(
    'runs-new-set',
    'runs-new-event',
    [entrant('runs-new-player'), entrant('runs-new-opponent')],
    entrant('runs-new-player'),
    [entrant('runs-new-player')],
    'ROUND_ROBIN',
  )
  addSet(
    'runs-lost-set',
    'runs-old-event',
    [entrant('runs-loser'), entrant('runs-loser-opponent')],
    entrant('runs-loser'),
    [
      entrant('runs-loser-opponent'),
      entrant('runs-loser'),
      entrant('runs-loser'),
    ],
  )
  addSet(
    'runs-unknown-set',
    'runs-old-event',
    [entrant('runs-unknown'), entrant('runs-unknown-opponent')],
    entrant('runs-unknown'),
    [null],
  )
  addSet(
    'runs-non-champion-set',
    'runs-old-event',
    [entrant('runs-non-champion'), entrant('runs-non-champion-opponent')],
    entrant('runs-non-champion'),
    [entrant('runs-non-champion')],
  )
  addSet(
    'runs-champion-game-loss-set',
    'runs-old-event',
    [entrant('runs-game-loser'), entrant('runs-game-loser-opponent')],
    entrant('runs-game-loser'),
    [
      entrant('runs-game-loser-opponent'),
      entrant('runs-game-loser'),
    ],
  )

  assert.deepEqual(getDashboardStats(db, 'all').runs.undefeatedRuns.map((run) => ({
    gamerTag: run.gamerTag,
    tournamentName: run.tournamentName,
    eventType: run.eventType,
    setsWon: run.setsWon,
  })), [
    {
      gamerTag: 'Oldest clean run',
      tournamentName: 'Old tournament',
      eventType: 'Single elimination',
      setsWon: 1,
    },
    {
      gamerTag: 'New clean run',
      tournamentName: 'New tournament',
      eventType: 'Round robin',
      setsWon: 1,
    },
  ])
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
  assert.equal(stats.distinctMainEventWinners, 2)
  assert.equal(stats.distinctCharacterCount, 1)
  assert.equal(stats.setsPlayed, 0)
  assert.equal(stats.gamesPlayed, 0)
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
    gameTenWins: [],
    topWinRate: [],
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
  assert.deepEqual(rounds.gameTenWins.map(({ setId, playerId, gamerTag, causedReset }) => ({
    setId,
    playerId,
    gamerTag,
    causedReset,
  })), [{
    setId: 'grand-final-reset',
    playerId: 'round-player-1',
    gamerTag: 'Player 01',
    causedReset: true,
  }])
  assert.equal(rounds.gameFourWins[0]?.wins, 11)
  assert.equal(rounds.gameFiveWins[0]?.wins, 11)
  assert.equal(rounds.gameFourWins.find(({ playerId }) => playerId === 'round-player-2')?.wins, 1)
  assert.equal(rounds.gameFiveWins.find(({ playerId }) => playerId === 'round-player-2')?.wins, 1)
  assert.equal(getDashboardStats(db, 2026).setsPlayed, 18)
  assert.equal(getDashboardStats(db, 2026).gamesPlayed, 90)
  assert.deepEqual(rounds.topWinRate[0], {
    playerId: 'round-player-3',
    gamerTag: 'Player 03',
    wins: 2,
    losses: 0,
    winRate: 100,
    tournamentCount: 1,
  })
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

  db.prepare('UPDATE sets SET winner_entrant_id = ? WHERE id = ?')
    .run('round-entrant-2', 'grand-final-reset')
  db.prepare('UPDATE games SET winner_entrant_id = ? WHERE id = ?')
    .run('round-entrant-2', 'grand-final-reset-game-5')
  assert.deepEqual(getDashboardStats(db, 2026).rounds.gameTenWins.map(({
    setId,
    playerId,
    gamerTag,
    causedReset,
  }) => ({ setId, playerId, gamerTag, causedReset })), [{
    setId: 'grand-final-reset',
    playerId: 'round-player-2',
    gamerTag: 'Player 02',
    causedReset: false,
  }])

  db.prepare('DELETE FROM games WHERE id = ?').run('final-repeat-9-game-5')
  assert.deepEqual(getDashboardStats(db, 2026).rounds.gameTenWins, [])
  assert.ok(rounds.longestSets.every(({ setId }) => !setId.includes('extra') && !setId.includes('next-year')))
})

test('builds year-scoped POTY metrics and candidate head-to-heads against all opponents', () => {
  const start2026 = Math.floor(Date.UTC(2026, 0, 5, 15) / 1000)
  const start2027 = Math.floor(Date.UTC(2027, 0, 5, 15) / 1000)
  db.prepare(`
    INSERT INTO tournaments (id, name, slug, start_at, synced_at)
    VALUES ('poty-t1', 'POTY Tournament One', 'poty-t1', ?, 1),
      ('poty-t2', 'POTY Tournament Two', 'poty-t2', ?, 1),
      ('poty-t3', 'POTY Tournament Three', 'poty-t3', ?, 1)
  `).run(start2026, start2026 + 86_400, start2027)
  db.prepare(`
    INSERT INTO events (id, tournament_id, name, start_at, bracket_started, videogame_name)
    VALUES ('poty-main-a', 'poty-t1', 'Singles', ?, 1, 'Super Smash Bros. Ultimate'),
      ('poty-side-a', 'poty-t1', 'Doubles', ?, 1, 'Super Smash Bros. Ultimate'),
      ('poty-main-b', 'poty-t2', 'Singles', ?, 1, 'Super Smash Bros. Ultimate'),
      ('poty-main-27', 'poty-t3', 'Singles', ?, 1, 'Super Smash Bros. Ultimate')
  `).run(start2026, start2026 + 3_600, start2026 + 86_400, start2027)
  db.prepare(`
    INSERT INTO players (id, gamer_tag)
    VALUES ('poty-a', 'Alice'), ('poty-b', 'Bea'),
      ('poty-c', 'Charlie'), ('poty-d', 'Delta')
  `).run()
  db.prepare(`
    INSERT INTO entrants (id, event_id, name, placement)
    VALUES ('poty-a-main-a', 'poty-main-a', 'Alice', 1),
      ('poty-b-main-a', 'poty-main-a', 'Bea', 2),
      ('poty-c-main-a', 'poty-main-a', 'Charlie', 3),
      ('poty-a-side-a', 'poty-side-a', 'Alice', 2),
      ('poty-b-side-a', 'poty-side-a', 'Bea', 3),
      ('poty-d-side-a', 'poty-side-a', 'Delta', 1),
      ('poty-a-main-b', 'poty-main-b', 'Alice', 2),
      ('poty-b-main-b', 'poty-main-b', 'Bea', 1),
      ('poty-c-main-b', 'poty-main-b', 'Charlie', 3),
      ('poty-a-main-27', 'poty-main-27', 'Alice', 1)
  `).run()
  db.prepare(`
    INSERT INTO entrant_players (entrant_id, player_id)
    VALUES ('poty-a-main-a', 'poty-a'), ('poty-b-main-a', 'poty-b'),
      ('poty-c-main-a', 'poty-c'), ('poty-a-side-a', 'poty-a'),
      ('poty-b-side-a', 'poty-b'), ('poty-d-side-a', 'poty-d'),
      ('poty-a-main-b', 'poty-a'), ('poty-b-main-b', 'poty-b'),
      ('poty-c-main-b', 'poty-c'), ('poty-a-main-27', 'poty-a')
  `).run()

  const insertSet = db.prepare(`
    INSERT INTO sets (id, event_id, state, round_text, is_dq, winner_entrant_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `)
  const insertSetEntrant = db.prepare(
    'INSERT INTO set_entrants (set_id, entrant_id) VALUES (?, ?)',
  )
  const insertGame = db.prepare(
    'INSERT INTO games (id, set_id, order_num, winner_entrant_id) VALUES (?, ?, ?, ?)',
  )
  const addSet = (
    setId: string,
    eventId: string,
    roundText: string,
    playerEntrants: [string, string],
    winnerEntrantId: string,
    state = 3,
    isDq = false,
    gameWinners: Array<string | null> = [],
  ) => {
    insertSet.run(setId, eventId, state, roundText, Number(isDq), winnerEntrantId)
    for (const entrantId of playerEntrants) insertSetEntrant.run(setId, entrantId)
    gameWinners.forEach((winner, index) => {
      insertGame.run(`${setId}-game-${index + 1}`, setId, index + 1, winner)
    })
  }
  addSet(
    'poty-gf',
    'poty-main-a',
    'Grand Final',
    ['poty-a-main-a', 'poty-b-main-a'],
    'poty-a-main-a',
    3,
    false,
    ['poty-a-main-a', 'poty-a-main-a', 'poty-b-main-a'],
  )
  addSet(
    'poty-a-loss',
    'poty-main-a',
    'Winners Semi-Final',
    ['poty-a-main-a', 'poty-c-main-a'],
    'poty-c-main-a',
    3,
    false,
    ['poty-c-main-a', 'poty-a-main-a'],
  )
  addSet(
    'poty-reset',
    'poty-main-b',
    'Grand Final Reset',
    ['poty-a-main-b', 'poty-b-main-b'],
    'poty-b-main-b',
    3,
    false,
    ['poty-b-main-b', null],
  )
  addSet(
    'poty-side-gf',
    'poty-side-a',
    'Grand Final',
    ['poty-a-side-a', 'poty-d-side-a'],
    'poty-d-side-a',
    3,
    false,
    ['poty-d-side-a'],
  )
  addSet(
    'poty-dq',
    'poty-main-a',
    'Round 1',
    ['poty-a-main-a', 'poty-c-main-a'],
    'poty-a-main-a',
    3,
    true,
    ['poty-a-main-a'],
  )
  addSet(
    'poty-incomplete',
    'poty-main-a',
    'Round 2',
    ['poty-a-main-a', 'poty-c-main-a'],
    'poty-a-main-a',
    2,
    false,
    ['poty-a-main-a'],
  )

  db.prepare(`
    INSERT INTO character_selections (id, game_id, event_id, entrant_id, character_id, character_name)
    VALUES ('poty-pyra', 'poty-game-1', 'poty-main-a', 'poty-a-main-a', 'pyra-id', 'Pyra'),
      ('poty-mythra', 'poty-game-2', 'poty-main-a', 'poty-a-main-a', 'mythra-id', 'Mythra'),
      ('poty-mario', 'poty-game-3', 'poty-main-a', 'poty-a-main-a', 'mario-id', 'Mario'),
      ('poty-bea-pyra', 'poty-game-4', 'poty-main-a', 'poty-b-main-a', 'pyra-mythra-id', 'Pyra & Mythra'),
      ('poty-a-2027', 'poty-game-5', 'poty-main-27', 'poty-a-main-27', 'mario-id', 'Mario')
  `).run()

  const stats2026 = getDashboardStats(db, 2026).poty
  assert.deepEqual(stats2026.players.map((player) => ({
    playerId: player.playerId,
    mainEventsWon: player.mainEventsWon,
    podiumsReached: player.podiumsReached,
    grandFinalsPlayed: player.grandFinalsPlayed,
    winRate: player.winRate,
    setsWon: player.setsWon,
    totalParticipations: player.totalParticipations,
    totalCharactersUsed: player.totalCharactersUsed,
  })).sort((left, right) => left.playerId.localeCompare(right.playerId)), [
    {
      playerId: 'poty-a',
      mainEventsWon: 1,
      podiumsReached: 3,
      grandFinalsPlayed: 1,
      winRate: 25,
      setsWon: 1,
      totalParticipations: 2,
      totalCharactersUsed: 2,
    },
    {
      playerId: 'poty-b',
      mainEventsWon: 1,
      podiumsReached: 3,
      grandFinalsPlayed: 1,
      winRate: 50,
      setsWon: 1,
      totalParticipations: 2,
      totalCharactersUsed: 1,
    },
  ])
  assert.deepEqual(stats2026.headToHeads.map((matchup) => ({
    playerOne: matchup.playerOne,
    playerTwo: matchup.playerTwo,
    playerOneWins: matchup.playerOneWins,
    playerTwoWins: matchup.playerTwoWins,
  })), [
    { playerOne: 'Alice', playerTwo: 'Bea', playerOneWins: 1, playerTwoWins: 1 },
    { playerOne: 'Alice', playerTwo: 'Charlie', playerOneWins: 0, playerTwoWins: 1 },
    { playerOne: 'Alice', playerTwo: 'Delta', playerOneWins: 0, playerTwoWins: 1 },
  ])
  assert.deepEqual(
    stats2026.players.find(({ playerId }) => playerId === 'poty-a')?.tournaments.map(({
      tournamentName,
      setsPlayed,
      setsWon,
      setsDq,
      gamesWon,
      gamesPlayed,
    }) => ({
      tournamentName,
      setsPlayed,
      setsWon,
      setsDq,
      gamesWon,
      gamesPlayed,
    })),
    [
      {
        tournamentName: 'POTY Tournament Two',
        setsPlayed: 1,
        setsWon: 0,
        setsDq: 0,
        gamesWon: 0,
        gamesPlayed: 2,
      },
      {
        tournamentName: 'POTY Tournament One',
        setsPlayed: 3,
        setsWon: 1,
        setsDq: 1,
        gamesWon: 3,
        gamesPlayed: 6,
      },
    ],
  )
  assert.equal(
    stats2026.players.find(({ playerId }) => playerId === 'poty-a')?.totalGamesWon,
    3,
  )

  const allYears = getDashboardStats(db, 'all').poty
  assert.equal(allYears.players.find(({ playerId }) => playerId === 'poty-a')?.mainEventsWon, 2)
  assert.equal(allYears.players.find(({ playerId }) => playerId === 'poty-a')?.totalParticipations, 3)
  assert.ok(!stats2026.players.some(({ playerId }) => playerId === 'poty-d'))
})
