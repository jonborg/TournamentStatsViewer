import { useCallback, useEffect, useState } from 'react'
import {
  getApiStatus,
  getDashboardStats,
  type ApiStatus,
  type DashboardStats,
} from './shared/api'
import { ArchivePanel } from './features/archive/ArchivePanel'
import { CharacterUsagePanel } from './features/character-usage/CharacterUsagePanel'
import { StageUsagePanel } from './features/character-usage/StageUsagePanel'
import { EventLeaderboardPanel } from './features/podiums/EventLeaderboardPanel'
import { PlayerHistoryPanel } from './features/player-history/PlayerHistoryPanel'
import { PodiumPanel } from './features/podiums/PodiumPanel'
import { PlayerOfTheYearPanel } from './features/poty/PlayerOfTheYearPanel'
import { RoundsPanel } from './features/rounds/RoundsPanel'
import { RunsPanel } from './features/runs/RunsPanel'
import { UpsetsPanel } from './features/upsets/UpsetsPanel'
import { TournamentWinStreaksPanel } from './features/win-streaks/TournamentWinStreaksPanel'
import { StatCard } from './shared/components/StatCard'
import { currentUtcYear } from './shared/utils/time'

const CURRENT_YEAR = currentUtcYear()
const DEFAULT_YEARS = [CURRENT_YEAR, CURRENT_YEAR + 1]

function App() {
  const [year, setYear] = useState(String(CURRENT_YEAR))
  const [initialYearResolved, setInitialYearResolved] = useState(false)
  const [activePage, setActivePage] = useState<'dashboard' | 'poty' | 'characters' | 'stages' | 'participations' | 'rounds' | 'runs' | 'upsets'>('dashboard')
  const [status, setStatus] = useState<ApiStatus | null>(null)
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleArchiveBusyChange = useCallback((busy: boolean) => {
    setArchiveBusy(busy)
  }, [])

  const refresh = useCallback(async (selectedYear: string) => {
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
  }, [])

  useEffect(() => {
    void refresh(year)
  }, [year, refresh])

  useEffect(() => {
    if (!status || initialYearResolved) return
    setInitialYearResolved(true)
    if (status.years.includes(CURRENT_YEAR)) return
    const latestYear = status.years[0]
    if (latestYear !== undefined) setYear(String(latestYear))
  }, [initialYearResolved, status])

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
          <select
            id="year-select"
            value={year}
            onChange={(event) => {
              setInitialYearResolved(true)
              setYear(event.target.value)
            }}
            disabled={archiveBusy}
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

      <ArchivePanel
        year={year}
        status={status}
        onRefresh={refresh}
        onBusyChange={handleArchiveBusyChange}
      />

      {error && <div className="alert error" role="alert">{error}</div>}

      <nav className="main-tabs" aria-label="Main sections">
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'dashboard' ? 'page' : undefined}
          onClick={() => setActivePage('dashboard')}
        >
          Dashboard
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'characters' ? 'page' : undefined}
          onClick={() => setActivePage('characters')}
        >
          Characters
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'stages' ? 'page' : undefined}
          onClick={() => setActivePage('stages')}
        >
          Stages
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'participations' ? 'page' : undefined}
          onClick={() => setActivePage('participations')}
        >
          Participations
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'rounds' ? 'page' : undefined}
          onClick={() => setActivePage('rounds')}
        >
          Rounds
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'runs' ? 'page' : undefined}
          onClick={() => setActivePage('runs')}
        >
          Runs
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'upsets' ? 'page' : undefined}
          onClick={() => setActivePage('upsets')}
        >
          Upsets
        </button>
        <button
          className="main-tab"
          type="button"
          aria-current={activePage === 'poty' ? 'page' : undefined}
          onClick={() => setActivePage('poty')}
        >
          POTY
        </button>
      </nav>

      {activePage === 'dashboard' ? (
        <>
          <section className="stat-grid" aria-label="Summary statistics">
            <StatCard label="Tournaments done" value={loading ? '—' : String(stats?.tournamentCount ?? 0)} />
            <StatCard label="Unique players" value={loading ? '—' : String(stats?.players.length ?? 0)} />
            <StatCard label="Distinct main-event winners" value={loading ? '—' : String(stats?.distinctMainEventWinners ?? 0)} />
            <StatCard label="Distinct characters played" value={loading ? '—' : String(stats?.distinctCharacterCount ?? 0)} />
            <StatCard label="Sets played" value={loading ? '—' : String(stats?.setsPlayed ?? 0)} />
            <StatCard label="Games played" value={loading ? '—' : String(stats?.gamesPlayed ?? 0)} />
          </section>

          <TournamentWinStreaksPanel loading={loading} stats={stats} />

          <div className="content-grid">
            <PodiumPanel loading={loading} stats={stats} />
            <EventLeaderboardPanel loading={loading} stats={stats} />
          </div>
        </>
      ) : activePage === 'poty' ? (
        <PlayerOfTheYearPanel loading={loading} stats={stats} />
      ) : activePage === 'characters' ? (
        <CharacterUsagePanel loading={loading} stats={stats} />
      ) : activePage === 'stages' ? (
        <StageUsagePanel loading={loading} stats={stats} />
      ) : activePage === 'rounds' ? (
        <RoundsPanel loading={loading} stats={stats} />
      ) : activePage === 'runs' ? (
        <RunsPanel loading={loading} stats={stats} />
      ) : activePage === 'upsets' ? (
        <UpsetsPanel loading={loading} stats={stats} />
      ) : (
        <PlayerHistoryPanel loading={loading} stats={stats} />
      )}

      <footer className="footer">
        <span>{status?.tournamentCount ?? 0} tournaments saved on this device</span>
        <span>Attendance is based on start.gg entrant data, not independently verified attendance.</span>
      </footer>
    </main>
  )
}

export default App
