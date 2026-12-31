import { useEffect, useState, type FormEvent } from 'react'
import {
  getApiStatus,
  getDashboardStats,
  syncTournament,
  type ApiStatus,
  type DashboardStats,
} from './api'

const DEFAULT_YEARS = [2026, 2027]

function formatDate(timestamp: number | null): string {
  if (timestamp === null) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(timestamp * 1000))
}

function App() {
  const [year, setYear] = useState('2026')
  const [status, setStatus] = useState<ApiStatus | null>(null)
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [slug, setSlug] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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

  const availableYears = [...new Set([...DEFAULT_YEARS, ...(status?.years ?? [])])]
    .sort((left, right) => right - left)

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
          <select id="year-select" value={year} onChange={(event) => setYear(event.target.value)}>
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
          <p>Paste a start.gg tournament URL or its slug. The app saves its events and results locally.</p>
        </div>
        <form className="import-form" onSubmit={handleSync}>
          <label className="sr-only" htmlFor="tournament-slug">Tournament URL or slug</label>
          <input
            id="tournament-slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="start.gg/tournament/..."
            autoComplete="url"
            required
          />
          <button type="submit" disabled={syncing || !status?.startggConfigured}>
            {syncing ? 'Importing…' : 'Import tournament'}
          </button>
        </form>
      </section>

      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}

      <section className="stat-grid" aria-label="Summary statistics">
        <StatCard label="Tournaments" value={loading ? '—' : String(stats?.tournamentCount ?? 0)} />
        <StatCard label="Events" value={loading ? '—' : String(stats?.eventCount ?? 0)} />
        <StatCard label="Podium finishes" value={loading ? '—' : String(stats?.podiumFinishes ?? 0)} />
        <StatCard label="Players" value={loading ? '—' : String(stats?.players.length ?? 0)} />
      </section>

      <div className="content-grid">
        <section className="panel">
          <PanelHeading title="Podiums" detail="Top three event placements" />
          {loading ? <EmptyState>Loading results…</EmptyState> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Player / entrant</th><th>Event</th><th>Tournament</th><th>Place</th></tr></thead>
                <tbody>
                  {(stats?.tournaments ?? []).flatMap((tournament) =>
                    tournament.events.flatMap((event) => event.podiums.map((podium) => (
                      <tr key={`${event.id}-${podium.entrantId}`}>
                        <td>{podium.players.join(', ') || podium.entrantName}</td>
                        <td>{event.name}</td>
                        <td><a href={`https://start.gg/tournament/${tournament.slug}`} target="_blank" rel="noreferrer">{tournament.name}</a></td>
                        <td><span className={`place place-${podium.placement}`}>#{podium.placement}</span></td>
                      </tr>
                    ))),
                  )}
                </tbody>
              </table>
              {stats?.podiumFinishes === 0 && <EmptyState>No podiums for this year yet.</EmptyState>}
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
