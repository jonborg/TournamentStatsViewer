import { useState, type KeyboardEvent } from 'react'
import type { DashboardStats, EventStats } from '../../shared/api'
import { isMainEvent } from '../../eventClassification'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import './podiums.css'

function placementNames(event: EventStats, placement: number): string {
  return event.podiums
    .filter((podium) => podium.placement === placement)
    .map((podium) => podium.players.join(', ') || podium.entrantName)
    .join(', ') || '—'
}

export function PodiumPanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  const [podiumTab, setPodiumTab] = useState<'main' | 'extra'>('main')
  const podiumEvents = (stats?.tournaments ?? []).flatMap((tournament) =>
    tournament.events
      .filter((event) => event.bracketStarted && isMainEvent(event) === (podiumTab === 'main'))
      .map((event) => ({ tournament, event })),
  )

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return

    event.preventDefault()
    const nextTab = podiumTab === 'main' ? 'extra' : 'main'
    setPodiumTab(nextTab)
    document.getElementById(`${nextTab}-events-tab`)?.focus()
  }

  return (
    <section className="panel">
      <PanelHeading title="Podiums" detail="Tournament event placements" />
      <div className="podium-tabs" role="tablist" aria-label="Event category">
        <button
          id="main-events-tab"
          className="podium-tab"
          type="button"
          role="tab"
          aria-selected={podiumTab === 'main'}
          aria-controls="podium-events-panel"
          tabIndex={podiumTab === 'main' ? 0 : -1}
          onClick={() => setPodiumTab('main')}
          onKeyDown={handleTabKeyDown}
        >
          Torneio Principal
        </button>
        <button
          id="extra-events-tab"
          className="podium-tab"
          type="button"
          role="tab"
          aria-selected={podiumTab === 'extra'}
          aria-controls="podium-events-panel"
          tabIndex={podiumTab === 'extra' ? 0 : -1}
          onClick={() => setPodiumTab('extra')}
          onKeyDown={handleTabKeyDown}
        >
          Torneio Extra
        </button>
      </div>
      {loading ? <EmptyState>Loading results…</EmptyState> : (
        <div
          id="podium-events-panel"
          className="table-wrap"
          role="tabpanel"
          aria-labelledby={podiumTab === 'main' ? 'main-events-tab' : 'extra-events-tab'}
          tabIndex={0}
        >
          {podiumEvents.length > 0 ? (
            <table>
              <thead><tr><th>Tournament</th><th>1st place</th><th>2nd place</th><th>3rd place</th></tr></thead>
              <tbody>
                {podiumEvents.map(({ tournament, event }) => (
                  <tr key={event.id}>
                    <td><a href={`https://start.gg/tournament/${tournament.slug}`} target="_blank" rel="noreferrer">{tournament.name}</a></td>
                    <td>{placementNames(event, 1)}</td>
                    <td>{placementNames(event, 2)}</td>
                    <td>{placementNames(event, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState>No events in this category for this year yet.</EmptyState>
          )}
        </div>
      )}
    </section>
  )
}
