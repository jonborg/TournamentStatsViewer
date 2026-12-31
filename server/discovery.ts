import {
  completeDiscoveryJob,
  failDiscoveryJob,
  failDiscoveryTournament,
  finishDiscoveryTournament,
  getDiscoveryCursor,
  getDiscoveryJob,
  getNextDiscoveryTournament,
  prepareDiscoveryJobResume,
  saveDiscoveryPage,
  saveTournament,
  setDiscoveryJobImporting,
  setDiscoveryRateLimitWaitUntil,
  startDiscoveryTournament,
} from './db.js'
import {
  getPaaTournamentsForYear,
  importTournament,
  setStartggRateLimitWaitListener,
  waitForStartggRateLimitUntil,
} from './startgg.js'
import type Database from 'better-sqlite3'

const activeJobs = new Set<string>()

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected discovery error occurred.'
}

async function runDiscoveryJob(db: Database.Database, id: string): Promise<void> {
  setStartggRateLimitWaitListener((waitUntil) => {
    setDiscoveryRateLimitWaitUntil(db, id, waitUntil)
  })

  try {
    let job = getDiscoveryJob(db, id)
    if (!job || job.status !== 'running') return

    if (job.rateLimitWaitUntil !== null) {
      await waitForStartggRateLimitUntil(job.rateLimitWaitUntil)
      setDiscoveryRateLimitWaitUntil(db, id, null)
      job = getDiscoveryJob(db, id)
      if (!job || job.status !== 'running') return
    }

    const checkpoint = getDiscoveryCursor(db, id)
    if (checkpoint) {
      await getPaaTournamentsForYear(job.year, {
        cursor: checkpoint.cursor,
        timeFilters: checkpoint.timeFilters,
        onPage: (tournaments, nextCursor) => saveDiscoveryPage(db, id, tournaments, nextCursor),
      })
      setDiscoveryJobImporting(db, id)
    }

    while (true) {
      const tournament = getNextDiscoveryTournament(db, id)
      if (!tournament) break
      startDiscoveryTournament(db, id, tournament.id)

      try {
        const imported = await importTournament(tournament.slug)
        saveTournament(db, imported)
        finishDiscoveryTournament(db, id, tournament.id, {
          eventCount: imported.events.length,
          entrantCount: imported.events.reduce((count, event) => count + event.entrants.length, 0),
          characterSelectionCount: imported.events.reduce((count, event) => count + event.selections.length, 0),
        })
      } catch (error) {
        failDiscoveryTournament(db, id, tournament.id, errorMessage(error))
      }
    }

    completeDiscoveryJob(db, id)
  } catch (error) {
    failDiscoveryJob(db, id, errorMessage(error))
  } finally {
    setStartggRateLimitWaitListener(null)
    setDiscoveryRateLimitWaitUntil(db, id, null)
  }
}

export function startDiscoveryJob(db: Database.Database, id: string): void {
  if (activeJobs.has(id)) return
  activeJobs.add(id)
  try {
    prepareDiscoveryJobResume(db, id)
  } catch (error) {
    activeJobs.delete(id)
    try {
      failDiscoveryJob(db, id, errorMessage(error))
    } catch (persistError) {
      console.error(`Could not persist discovery startup failure: ${errorMessage(persistError)}`)
    }
    throw error
  }
  void runDiscoveryJob(db, id)
    .catch((error: unknown) => {
      const message = errorMessage(error)
      console.error(`Tournament discovery job ${id} failed: ${message}`)
      try {
        failDiscoveryJob(db, id, message)
      } catch (persistError) {
        console.error(`Could not persist discovery failure: ${errorMessage(persistError)}`)
      }
    })
    .finally(() => activeJobs.delete(id))
    .catch((error: unknown) => {
      console.error(`Could not finish tournament discovery job ${id}: ${errorMessage(error)}`)
    })
}
