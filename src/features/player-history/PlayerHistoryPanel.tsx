import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { formatDate } from '../../shared/utils/formatDate'
import './player-history.css'

export function PlayerHistoryPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  return (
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
  )
}
