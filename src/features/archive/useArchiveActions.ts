import { useEffect, useState } from 'react'
import {
  getActiveDiscoveryJob,
  getTournamentDiscoveryJob,
  startTournamentDiscovery,
  syncTournament,
  type DiscoveryJob,
} from '../../shared/api'
import { secondsUntilTimestamp } from '../../shared/utils/time'

function discoverySummary(job: DiscoveryJob): string {
  if (job.matchedTournamentCount === 0) {
    return `No PAA tournaments created by this start.gg account were found for ${job.year}.`
  }
  return `Imported ${job.importedTournamentCount} of ${job.matchedTournamentCount} ${job.year} tournaments: ${job.eventCount} events and ${job.entrantCount} entrants.`
}

export function useArchiveActions(year: string, onRefresh: (year: string) => Promise<void>) {
  const [slug, setSlug] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [discoveryStarting, setDiscoveryStarting] = useState(false)
  const [discoveryJob, setDiscoveryJob] = useState<DiscoveryJob | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const discovering = discoveryStarting || discoveryJob?.status === 'running'

  useEffect(() => {
    let cancelled = false
    void getActiveDiscoveryJob().then((job) => {
      if (job && !cancelled) setDiscoveryJob(job)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setError(caught instanceof Error ? caught.message : 'Could not restore discovery progress.')
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const jobId = discoveryJob?.id
    if (!jobId || discoveryJob.status !== 'running') return

    let cancelled = false
    let timer = 0
    const poll = async () => {
      try {
        const updated = await getTournamentDiscoveryJob(jobId)
        if (cancelled) return
        setDiscoveryJob(updated)
        if (updated.status === 'running') {
          timer = window.setTimeout(() => void poll(), 1_000)
          return
        }

        await onRefresh(String(updated.year))
        if (updated.status === 'failed') {
          setError(updated.error ?? 'Tournament discovery failed.')
        } else {
          setNotice(discoverySummary(updated))
          if (updated.failures.length > 0) {
            setError(updated.failures
              .map(({ slug: tournamentSlug, error: message }) => `Could not import ${tournamentSlug}: ${message}`)
              .join(' '))
          }
        }
      } catch (caught) {
        if (cancelled) return
        setError(caught instanceof Error
          ? `Could not refresh discovery progress; retrying. ${caught.message}`
          : 'Could not refresh discovery progress; retrying.')
        timer = window.setTimeout(() => void poll(), 2_000)
      }
    }

    timer = window.setTimeout(() => void poll(), 1_000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [discoveryJob?.id, discoveryJob?.status, onRefresh])

  async function importTournament() {
    setSyncing(true)
    setError(null)
    setNotice(null)
    try {
      const result = await syncTournament(slug)
      setSlug('')
      setNotice(
        `Imported ${result.tournament.name}: ${result.eventCount} events and ${result.entrantCount} entrants.`,
      )
      await onRefresh(year)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import this tournament.')
    } finally {
      setSyncing(false)
    }
  }

  async function discoverTournaments() {
    if (year === 'all') return
    setDiscoveryStarting(true)
    setError(null)
    setNotice(null)
    try {
      setDiscoveryJob(await startTournamentDiscovery(year))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not discover tournaments.')
    } finally {
      setDiscoveryStarting(false)
    }
  }

  const rateLimitWaitSeconds = discoveryJob === null || discoveryJob.rateLimitWaitUntil === null
    ? null
    : secondsUntilTimestamp(discoveryJob.rateLimitWaitUntil)

  return {
    slug,
    setSlug,
    syncing,
    discoveryJob,
    discoveryStarting,
    discovering,
    error,
    notice,
    rateLimitWaitSeconds,
    importTournament,
    discoverTournaments,
  }
}
