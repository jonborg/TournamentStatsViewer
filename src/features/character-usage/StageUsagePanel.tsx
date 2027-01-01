import type { DashboardStats } from '../../shared/api'
import { EmptyState } from '../../shared/components/EmptyState'
import { PanelHeading } from '../../shared/components/PanelHeading'
import './character-usage.css'

export function StageUsagePanel({
  loading,
  stats,
}: {
  loading: boolean
  stats: DashboardStats | null
}) {
  return (
    <section className="panel">
      <PanelHeading title="Stage usage" detail="Recorded match games by event category" />
      {loading ? <EmptyState>Loading stage data…</EmptyState> : (
        <>
          <div className="table-wrap">
            <table className="stage-usage-table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th className="usage-count" aria-label="Torneio Principal">TP</th>
                  <th className="usage-count" aria-label="Torneio Extra">TE</th>
                  <th className="usage-count">Total</th>
                </tr>
              </thead>
              <tbody>
                {(stats?.stageUsage ?? []).map((stage) => (
                  <tr key={stage.stageId}>
                    <td className="stage-name">{stage.stageName}</td>
                    <td className="usage-count">{stage.mainGames}</td>
                    <td className="usage-count">{stage.extraGames}</td>
                    <td className="usage-count">{stage.games}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {stats?.stageUsage.length === 0 && (
            <EmptyState>No stage data recorded yet. Re-sync archived tournaments to populate this list.</EmptyState>
          )}
        </>
      )}
    </section>
  )
}
