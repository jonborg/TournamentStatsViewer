import assert from 'node:assert/strict'
import { test } from 'node:test'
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
  prepareDiscoveryJobResume,
  saveDiscoveryPage,
  startDiscoveryTournament,
} from './db.js'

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
