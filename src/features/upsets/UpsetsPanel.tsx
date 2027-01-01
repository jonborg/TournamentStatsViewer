import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import './upsets.css'

export function UpsetsPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const upsets = stats?.upsets

  return (
    <div className="upsets-grid">
      <section className="panel">
        <PanelHeading
          title="Biggest upsets"
          detail="Completed double-elimination sets · UF = max(0, winner tier − loser tier)"
        />
        {loading ? <EmptyState>Loading upsets…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Tournament</th>
                  <th>Event</th>
                  <th>Round</th>
                  <th>Winner (seed)</th>
                  <th>Loser (seed)</th>
                  <th>UF</th>
                </tr>
              </thead>
              <tbody>
                {(upsets?.topUpsets ?? []).map((upset, index) => (
                  <tr key={upset.setId}>
                    <td>{index + 1}</td>
                    <td>
                      <a
                        href={`https://start.gg/tournament/${upset.tournamentSlug}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {upset.tournamentName}
                      </a>
                    </td>
                    <td>{upset.eventName}</td>
                    <td>{upset.roundText ?? '—'}</td>
                    <td className="upsets-player">{upset.winnerName} ({upset.winnerSeed})</td>
                    <td>{upset.loserName} ({upset.loserSeed})</td>
                    <td>{upset.upsetFactor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!upsets?.topUpsets.length && (
              <EmptyState>
                No seeded double-elimination upsets for this year. Re-sync tournaments to import seeds and bracket formats.
              </EmptyState>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading
          title="Tournament runs with biggest cumulative upset factor"
          detail="Player/event runs · cumulative UF from upset wins"
        />
        {loading ? <EmptyState>Loading runs…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Tournament</th>
                  <th>Event</th>
                  <th>Upset wins</th>
                  <th>Total UF</th>
                </tr>
              </thead>
              <tbody>
                {(upsets?.topRuns ?? []).map((run, index) => (
                  <tr key={`${run.playerId}-${run.eventId}`}>
                    <td>{index + 1}</td>
                    <td className="upsets-player">{run.gamerTag}</td>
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
                    <td>{run.upsetWins}</td>
                    <td>{run.upsetFactor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!upsets?.topRuns.length && (
              <EmptyState>
                No player runs with seeded upsets for this year. Re-sync tournaments to import seeds and bracket formats.
              </EmptyState>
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
                {(upsets?.longestLosersRuns ?? []).map((run, index) => (
                  <tr key={`${run.playerId}-${run.eventId}`}>
                    <td>{index + 1}</td>
                    <td className="upsets-player">{run.gamerTag}</td>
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
            {!upsets?.longestLosersRuns.length && (
              <EmptyState>No completed double-elimination Losers-bracket wins for this year.</EmptyState>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
