import { useState } from 'react'
import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { getPlayerHeadToHeads, paginateItems, POTY_PAGE_SIZE } from './headToHead'
import './poty.css'

function TablePlaceholderRows({ count, columns }: { count: number; columns: number }) {
  return Array.from({ length: count }, (_, index) => (
    <tr key={`placeholder-${index}`} className="table-placeholder-row" aria-hidden="true">
      <td colSpan={columns} />
    </tr>
  ))
}

function TablePagination({
  label,
  page,
  pageCount,
  onPageChange,
}: {
  label: string
  page: number
  pageCount: number
  onPageChange: (page: number) => void
}) {
  if (pageCount <= 1) {
    return <div className="table-pagination table-pagination-placeholder" aria-hidden="true" />
  }

  return (
    <nav className="table-pagination" aria-label={`${label} pagination`}>
      <button type="button" disabled={page === 0} onClick={() => onPageChange(page - 1)}>
        Previous
      </button>
      <span aria-live="polite">Page {page + 1} of {pageCount}</span>
      <button
        type="button"
        disabled={page === pageCount - 1}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>
    </nav>
  )
}

export function PlayerOfTheYearPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const [requestedPages, setRequestedPages] = useState<Record<string, number>>({})
  const [requestedTournamentPages, setRequestedTournamentPages] = useState<Record<string, number>>({})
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
        } = paginateItems(playerHeadToHeads, requestedPages[player.playerId] ?? 0)
        const {
          items: visibleTournaments,
          page: tournamentPage,
          pageCount: tournamentPageCount,
        } = paginateItems(
          player.tournaments,
          requestedTournamentPages[player.playerId] ?? 0,
        )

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
                <dt>Total games won</dt>
                <dd>{player.totalGamesWon}</dd>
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

            <div className="poty-table-section">
              <h3 className="poty-subheading">Tournament participation</h3>
              {player.tournaments.length > 0 ? (
                <>
                  <div className="table-wrap">
                    <table className="poty-tournament-table">
                      <thead>
                        <tr>
                          <th>Tournament</th>
                          <th className="usage-count">Sets won</th>
                          <th className="usage-count">Sets played</th>
                          <th className="usage-count">Sets DQ</th>
                          <th className="usage-count">Games won</th>
                          <th className="usage-count">Games played</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleTournaments.map((tournament) => (
                          <tr key={tournament.tournamentId}>
                            <td>{tournament.tournamentName}</td>
                            <td className="usage-count">{tournament.setsWon}</td>
                            <td className="usage-count">{tournament.setsPlayed}</td>
                            <td className="usage-count">{tournament.setsDq}</td>
                            <td className="usage-count">{tournament.gamesWon}</td>
                            <td className="usage-count">{tournament.gamesPlayed}</td>
                          </tr>
                        ))}
                        <TablePlaceholderRows
                          count={POTY_PAGE_SIZE - visibleTournaments.length}
                          columns={6}
                        />
                      </tbody>
                    </table>
                  </div>
                  <TablePagination
                    label={`${player.gamerTag} tournament`}
                    page={tournamentPage}
                    pageCount={tournamentPageCount}
                    onPageChange={(nextPage) => setRequestedTournamentPages((current) => ({
                      ...current,
                      [player.playerId]: nextPage,
                    }))}
                  />
                </>
              ) : (
                <EmptyState>No tournament participation recorded.</EmptyState>
              )}
            </div>

            <div className="poty-table-section">
              <h3 className="poty-subheading">Head-to-head</h3>
              {playerHeadToHeads.length > 0 ? (
                <>
                  <div className="table-wrap">
                    <table className="poty-head-to-head-table">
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
                        <TablePlaceholderRows
                          count={POTY_PAGE_SIZE - visibleHeadToHeads.length}
                          columns={2}
                        />
                      </tbody>
                    </table>
                  </div>
                  <TablePagination
                    label={`${player.gamerTag} head-to-head`}
                    page={page}
                    pageCount={pageCount}
                    onPageChange={(nextPage) => setRequestedPages((current) => ({
                      ...current,
                      [player.playerId]: nextPage,
                    }))}
                  />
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
