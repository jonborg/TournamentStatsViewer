import { useState } from 'react'
import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { formatDate } from '../../shared/utils/formatDate'
import './character-usage.css'

export function CharacterUsagePanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const [selectedCharacterId, setSelectedCharacterId] = useState('')
  const characters = stats?.characterUsage ?? []
  const selectedCharacter = characters.find(({ characterId }) => characterId === selectedCharacterId)
    ?? characters[0]

  return (
    <section className="panel character-usage-panel">
      <PanelHeading title="Characters" detail="Match-game character picks, by player and tournament" />
      {loading ? <EmptyState>Loading character data…</EmptyState> : (
        <>
          {characters.length > 0 ? (
            <div className="character-browser">
              <section className="character-picker" aria-label="All character totals">
                <h3>All characters</h3>
                <div className="table-wrap">
                  <table className="character-count-table">
                    <thead>
                      <tr>
                        <th>Character</th>
                        <th className="usage-count" aria-label="Torneio Principal">TP</th>
                        <th className="usage-count" aria-label="Torneio Extra">TE</th>
                        <th className="usage-count">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {characters.map((character) => (
                        <tr key={character.characterId}>
                          <td>
                            <button
                              className="character-select"
                              type="button"
                              aria-pressed={character.characterId === selectedCharacter?.characterId}
                              onClick={() => setSelectedCharacterId(character.characterId)}
                            >
                              {character.characterName}
                            </button>
                          </td>
                          <td className="usage-count">{character.mainSelections}</td>
                          <td className="usage-count">{character.extraSelections}</td>
                          <td className="usage-count">{character.selections}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {selectedCharacter && (
                <section
                  className="character-details"
                  aria-labelledby="selected-character-heading"
                >
                  <h3 id="selected-character-heading" aria-live="polite">
                    {selectedCharacter.characterName}
                  </h3>
                  <p className="character-total">
                    TP: {selectedCharacter.mainSelections}
                    {' · '}TE: {selectedCharacter.extraSelections}
                    {' · '}Total: {selectedCharacter.selections}
                  </p>
                  <div className="character-breakdown-grid">
                    <section className="character-breakdown">
                      <h4>Players</h4>
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Player</th><th>Total</th></tr></thead>
                          <tbody>
                            {selectedCharacter.players.map((player) => (
                              <tr key={player.playerId}>
                                <td>{player.gamerTag}</td>
                                <td className="usage-count">{player.selections}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {selectedCharacter.players.length === 0 && (
                          <EmptyState>No player usage recorded for this character.</EmptyState>
                        )}
                      </div>
                    </section>
                    <section className="character-breakdown">
                      <h4>Tournaments</h4>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Tournament</th>
                              <th>Date</th>
                              <th className="usage-count" aria-label="Torneio Principal">TP</th>
                              <th className="usage-count" aria-label="Torneio Extra">TE</th>
                              <th className="usage-count">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedCharacter.tournaments.map((tournament) => (
                              <tr key={tournament.tournamentId}>
                                <td>
                                  <a
                                    href={`https://start.gg/tournament/${tournament.tournamentSlug}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {tournament.tournamentName}
                                  </a>
                                </td>
                                <td>{formatDate(tournament.startAt)}</td>
                                <td className="usage-count">{tournament.mainSelections}</td>
                                <td className="usage-count">{tournament.extraSelections}</td>
                                <td className="usage-count">{tournament.selections}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {selectedCharacter.tournaments.length === 0 && (
                          <EmptyState>No tournament usage recorded for this character.</EmptyState>
                        )}
                      </div>
                    </section>
                  </div>
                </section>
              )}
            </div>
          ) : (
            <EmptyState>No recorded character selections yet.</EmptyState>
          )}
        </>
      )}
      <p className="footnote">
        Only picks entered for individual games by tournament staff are counted. Team-entrant picks
        are associated with each participant listed for that entrant.
      </p>
    </section>
  )
}
