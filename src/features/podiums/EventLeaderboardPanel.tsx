import { useState, type KeyboardEvent } from 'react'
import type { DashboardStats } from '../../shared/api'
import { isMainEvent } from '../../eventClassification'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import './podiums.css'

interface PlayerPodiumCounts {
  gamerTag: string
  firstPlaces: number
  secondPlaces: number
  thirdPlaces: number
}

function eventPlayerPodiums(stats: DashboardStats | null, isMainCategory: boolean): PlayerPodiumCounts[] {
  const players = new Map<string, PlayerPodiumCounts>()

  for (const tournament of stats?.tournaments ?? []) {
    for (const event of tournament.events) {
      if (!event.bracketStarted || isMainEvent(event) !== isMainCategory) continue

      for (const podium of event.podiums) {
        if (podium.placement < 1 || podium.placement > 3) continue
        for (const gamerTag of podium.players) {
          let player = players.get(gamerTag)
          if (!player) {
            player = { gamerTag, firstPlaces: 0, secondPlaces: 0, thirdPlaces: 0 }
            players.set(gamerTag, player)
          }

          if (podium.placement === 1) player.firstPlaces += 1
          else if (podium.placement === 2) player.secondPlaces += 1
          else player.thirdPlaces += 1
        }
      }
    }
  }

  return [...players.values()]
    .filter((player) => player.firstPlaces > 0)
    .sort((left, right) =>
      right.firstPlaces - left.firstPlaces
      || right.secondPlaces - left.secondPlaces
      || right.thirdPlaces - left.thirdPlaces
      || left.gamerTag.localeCompare(right.gamerTag),
    )
}

export function EventLeaderboardPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const [eventCategory, setEventCategory] = useState<'main' | 'extra'>('main')
  const players = eventPlayerPodiums(stats, eventCategory === 'main')

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return

    event.preventDefault()
    const nextTab = eventCategory === 'main' ? 'extra' : 'main'
    setEventCategory(nextTab)
    document.getElementById(`${nextTab}-leaderboard-tab`)?.focus()
  }

  const currentTabId = `${eventCategory}-leaderboard-tab`
  const eventCategoryName = eventCategory === 'main' ? 'Torneio Principal' : 'Torneio Extra'

  return (
    <section className="panel">
      <PanelHeading title="Player podiums" detail="Winners in each event category" />
      <div className="podium-tabs" role="tablist" aria-label="Leaderboard event category">
        <button
          id="main-leaderboard-tab"
          className="podium-tab"
          type="button"
          role="tab"
          aria-selected={eventCategory === 'main'}
          aria-controls="leaderboard-panel"
          tabIndex={eventCategory === 'main' ? 0 : -1}
          onClick={() => setEventCategory('main')}
          onKeyDown={handleTabKeyDown}
        >
          Torneio Principal
        </button>
        <button
          id="extra-leaderboard-tab"
          className="podium-tab"
          type="button"
          role="tab"
          aria-selected={eventCategory === 'extra'}
          aria-controls="leaderboard-panel"
          tabIndex={eventCategory === 'extra' ? 0 : -1}
          onClick={() => setEventCategory('extra')}
          onKeyDown={handleTabKeyDown}
        >
          Torneio Extra
        </button>
      </div>
      {loading ? <EmptyState>Loading results…</EmptyState> : (
        <div
          id="leaderboard-panel"
          className="table-wrap"
          role="tabpanel"
          aria-labelledby={currentTabId}
          tabIndex={0}
        >
          {players.length > 0 ? (
            <table className="event-player-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>1st</th>
                  <th>2nd</th>
                  <th>3rd</th>
                </tr>
              </thead>
              <tbody>
                {players.map((player) => (
                  <tr key={player.gamerTag}>
                    <td>{player.gamerTag}</td>
                    <td>{player.firstPlaces}</td>
                    <td>{player.secondPlaces}</td>
                    <td>{player.thirdPlaces}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState>{`No ${eventCategoryName} winners for this year yet.`}</EmptyState>
          )}
        </div>
      )}
    </section>
  )
}
