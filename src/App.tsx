import { useEffect, useState, type FormEvent } from 'react'
import {
  getActiveDiscoveryJob,
  getApiStatus,
  getDashboardStats,
  getTournamentDiscoveryJob,
  startTournamentDiscovery,
  syncTournament,
  type ApiStatus,
  type DiscoveryJob,
  type DashboardStats,
  type EventStats,
} from './api'
import { isMainEvent } from './eventClassification'

const CURRENT_YEAR = new Date().getUTCFullYear()
const DEFAULT_YEARS = [CURRENT_YEAR, CURRENT_YEAR + 1]

function formatDate(timestamp: number | null): string {
  if (timestamp === null) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(timestamp * 1000))
}

function placementNames(event: EventStats, placement: number): string {
  return event.podiums
    .filter((podium) => podium.placement === placement)
    .map((podium) => podium.players.join(', ') || podium.entrantName)
    .join(', ') || '—'
}

function discoverySummary(job: DiscoveryJob): string {
  if (job.matchedTournamentCount === 0) {
    return `No PAA tournaments created by this start.gg account were found for ${job.year}.`
  }
  return `Imported ${job.importedTournamentCount} of ${job.matchedTournamentCount} ${job.year} tournaments: ${job.eventCount} events and ${job.entrantCount} entrants.`
}

