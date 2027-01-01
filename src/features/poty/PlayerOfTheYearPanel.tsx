import { useState } from 'react'
import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { getPlayerHeadToHeads, paginateHeadToHeads } from './headToHead'
import './poty.css'

export function PlayerOfTheYearPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const [requestedPages, setRequestedPages] = useState<Record<string, number>>({})
  const players = stats?.poty.players ?? []
  const headToHeads = stats?.poty.headToHeads ?? []

  return (
    <div className="poty-player-sections">
      {loading ? (
        <section className="panel">
          <PanelHeading title="Player of the Year" detail="Main-event winners and their year statistics" />
          <EmptyState>Loading POTY data…</EmptyState>
        </section>
      ) : players.length === 0 ? (
        <section className="panel">
          <PanelHeading title="Player of the Year" detail="Main-event winners and their year statistics" />
          <EmptyState>No main-event winners recorded for this year.</EmptyState>
        </section>
      ) : players.map((player) => {
        const playerHeadToHeads = getPlayerHeadToHeads(player.playerId, headToHeads)
        const {
          items: visibleHeadToHeads,
          page,
          pageCount,
        } = paginateHeadToHeads(playerHeadToHeads, requestedPages[player.playerId] ?? 0)

        return (
          <section className="panel poty-player-section" key={player.playerId}>
            <PanelHeading title={player.gamerTag} detail="Player of the Year statistics" />
            <dl className="poty-metrics">
              <div className="poty-metric">
                <dt>Main events won</dt>
                <dd>{player.mainEventsWon}</dd>
              </div>
              <div className="poty-metric">
                <dt>Podiums reached</dt>
                <dd>{player.podiumsReached}</dd>
              </div>
              <div className="poty-metric">
                <dt>Grand finals played</dt>
                <dd>{player.grandFinalsPlayed}</dd>
              </div>
              <div className="poty-metric">
                <dt>Win rate</dt>
                <dd>{player.winRate.toFixed(1)}%</dd>
              </div>
              <div className="poty-metric">
                <dt>Sets won</dt>
                <dd>{player.setsWon}</dd>
              </div>
              <div className="poty-metric">
                <dt>Total participations</dt>
                <dd>{player.totalParticipations}</dd>
              </div>
              <div className="poty-metric">
                <dt>Characters used</dt>
                <dd>{player.totalCharactersUsed}</dd>
              </div>
            </dl>

            <div>
              <h3 className="poty-subheading">Head-to-head</h3>
              {playerHeadToHeads.length > 0 ? (
                <>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Opponent</th>
                          <th className="usage-count" aria-label={`Set wins, ${player.gamerTag} to opponent`}>
                            Set wins (player–opponent)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleHeadToHeads.map((matchup) => (
                          <tr key={matchup.opponentId}>
                            <td>{matchup.opponent}</td>
                            <td className="usage-count">
                              {matchup.playerWins}-{matchup.opponentWins}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {pageCount > 1 && (
                    <nav
                      className="table-pagination poty-pagination"
                      aria-label={`${player.gamerTag} head-to-head pagination`}
                    >
                      <button
                        type="button"
                        disabled={page === 0}
                        onClick={() => setRequestedPages((current) => ({
                          ...current,
                          [player.playerId]: page - 1,
                        }))}
                      >
                        Previous
                      </button>
                      <span aria-live="polite">Page {page + 1} of {pageCount}</span>
                      <button
                        type="button"
                        disabled={page === pageCount - 1}
                        onClick={() => setRequestedPages((current) => ({
                          ...current,
                          [player.playerId]: page + 1,
                        }))}
                      >
                        Next
                      </button>
                    </nav>
                  )}
                </>
              ) : (
                <EmptyState>No completed head-to-head sets recorded.</EmptyState>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
