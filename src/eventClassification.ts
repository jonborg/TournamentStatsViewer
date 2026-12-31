import { unixSecondsToDate } from './shared/utils/time.js'

const EVENT_START_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function isMainEvent(event: { name: string; startAt: number | null }): boolean {
  // start.gg can assign the Amateur Bracket the main event's 15:00 phase time.
  if (/amateur bracket/i.test(event.name)) return false

  return event.startAt !== null
    && EVENT_START_TIME_FORMATTER.format(unixSecondsToDate(event.startAt)) === '15:00'
}
