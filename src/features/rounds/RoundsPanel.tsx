import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { formatDate } from '../../shared/utils/formatDate'
import './rounds.css'

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = seconds % 60
  return hours > 0
    ? `${hours}h ${minutes}m ${remainingSeconds}s`
    : `${minutes}m ${remainingSeconds}s`
}

export function RoundsPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const rounds = stats?.rounds

  return (
    <div className="rounds-grid">
      <section className="panel rounds-grand-finals">
        <PanelHeading title="Grand Finals" detail="Main event · GF + reset pairs count once · top 10 players" />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table className="grand-finals-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>GF participations</th>
                  <th>Total GF won</th>
                  <th>GF won that caused reset</th>
                  <th>GF resets won</th>
                  <th>GF resets won caused by player</th>
                </tr>
              </thead>
              <tbody>
                {(rounds?.grandFinals ?? []).map((player, index) => (
                  <tr key={player.playerId}>
                    <td>{index + 1}</td>
                    <td className="rounds-player">{player.gamerTag}</td>
                    <td>{player.participations}</td>
                    <td>{player.grandFinalsWon}</td>
                    <td>{player.grandFinalsWonCausingReset}</td>
                    <td>{player.grandFinalResetsWon}</td>
                    <td>{player.grandFinalResetsWonCausedByPlayer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.grandFinals.length && <EmptyState>No Grand Final set data for this year. Re-sync tournaments to import sets.</EmptyState>}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading title="Game 10 wins" detail="Game 5 of Grand Finals reset after a Game 5 Grand Finals · all results" />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Tournament</th><th>Event</th><th>Player</th><th>Caused the reset?</th></tr></thead>
              <tbody>
                {(rounds?.gameTenWins ?? []).map((game) => (
                  <tr key={`${game.setId}-${game.playerId}`}>
                    <td>{game.tournamentName}</td>
                    <td>{game.eventName}</td>
                    <td className="rounds-player">{game.gamerTag}</td>
                    <td>{game.causedReset ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.gameTenWins.length && <EmptyState>No ten-game Grand Final sets for this year. Re-sync tournaments to import game winners.</EmptyState>}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading title="Top win rate" detail="Completed set win rate · top 10 players" />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Win rate</th><th>Tournaments</th></tr></thead>
              <tbody>
                {(rounds?.topWinRate ?? []).map((player, index) => (
                  <tr key={player.playerId}>
                    <td>{index + 1}</td><td className="rounds-player">{player.gamerTag}</td>
                    <td>{player.winRate.toFixed(1)}%</td>
                    <td>{player.tournamentCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.topWinRate.length && <EmptyState>No completed set results for this year. Re-sync tournaments to import sets.</EmptyState>}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading title="Game 4 wins" detail="Individual Game 4 winners · top 10 players" />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Wins</th></tr></thead>
              <tbody>
                {(rounds?.gameFourWins ?? []).map((player, index) => (
                  <tr key={player.playerId}>
                    <td>{index + 1}</td><td className="rounds-player">{player.gamerTag}</td>
                    <td>{player.wins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.gameFourWins.length && <EmptyState>No Game 4 results for this year. Re-sync tournaments to import game winners.</EmptyState>}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading title="Game 5 wins" detail="Individual Game 5 winners · top 10 players" />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Wins</th></tr></thead>
              <tbody>
                {(rounds?.gameFiveWins ?? []).map((player, index) => (
                  <tr key={player.playerId}>
                    <td>{index + 1}</td><td className="rounds-player">{player.gamerTag}</td>
                    <td>{player.wins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.gameFiveWins.length && <EmptyState>No Game 5 results for this year. Re-sync tournaments to import game winners.</EmptyState>}
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeading title="Most played head-to-head" detail="Completed sets · top 10 matchups" />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Matchup</th><th>Set wins (P1–P2)</th></tr></thead>
              <tbody>
                {(rounds?.headToHeads ?? []).map((matchup, index) => (
                  <tr key={`${matchup.playerOne}-${matchup.playerTwo}-${index}`}>
                    <td>{index + 1}</td>
                    <td className="rounds-player">{matchup.playerOne} vs. {matchup.playerTwo}</td>
                    <td>{matchup.playerOneWins}-{matchup.playerTwoWins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.headToHeads.length && <EmptyState>No head-to-head set data for this year. Re-sync tournaments to import sets.</EmptyState>}
          </div>
        )}
      </section>

      <section className="panel rounds-longest">
        <PanelHeading
          title="Longest sets"
          detail="Top 10 completed sets · start.gg set start to completion"
        />
        {loading ? <EmptyState>Loading rounds…</EmptyState> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Tournament</th><th>Event</th><th>Players</th><th>Duration</th><th>Timing</th><th>Streamed</th></tr></thead>
              <tbody>
                {(rounds?.longestSets ?? []).map((set, index) => (
                  <tr key={set.setId}>
                    <td>{index + 1}</td>
                    <td>
                      <a href={`https://start.gg/tournament/${set.tournamentSlug}`} target="_blank" rel="noreferrer">
                        {set.tournamentName}
                      </a>
                    </td>
                    <td>{set.eventName}</td>
                    <td className="rounds-player">{set.players.join(' vs. ') || '—'}</td>
                    <td>{formatDuration(set.durationSeconds)}</td>
                    <td>
                      <span title={`${formatDate(set.startedAt)} – ${formatDate(set.completedAt)}`}>
                        {set.timingSource === 'set-start' ? 'Set start' : '—'}
                      </span>
                    </td>
                    <td>{set.wentOnStream ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rounds?.longestSets.length && <EmptyState>No completed sets with timing data for this year. Re-sync tournaments to import sets.</EmptyState>}
          </div>
        )}
      </section>
    </div>
  )
}
