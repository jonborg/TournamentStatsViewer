import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  retryAfterMilliseconds,
  secondsUntilTimestamp,
  unixSecondsToDate,
  utcYearFromUnixSeconds,
  utcYearStartUnixSeconds,
} from '../src/shared/utils/time.js'

test('converts Unix timestamps and UTC year boundaries consistently', () => {
  const yearStart = utcYearStartUnixSeconds(2024)

  assert.equal(unixSecondsToDate(yearStart).toISOString(), '2024-01-01T00:00:00.000Z')
  assert.equal(utcYearFromUnixSeconds(yearStart - 1), 2023)
  assert.equal(utcYearFromUnixSeconds(yearStart), 2024)
})

test('calculates remaining seconds from millisecond timestamps', () => {
  assert.equal(secondsUntilTimestamp(15_001, 10_000), 6)
  assert.equal(secondsUntilTimestamp(15_000, 10_000), 5)
  assert.equal(secondsUntilTimestamp(9_000, 10_000), 0)
})

test('parses Retry-After values as seconds or HTTP dates', () => {
  assert.equal(retryAfterMilliseconds('3', 10_000), 3_000)
  assert.equal(retryAfterMilliseconds('1970-01-01T00:00:13.000Z', 10_000), 3_000)
  assert.equal(retryAfterMilliseconds('invalid', 10_000), null)
})
