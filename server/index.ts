import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { countTournaments, createDatabase, listTournaments, saveTournament } from './db.js'
import { getAvailableYears, getDashboardStats, parseYearFilter } from './stats.js'
import { importTournament, isStartggTokenConfigured } from './startgg.js'

const currentDirectory = path.dirname(fileURLToPath(import.meta.url))
const database = createDatabase(path.resolve(currentDirectory, '..', 'data', 'tournaments.sqlite'))
const app = express()
const port = Number(process.env.PORT ?? 3001)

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

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : 'An unexpected server error occurred.'
  console.error(message)
  const status = message.startsWith('STARTGG_API_TOKEN') ? 503
    : message.startsWith('Year must') ? 400
      : message.startsWith('start.gg') || message.startsWith('No start.gg') ? 502
        : 500
  response.status(status).json({ error: message })
})

app.listen(port, '127.0.0.1', () => {
  console.log(`Local tournament stats API listening on http://127.0.0.1:${port}`)
})