function App() {
  const [year, setYear] = useState(String(CURRENT_YEAR))
  const [status, setStatus] = useState<ApiStatus | null>(null)
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [slug, setSlug] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [discoveryStarting, setDiscoveryStarting] = useState(false)
  const [discoveryJob, setDiscoveryJob] = useState<DiscoveryJob | null>(null)
  const [podiumTab, setPodiumTab] = useState<'main' | 'extra'>('main')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const discovering = discoveryStarting || discoveryJob?.status === 'running'

  async function refresh(selectedYear: string) {
    setLoading(true)
    setError(null)
    try {
      const [apiStatus, dashboard] = await Promise.all([
        getApiStatus(),
        getDashboardStats(selectedYear),
      ])
      setStatus(apiStatus)
      setStats(dashboard)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load tournament statistics.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh(year)
  }, [year])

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

        await refresh(String(updated.year))
        if (updated.status === 'failed') {
          setError(updated.error ?? 'Tournament discovery failed.')
        } else {
          setNotice(discoverySummary(updated))
          if (updated.failures.length > 0) {
            setError(updated.failures
              .map(({ slug, error: message }) => `Could not import ${slug}: ${message}`)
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
  }, [discoveryJob?.id, discoveryJob?.status])

  async function handleSync(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSyncing(true)
    setError(null)
    setNotice(null)
    try {
      const result = await syncTournament(slug)
      setSlug('')
      setNotice(
        `Imported ${result.tournament.name}: ${result.eventCount} events and ${result.entrantCount} entrants.`,
      )
      await refresh(year)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import this tournament.')
    } finally {
      setSyncing(false)
    }
  }

  async function handleDiscover() {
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

  const availableYears = [...new Set([...DEFAULT_YEARS, ...(status?.years ?? [])])]
    .sort((left, right) => right - left)
  const rateLimitWaitSeconds = discoveryJob === null || discoveryJob.rateLimitWaitUntil === null
    ? null
    : Math.max(0, Math.ceil(discoveryJob.rateLimitWaitUntil - Date.now() / 1_000))
  const podiumEvents = (stats?.tournaments ?? []).flatMap((tournament) =>
    tournament.events
      .filter((event) => event.bracketStarted && isMainEvent(event) === (podiumTab === 'main'))
      .map((event) => ({ tournament, event })),
  )

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Por Água Abaixo stats home">
          <span className="brand-mark">PAA</span>
          <span>Por Água Abaixo</span>
        </a>
        <span className="local-indicator"><span /> Local dashboard</span>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">START.GG TOURNAMENTS</p>
          <h1>Stats, set by set.</h1>
          <p className="hero-copy">
            A local archive of Por Água Abaixo tournaments, podiums, character picks, and player history.
          </p>
        </div>
        <div className="year-control">
          <label htmlFor="year-select">Viewing</label>
          <select
            id="year-select"
            value={year}
            onChange={(event) => setYear(event.target.value)}
            disabled={syncing || discovering}
          >
            {availableYears.map((availableYear) => (
              <option key={availableYear} value={availableYear}>{availableYear}</option>
            ))}
            <option value="all">All years</option>
          </select>
        </div>
      </section>

      {!status?.startggConfigured && (
        <div className="callout" role="status">
          <strong>Connect start.gg</strong>
          <span>Add your API token as <code>STARTGG_API_TOKEN</code> in a local <code>.env</code> file, then restart the app.</span>
        </div>
      )}

      <section className="import-panel">
        <div>
          <p className="eyebrow">BUILD YOUR ARCHIVE</p>
          <h2>Add a tournament</h2>
          <p>Import a tournament directly or discover Por Água Abaixo tournaments created by the start.gg account configured with your API token.</p>
        </div>
        <div className="import-actions">
          <form className="import-form" onSubmit={handleSync}>
            <label className="sr-only" htmlFor="tournament-slug">Tournament URL or slug</label>
            <input
              id="tournament-slug"
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              placeholder="start.gg/tournament/..."
              autoComplete="url"
              required
              disabled={discovering}
            />
            <button type="submit" disabled={syncing || discovering || !status?.startggConfigured}>
              {syncing ? 'Importing…' : 'Import tournament'}
            </button>
          </form>
          <button
            className="discover-button"
            type="button"
            onClick={() => void handleDiscover()}
            disabled={syncing || discovering || year === 'all' || !status?.startggConfigured}
          >
            {discovering ? 'Discovering…' : year === 'all' ? 'Select a year to discover' : `Discover ${year}`}
          </button>
        </div>
      </section>

      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}

      {discoveryJob && (
        <section className="discovery-progress" aria-busy={discovering}>
          <div className="discovery-progress-heading">
            <strong>
              {discoveryJob.status === 'running'
                ? discoveryJob.phase === 'discovering'
                  ? `Finding ${discoveryJob.year} tournaments`
                  : `Importing ${discoveryJob.year} tournaments`
                : discoveryJob.status === 'completed'
                  ? 'Discovery complete'
                  : 'Discovery stopped'}
            </strong>
            <span>
              {discoveryJob.processedTournamentCount} / {discoveryJob.matchedTournamentCount} tournaments processed
            </span>
          </div>
          <progress
            aria-label="Tournament discovery progress"
            max={100}
            value={discoveryJob.phase === 'discovering'
              ? undefined
              : discoveryJob.matchedTournamentCount === 0
                ? 100
                : Math.floor(discoveryJob.processedTournamentCount / discoveryJob.matchedTournamentCount * 100)}
          />
          {discoveryJob.currentSlug && (
            <p>Current tournament: <code>{discoveryJob.currentSlug}</code></p>
          )}
          {discovering && rateLimitWaitSeconds !== null && (
            <p className="rate-limit-notice" role="status">
              Rate limited by start.gg; retrying automatically
              {rateLimitWaitSeconds > 0
                ? ` in ${rateLimitWaitSeconds}s`
                : ' shortly'}
              .
            </p>
          )}
          {discoveryJob.error && <p className="discovery-error">{discoveryJob.error}</p>}
        </section>
      )}

      <section className="stat-grid" aria-label="Summary statistics">
        <StatCard label="Tournaments" value={loading ? '—' : String(stats?.tournamentCount ?? 0)} />
        <StatCard label="Events" value={loading ? '—' : String(stats?.eventCount ?? 0)} />
        <StatCard label="Podium finishes" value={loading ? '—' : String(stats?.podiumFinishes ?? 0)} />
        <StatCard label="Players" value={loading ? '—' : String(stats?.players.length ?? 0)} />
      </section>

      <div className="content-grid">
        <section className="panel">
          <PanelHeading title="Podiums" detail="Tournament event placements" />
          <div className="podium-tabs" role="tablist" aria-label="Event category">
            <button
              id="main-events-tab"
              className="podium-tab"
              type="button"
              role="tab"
              aria-selected={podiumTab === 'main'}
              aria-controls="podium-events-panel"
              tabIndex={podiumTab === 'main' ? 0 : -1}
              onClick={() => setPodiumTab('main')}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                  event.preventDefault()
                  setPodiumTab(podiumTab === 'main' ? 'extra' : 'main')
                  document.getElementById(podiumTab === 'main' ? 'extra-events-tab' : 'main-events-tab')?.focus()
                }
              }}
            >
              Torneio Principal
            </button>
            <button
              id="extra-events-tab"
              className="podium-tab"
              type="button"
              role="tab"
              aria-selected={podiumTab === 'extra'}
              aria-controls="podium-events-panel"
              tabIndex={podiumTab === 'extra' ? 0 : -1}
              onClick={() => setPodiumTab('extra')}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                  event.preventDefault()
                  setPodiumTab(podiumTab === 'extra' ? 'main' : 'extra')
                  document.getElementById(podiumTab === 'extra' ? 'main-events-tab' : 'extra-events-tab')?.focus()
                }
              }}
            >
              Torneio Extra
            </button>
          </div>
          {loading ? <EmptyState>Loading results…</EmptyState> : (
            <div
              id="podium-events-panel"
              className="table-wrap"
              role="tabpanel"
              aria-labelledby={podiumTab === 'main' ? 'main-events-tab' : 'extra-events-tab'}
              tabIndex={0}
            >
              {podiumEvents.length > 0 ? (
                <table>
                  <thead><tr><th>Tournament</th><th>1st place</th><th>2nd place</th><th>3rd place</th></tr></thead>
                  <tbody>
                    {podiumEvents.map(({ tournament, event }) => (
                      <tr key={event.id}>
                        <td><a href={`https://start.gg/tournament/${tournament.slug}`} target="_blank" rel="noreferrer">{tournament.name}</a></td>
                        <td>{placementNames(event, 1)}</td>
                        <td>{placementNames(event, 2)}</td>
                        <td>{placementNames(event, 3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <EmptyState>No events in this category for this year yet.</EmptyState>
              )}
            </div>
          )}
        </section>

        <section className="panel">
          <PanelHeading title="Character usage" detail="Selections recorded in match games" />
          {loading ? <EmptyState>Loading character data…</EmptyState> : (
            <>
              <div className="character-list">
                {(stats?.characterUsage ?? []).slice(0, 8).map((character, index) => (
                  <div className="character-row" key={character.characterId}>
                    <span className="character-rank">{String(index + 1).padStart(2, '0')}</span>
                    <span className="character-name">{character.characterName}</span>
                    <span className="character-count">{character.selections}</span>
                  </div>
                ))}
              </div>
              {stats?.characterUsage.length === 0 && <EmptyState>No recorded character selections yet.</EmptyState>}
            </>
          )}
          <p className="footnote">Only character selections entered for individual games by tournament staff are counted.</p>
        </section>
      </div>

      <section className="panel player-panel">
        <PanelHeading title="Player history" detail="Tournaments and events found in entrant data" />
        {loading ? <EmptyState>Loading player history…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Player</th><th>Tournaments</th><th>History</th></tr></thead>
              <tbody>
                {(stats?.players ?? []).map((player) => (
                  <tr key={player.id}>
                    <td className="player-name">{player.gamerTag}</td>
                    <td>{player.tournamentCount}</td>
                    <td>
                      <div className="history-list">
                        {player.tournaments.map((tournament) => (
                          <a
                            key={tournament.id}
                            href={`https://start.gg/tournament/${tournament.slug}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {tournament.name} <span>{formatDate(tournament.startAt)}</span>
                          </a>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {stats?.players.length === 0 && <EmptyState>No player entries for this year yet.</EmptyState>}
          </div>
        )}
      </section>

      <footer className="footer">
        <span>{status?.tournamentCount ?? 0} tournaments saved on this device</span>
        <span>Attendance is based on start.gg entrant data, not independently verified attendance.</span>
      </footer>
    </main>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

function PanelHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="panel-heading">
      <div><h2>{title}</h2><p>{detail}</p></div>
    </div>
  )
}

function EmptyState({ children }: { children: string }) {
  return <p className="empty-state">{children}</p>
}

export default App
