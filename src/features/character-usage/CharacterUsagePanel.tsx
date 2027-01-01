import { useState } from 'react'
import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import { formatDate } from '../../shared/utils/formatDate'
import './character-usage.css'

const pageSize = 10

const availableCharacterIcons = [
  'banjo_and_kazooie',
  'bayonetta',
  'bowser',
  'bowser_jr',
  'byleth',
  'captain_falcon',
  'chrom',
  'cloud',
  'corrin',
  'daisy',
  'dark_pit',
  'dark_samus',
  'diddy_kong',
  'donkey_kong',
  'dq_hero',
  'dr_mario',
  'duck_hunt',
  'falco',
  'fox',
  'ganondorf',
  'greninja',
  'ice_climbers',
  'ike',
  'incineroar',
  'inkling',
  'isabelle',
  'jigglypuff',
  'joker',
  'kazuya',
  'ken',
  'king_dedede',
  'king_k_rool',
  'kirby',
  'link',
  'little_mac',
  'lucario',
  'lucas',
  'lucina',
  'luigi',
  'mario',
  'marth',
  'mega_man',
  'meta_knight',
  'mewtwo',
  'mii_brawler',
  'mii_gunner',
  'mii_swordfighter',
  'minmin',
  'mr_game_and_watch',
  'ness',
  'olimar',
  'pac_man',
  'palutena',
  'peach',
  'pichu',
  'pikachu',
  'piranha_plant',
  'pit',
  'pokemon_trainer',
  'pyra',
  'random',
  'richter',
  'ridley',
  'rob',
  'robin',
  'rosalina',
  'roy',
  'ryu',
  'samus',
  'sephiroth',
  'sheik',
  'shulk',
  'simon',
  'snake',
  'sonic',
  'sora',
  'steve',
  'terry',
  'toon_link',
  'villager',
  'wario',
  'wii_fit_trainer',
  'wolf',
  'yoshi',
  'young_link',
  'zelda',
  'zero_suit_samus',
] as const

const characterIconAliases: Record<string, string> = {
  banjo_kazooie: 'banjo_and_kazooie',
  hero: 'dq_hero',
  mythra: 'pyra',
  min_min: 'minmin',
  pyra_and_mythra: 'pyra',
  random_character: 'random',
  r_o_b: 'rob',
  simon_belmont: 'simon',
}

const characterIconLabels: Record<string, string> = {
  banjo_and_kazooie: 'Banjo & Kazooie',
  dq_hero: 'Hero',
  dr_mario: 'Dr. Mario',
  king_k_rool: 'King K. Rool',
  minmin: 'Min Min',
  mr_game_and_watch: 'Mr. Game & Watch',
  pac_man: 'Pac-Man',
  pyra: 'Pyra & Mythra',
  random: 'Random',
  rob: 'R.O.B.',
  simon: 'Simon Belmont',
  wii_fit_trainer: 'Wii Fit Trainer',
}

function characterIconName(characterName: string): string {
  const normalizedName = characterName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
  return characterIconAliases[normalizedName] ?? normalizedName
}

function characterIconSrc(characterName: string): string {
  return `/icons/ssbu/${characterIconName(characterName)}/1.png`
}

function characterIconLabel(iconName: string): string {
  return characterIconLabels[iconName]
    ?? iconName.split('_').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ')
}

function getTopPlayers(characters: DashboardStats['characterUsage']) {
  const players = new Map<string, { gamerTag: string; characterIcons: Map<string, number> }>()

  for (const character of characters) {
    const iconName = characterIconName(character.characterName)
    for (const player of character.players) {
      const usage = players.get(player.playerId) ?? {
        gamerTag: player.gamerTag,
        characterIcons: new Map<string, number>(),
      }
      usage.characterIcons.set(
        iconName,
        (usage.characterIcons.get(iconName) ?? 0) + player.selections,
      )
      players.set(player.playerId, usage)
    }
  }

  return Array.from(players, ([playerId, usage]) => ({
    playerId,
    gamerTag: usage.gamerTag,
    characterIcons: [...usage.characterIcons]
      .sort(([leftName, leftUsage], [rightName, rightUsage]) => (
        rightUsage - leftUsage
        || characterIconLabel(leftName).localeCompare(characterIconLabel(rightName))
      ))
      .map(([iconName]) => iconName),
    total: usage.characterIcons.size,
  }))
    .sort((left, right) => right.total - left.total || left.gamerTag.localeCompare(right.gamerTag))
    .slice(0, 10)
}

