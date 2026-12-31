import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isMainEvent } from '../src/eventClassification.js'

const lisbon15h = Math.floor(Date.UTC(2026, 0, 1, 15) / 1000)

test('classifies 15:00 events as main except Amateur Bracket', () => {
  assert.equal(isMainEvent({ name: 'Ultimate Singles (15h00)', startAt: lisbon15h }), true)
  assert.equal(isMainEvent({ name: 'Amateur Bracket', startAt: lisbon15h }), false)
})

test('does not classify other event start times as main', () => {
  const lisbon1615 = Math.floor(Date.UTC(2026, 0, 1, 16, 15) / 1000)
  assert.equal(isMainEvent({ name: 'Torneio Extra (16h15)', startAt: lisbon1615 }), false)
  assert.equal(isMainEvent({ name: 'Unknown schedule', startAt: null }), false)
})
