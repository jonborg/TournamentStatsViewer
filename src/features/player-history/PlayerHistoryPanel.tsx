import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { formatDate } from '../../shared/utils/formatDate'
import { tournamentEditionLabel } from '../../shared/utils/tournamentEdition'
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
      <PanelHeading title="Participations" detail="Tournament participation from entrant data" />
      {loading ? <EmptyState>Loading participations…</EmptyState> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Player</th><th>Participations</th><th>Tournaments</th></tr></thead>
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
                          aria-label={tournament.name}
                        >
                          {tournamentEditionLabel(tournament.name, tournament.slug)}
                          <span>{formatDate(tournament.startAt)}</span>
                        </a>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {stats?.players.length === 0 && <EmptyState>No participations for this year yet.</EmptyState>}
        </div>
      )}
    </section>
  )
}
