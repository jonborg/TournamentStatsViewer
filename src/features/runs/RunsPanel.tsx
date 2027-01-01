import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { formatDate } from '../../shared/utils/formatDate'
import './runs.css'

export function RunsPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const runs = stats?.runs

  return (
    <div className="runs-grid">
      <section className="panel">
        <PanelHeading
          title="Tournament-winning undefeated runs"
          detail="Event winners who lost no recorded games · oldest tournament first"
        />
        {loading ? <EmptyState>Loading runs…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Date</th>
                  <th>Tournament</th>
                  <th>Event</th>
                  <th>Event type</th>
                  <th>Sets won</th>
                </tr>
              </thead>
              <tbody>
                {(runs?.undefeatedRuns ?? []).map((run) => (
                  <tr key={`${run.playerId}-${run.eventId}`}>
                    <td className="runs-player">{run.gamerTag}</td>
                    <td>{formatDate(run.tournamentStartAt)}</td>
                    <td>
                      <a
                        href={`https://start.gg/tournament/${run.tournamentSlug}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {run.tournamentName}
                      </a>
                    </td>
                    <td>{run.eventName}</td>
                    <td>{run.eventType}</td>
                    <td>{run.setsWon}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!runs?.undefeatedRuns.length && (
              <EmptyState>No undefeated game runs for this year.</EmptyState>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading
          title="Longest losers-bracket runs"
          detail="Top 10 consecutive completed set wins in the Losers bracket"
        />
        {loading ? <EmptyState>Loading losers-bracket runs…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Tournament</th>
                  <th>Event</th>
                  <th>Consecutive wins</th>
                  <th>Rounds</th>
                </tr>
              </thead>
              <tbody>
                {(runs?.longestLosersRuns ?? []).map((run, index) => (
                  <tr key={`${run.playerId}-${run.eventId}`}>
                    <td>{index + 1}</td>
                    <td className="runs-player">{run.gamerTag}</td>
                    <td>
                      <a
                        href={`https://start.gg/tournament/${run.tournamentSlug}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {run.tournamentName}
                      </a>
                    </td>
                    <td>{run.eventName}</td>
                    <td>{run.consecutiveWins}</td>
                    <td>
                      {run.startRound === run.endRound
                        ? run.startRound
                        : `${run.startRound}–${run.endRound}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!runs?.longestLosersRuns.length && (
              <EmptyState>No completed double-elimination Losers-bracket wins for this year.</EmptyState>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
