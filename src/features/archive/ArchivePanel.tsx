import { useEffect, type FormEvent } from 'react'
import type { ApiStatus } from '../../shared/api'
import './archive.css'
import { useArchiveActions } from './useArchiveActions'

export function ArchivePanel({
  year,
  status,
  onRefresh,
  onBusyChange,
}: {
  year: string
  status: ApiStatus | null
  onRefresh: (year: string) => Promise<void>
  onBusyChange: (busy: boolean) => void
}) {
  const archive = useArchiveActions(year, onRefresh)

  useEffect(() => {
    onBusyChange(archive.syncing || archive.discovering)
  }, [archive.syncing, archive.discovering, onBusyChange])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void archive.importTournament()
  }

  return (
    <>
      <section className="import-panel">
        <div>
          <p className="eyebrow">BUILD YOUR ARCHIVE</p>
          <h2>Add a tournament</h2>
          <p>Import a tournament directly or discover Por Água Abaixo tournaments created by the start.gg account configured with your API token.</p>
        </div>
        <div className="import-actions">
          <form className="import-form" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="tournament-slug">Tournament URL or slug</label>
            <input
              id="tournament-slug"
              value={archive.slug}
              onChange={(event) => archive.setSlug(event.target.value)}
              placeholder="start.gg/tournament/..."
              autoComplete="url"
              required
              disabled={archive.discovering}
            />
            <button type="submit" disabled={archive.syncing || archive.discovering || !status?.startggConfigured}>
              {archive.syncing ? 'Importing…' : 'Import tournament'}
            </button>
          </form>
          <button
            className="discover-button"
            type="button"
            onClick={() => void archive.discoverTournaments()}
            disabled={archive.syncing || archive.discovering || year === 'all' || !status?.startggConfigured}
          >
            {archive.discovering ? 'Discovering…' : year === 'all' ? 'Select a year to discover' : `Discover ${year}`}
          </button>
        </div>
      </section>

      {archive.error && <div className="alert error" role="alert">{archive.error}</div>}
      {archive.notice && <div className="alert success" role="status">{archive.notice}</div>}

      {archive.discoveryJob && (
        <section className="discovery-progress" aria-busy={archive.discovering}>
          <div className="discovery-progress-heading">
            <strong>
              {archive.discoveryJob.status === 'running'
                ? archive.discoveryJob.phase === 'discovering'
                  ? `Finding ${archive.discoveryJob.year} tournaments`
                  : `Importing ${archive.discoveryJob.year} tournaments`
                : archive.discoveryJob.status === 'completed'
                  ? 'Discovery complete'
                  : 'Discovery stopped'}
            </strong>
            <span>
              {archive.discoveryJob.processedTournamentCount} / {archive.discoveryJob.matchedTournamentCount} tournaments processed
            </span>
          </div>
          <progress
            aria-label="Tournament discovery progress"
            max={100}
            value={archive.discoveryJob.phase === 'discovering'
              ? undefined
              : archive.discoveryJob.matchedTournamentCount === 0
                ? 100
                : Math.floor(archive.discoveryJob.processedTournamentCount / archive.discoveryJob.matchedTournamentCount * 100)}
          />
          {archive.discoveryJob.currentSlug && (
            <p>Current tournament: <code>{archive.discoveryJob.currentSlug}</code></p>
          )}
          {archive.discovering && archive.rateLimitWaitSeconds !== null && (
            <p className="rate-limit-notice" role="status">
              Rate limited by start.gg; retrying automatically
              {archive.rateLimitWaitSeconds > 0
                ? ` in ${archive.rateLimitWaitSeconds}s`
                : ' shortly'}
              .
            </p>
          )}
          {archive.discoveryJob.error && <p className="discovery-error">{archive.discoveryJob.error}</p>}
        </section>
      )}
    </>
  )
}
