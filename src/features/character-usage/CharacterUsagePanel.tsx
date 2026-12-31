import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import './character-usage.css'

export function CharacterUsagePanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  return (
    <section className="panel">
      <PanelHeading title="Character usage" detail="Selections recorded in match games" />
      {loading ? <EmptyState>Loading character data…</EmptyState> : (
        <>
          <div className="character-list">
            {(stats?.characterUsage ?? []).slice(0, 8).map((character, index) => (
              <div className="character-row" key={character.characterId}>
                <span className="character-rank">{String(index + 1).padStart(2, '0')}</span>
                <span className="character-name">{character.characterName}</span>
                <span className="character-count">{character.selections}</span>
              </div>
            ))}
          </div>
          {stats?.characterUsage.length === 0 && <EmptyState>No recorded character selections yet.</EmptyState>}
        </>
      )}
      <p className="footnote">Only character selections entered for individual games by tournament staff are counted.</p>
    </section>
  )
}
