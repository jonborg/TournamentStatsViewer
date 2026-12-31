import { randomUUID } from 'node:crypto'
import express from 'express'
import {
  countTournaments,
  createDiscoveryJob,
  getActiveDiscoveryJob,
  getDiscoveryJob,
  listTournaments,
  saveTournament,
} from './db.js'
import { startDiscoveryJob } from './discovery.js'
import { getAvailableYears, getDashboardStats, parseYearFilter } from './stats.js'
import {
  getPaaTournamentTimeFilters,
  importTournament,
  isStartggTokenConfigured,
} from './startgg.js'
import type Database from 'better-sqlite3'

export function createApiApp(database: Database.Database) {
  const app = express()
  app.use(express.json({ limit: '10kb' }))

  app.get('/api/status', (_request, response) => {
    response.json({
      startggConfigured: isStartggTokenConfigured(),
      tournamentCount: countTournaments(database),
      years: getAvailableYears(database),
    })
  })

  app.get('/api/tournaments', (_request, response) => {
    response.json(listTournaments(database))
  })

  app.get('/api/stats', (request, response, next) => {
    try {
      const year = parseYearFilter(request.query.year)
      response.json(getDashboardStats(database, year))
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/tournaments/sync', async (request, response, next) => {
    try {
      const slug = request.body?.slug
      if (typeof slug !== 'string' || !slug.trim()) {
        response.status(400).json({ error: 'Provide a start.gg tournament URL or slug.' })
        return
      }
      const imported = await importTournament(slug)
      saveTournament(database, imported)
      response.json({
        tournament: imported.tournament,
        eventCount: imported.events.length,
        entrantCount: imported.events.reduce((count, event) => count + event.entrants.length, 0),
        characterSelectionCount: imported.events.reduce((count, event) => count + event.selections.length, 0),
      })
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/tournaments/discover/active', (_request, response) => {
    response.json(getActiveDiscoveryJob(database))
  })

  app.get('/api/tournaments/discover/:id', (request, response) => {
    const job = getDiscoveryJob(database, request.params.id)
    if (!job) {
      response.status(404).json({ error: 'Tournament discovery job was not found.' })
      return
    }
    response.json(job)
  })

  app.post('/api/tournaments/discover', (request, response, next) => {
    try {
      const year = parseYearFilter(request.body?.year)
      if (year === 'all') {
        response.status(400).json({ error: 'Provide a calendar year to discover tournaments.' })
        return
      }
      if (!isStartggTokenConfigured()) {
        response.status(503).json({ error: 'STARTGG_API_TOKEN is not configured.' })
        return
      }

      const activeJob = getActiveDiscoveryJob(database)
      if (activeJob) {
        if (activeJob.year !== year) {
          response.status(409).json({ error: `A discovery scan for ${activeJob.year} is already running.` })
          return
        }
        response.status(202).json(activeJob)
        return
      }

      const job = createDiscoveryJob(
        database,
        randomUUID(),
        year,
        getPaaTournamentTimeFilters(year),
      )
      void startDiscoveryJob(database, job.id)
      response.status(202).json(job)
    } catch (error) {
      next(error)
    }
  })

  app.use((
    error: unknown,
    _request: express.Request,
    response: express.Response,
    _next: express.NextFunction,
  ) => {
    const message = error instanceof Error ? error.message : 'An unexpected server error occurred.'
    console.error(message)
    const status = message.startsWith('STARTGG_API_TOKEN') ? 503
      : message.startsWith('Year must') ? 400
        : message.startsWith('start.gg') || message.startsWith('No start.gg') ? 502
          : 500
    response.status(status).json({ error: message })
  })

  return app
}
