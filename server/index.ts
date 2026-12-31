import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApiApp } from './app.js'
import { createDatabase, failDiscoveryJob, getActiveDiscoveryJob } from './db.js'
import { startDiscoveryJob } from './discovery.js'

const currentDirectory = path.dirname(fileURLToPath(import.meta.url))
const database = createDatabase(path.resolve(currentDirectory, '..', 'data', 'tournaments.sqlite'))
const app = createApiApp(database)
const port = Number(process.env.PORT ?? 3001)

const interruptedJob = getActiveDiscoveryJob(database)
if (interruptedJob) {
  try {
    startDiscoveryJob(database, interruptedJob.id)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not resume tournament discovery.'
    failDiscoveryJob(database, interruptedJob.id, message)
    console.error(message)
  }
}

app.listen(port, '127.0.0.1', () => {
  console.log(`Local tournament stats API listening on http://127.0.0.1:${port}`)
})
