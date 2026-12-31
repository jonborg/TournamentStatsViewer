import { unixSecondsToDate } from './time'

export function formatDate(timestamp: number | null): string {
  if (timestamp === null) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(unixSecondsToDate(timestamp))
}
