import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { tournamentEditionLabel } from '../../shared/utils/tournamentEdition'

export function TournamentWinStreaksPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const streaks = stats?.tournamentWinStreaks ?? []

  return (
    <section className="panel win-streaks-panel">
      <PanelHeading title="Tournament win streaks" detail="Consecutive main-event wins by edition" />
      {loading ? <EmptyState>Loading results…</EmptyState> : streaks.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Player</th><th>Tournaments won</th><th>Streak editions</th></tr>
            </thead>
            <tbody>
              {streaks.map((streak) => (
                <tr key={`${streak.playerId}-${streak.tournaments[0]?.id}`}>
                  <td>{streak.gamerTag}</td>
                  <td>{streak.tournamentsWon}</td>
                  <td>
                    {streak.tournaments.map((tournament, index) => (
                      <span key={tournament.id}>
                        {index > 0 && ', '}
                        <a
                          href={`https://start.gg/tournament/${tournament.slug}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {tournamentEditionLabel(tournament.name, tournament.slug)}
                        </a>
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState>No consecutive tournament wins for this period yet.</EmptyState>
      )}
    </section>
  )
}
