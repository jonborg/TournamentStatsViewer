const MILLISECONDS_PER_SECOND = 1_000
const MAX_TIMEOUT = 2_147_483_647

export function unixSecondsToDate(timestamp: number): Date {
  return new Date(timestamp * MILLISECONDS_PER_SECOND)
}

export function unixMillisecondsToSeconds(timestamp: number): number {
  return Math.floor(timestamp / MILLISECONDS_PER_SECOND)
}

export function currentTimeMilliseconds(): number {
  return Date.now()
}

export function currentUnixTimestamp(): number {
  return unixMillisecondsToSeconds(currentTimeMilliseconds())
}

export function currentUtcYear(): number {
  return new Date(currentTimeMilliseconds()).getUTCFullYear()
}

export function utcYearStartUnixSeconds(year: number): number {
  return Math.floor(Date.UTC(year, 0, 1) / MILLISECONDS_PER_SECOND)
}

export function utcYearFromUnixSeconds(timestamp: number): number | null {
  const year = unixSecondsToDate(timestamp).getUTCFullYear()
  return Number.isNaN(year) ? null : year
}

export function millisecondsUntilTimestamp(
  timestamp: number,
  now = currentTimeMilliseconds(),
): number {
  return Math.max(0, timestamp - now)
}

export function secondsUntilTimestamp(
  timestamp: number,
  now = currentTimeMilliseconds(),
): number {
  return Math.ceil(millisecondsUntilTimestamp(timestamp, now) / MILLISECONDS_PER_SECOND)
}

export function retryAfterMilliseconds(value: string | null, now: number): number | null {
  if (value === null) return null
  const seconds = Number(value)
  if (value.trim() !== '' && Number.isFinite(seconds)) {
    return Math.max(0, seconds * MILLISECONDS_PER_SECOND)
  }
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, date - now) : null
}

export async function delay(milliseconds: number): Promise<void> {
  let remaining = milliseconds
  while (remaining > 0) {
    const chunk = Math.min(remaining, MAX_TIMEOUT)
    await new Promise<void>((resolve) => setTimeout(resolve, chunk))
    remaining -= chunk
  }
}