function paginate<T>(items: T[], requestedPage: number) {
  const pageCount = Math.ceil(items.length / pageSize)
  const page = Math.min(requestedPage, Math.max(pageCount - 1, 0))
  return {
    items: items.slice(page * pageSize, (page + 1) * pageSize),
    page,
    pageCount,
  }
}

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

export function CharacterUsagePanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const [selectedCharacterId, setSelectedCharacterId] = useState('')
  const [characterPage, setCharacterPage] = useState(0)
  const [playerPage, setPlayerPage] = useState(0)
  const [tournamentPage, setTournamentPage] = useState(0)
  const characters = stats?.characterUsage ?? []
  const selectedCharacter = characters.find(({ characterId }) => characterId === selectedCharacterId)
    ?? characters[0]
  const paginatedCharacters = paginate(characters, characterPage)
  const paginatedPlayers = paginate(selectedCharacter?.players ?? [], playerPage)
  const paginatedTournaments = paginate(selectedCharacter?.tournaments ?? [], tournamentPage)
  const topPlayers = getTopPlayers(characters)
  const usedCharacterIcons = new Set(characters.map(({ characterName }) => (
    characterIconName(characterName)
  )))
  const unusedCharacterIcons = availableCharacterIcons.filter((iconName) => (
    !usedCharacterIcons.has(iconName)
  ))

  return (
    <section className="character-usage-panel">
      <PanelHeading title="Characters" detail="Match-game character picks, by player and tournament" />
      {loading ? <EmptyState>Loading character data…</EmptyState> : (
        <>
          {characters.length > 0 ? (
            <div className="character-browser">
              <section className="panel character-picker" aria-label="All character totals">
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
                      {paginatedCharacters.items.map((character) => (
                        <tr key={character.characterId}>
                          <td>
                            <button
                              className="character-select"
                              type="button"
                              title={character.characterName}
                              aria-pressed={character.characterId === selectedCharacter?.characterId}
                              onClick={() => {
                                setSelectedCharacterId(character.characterId)
                                setPlayerPage(0)
                                setTournamentPage(0)
                              }}
                            >
                              <img
                                className="character-icon"
                                src={characterIconSrc(character.characterName)}
                                alt=""
                                aria-hidden="true"
                                loading="lazy"
                              />
                              <span className="character-name">{character.characterName}</span>
                            </button>
                          </td>
                          <td className="usage-count">{character.mainSelections}</td>
                          <td className="usage-count">{character.extraSelections}</td>
                          <td className="usage-count">{character.selections}</td>
                        </tr>
                      ))}
                      <TablePlaceholderRows
                        count={pageSize - paginatedCharacters.items.length}
                        columns={4}
                      />
                    </tbody>
                  </table>
                </div>
                <TablePagination
                  label="Character totals"
                  page={paginatedCharacters.page}
                  pageCount={paginatedCharacters.pageCount}
                  onPageChange={setCharacterPage}
                />
              </section>
              {selectedCharacter && (
                <section
                  className="panel character-details"
                  aria-labelledby="selected-character-heading"
                >
                  <h3 id="selected-character-heading" aria-live="polite">
                    <img
                      className="character-icon character-heading-icon"
                      src={characterIconSrc(selectedCharacter.characterName)}
                      alt=""
                      aria-hidden="true"
                    />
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
                      <div className="table-wrap character-breakdown-table-wrap">
                        <table>
                          <thead><tr><th>Player</th><th>Total</th></tr></thead>
                          <tbody>
                            {paginatedPlayers.items.map((player) => (
                              <tr key={player.playerId}>
                                <td>{player.gamerTag}</td>
                                <td className="usage-count">{player.selections}</td>
                              </tr>
                            ))}
                            <TablePlaceholderRows
                              count={pageSize - paginatedPlayers.items.length}
                              columns={2}
                            />
                          </tbody>
                        </table>
                        {selectedCharacter.players.length === 0 && (
                          <div className="character-table-empty">
                            <EmptyState>No player usage recorded for this character.</EmptyState>
                          </div>
                        )}
                      </div>
                      <TablePagination
                        label="Players"
                        page={paginatedPlayers.page}
                        pageCount={paginatedPlayers.pageCount}
                        onPageChange={setPlayerPage}
                      />
                    </section>
                    <section className="character-breakdown">
                      <h4>Tournaments</h4>
                      <div className="table-wrap character-breakdown-table-wrap">
                        <table className="character-tournament-table">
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
                            {paginatedTournaments.items.map((tournament) => (
                              <tr key={tournament.tournamentId}>
                                <td>
                                  <a
                                    href={`https://start.gg/tournament/${tournament.tournamentSlug}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={tournament.tournamentName}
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
                            <TablePlaceholderRows
                              count={pageSize - paginatedTournaments.items.length}
                              columns={5}
                            />
                          </tbody>
                        </table>
                        {selectedCharacter.tournaments.length === 0 && (
                          <div className="character-table-empty">
                            <EmptyState>No tournament usage recorded for this character.</EmptyState>
                          </div>
                        )}
                      </div>
                      <TablePagination
                        label="Tournaments"
                        page={paginatedTournaments.page}
                        pageCount={paginatedTournaments.pageCount}
                        onPageChange={setTournamentPage}
                      />
                    </section>
                  </div>
                </section>
              )}
            </div>
          ) : (
            <EmptyState>No recorded character selections yet.</EmptyState>
          )}
          <section className="panel character-diversity-panel">
            <h3>Top 10 players by distinct characters used</h3>
            {topPlayers.length > 0 ? (
              <div className="table-wrap">
                <table className="character-diversity-table">
                  <thead>
                    <tr><th>Player</th><th className="usage-count">Total</th><th>Characters</th></tr>
                  </thead>
                  <tbody>
                    {topPlayers.map((player) => (
                      <tr key={player.playerId}>
                        <td>{player.gamerTag}</td>
                        <td className="usage-count">{player.total}</td>
                        <td>
                          <div className="player-character-icons">
                            {player.characterIcons.map((iconName) => (
                              <img
                                key={iconName}
                                className="player-character-icon"
                                src={`/icons/ssbu/${iconName}/1.png`}
                                alt={characterIconLabel(iconName)}
                                title={characterIconLabel(iconName)}
                                loading="lazy"
                              />
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState>No character usage recorded for these tournaments.</EmptyState>
            )}
          </section>
          <section className="panel unused-characters-panel">
            <h3>Characters never used in these tournaments</h3>
            {unusedCharacterIcons.length > 0 ? (
              <div className="unused-character-pool" aria-label="Unused characters">
                {unusedCharacterIcons.map((iconName) => (
                  <img
                    key={iconName}
                    className="unused-character-icon"
                    src={`/icons/ssbu/${iconName}/1.png`}
                    alt={characterIconLabel(iconName)}
                    title={characterIconLabel(iconName)}
                    loading="lazy"
                  />
                ))}
              </div>
            ) : (
              <EmptyState>Every available character has been used in these tournaments.</EmptyState>
            )}
          </section>
        </>
      )}
      <p className="footnote">
        Only picks entered for individual games by tournament staff are counted. Team-entrant picks
        are associated with each participant listed for that entrant.
      </p>
    </section>
  )
}
