import test from 'node:test'
import assert from 'node:assert/strict'

import { MIN_H, PHONE_MAX_H, phoneLayout, phoneOptionsOf, readingRows } from './freeLayout.js'

// A typical page: four KPI cards across the top (tops a few px apart), a
// wide chart, then a big table.
const page = [
  { id: 'k3', x: 640, y: 2, w: 300, h: 120 },
  { id: 'k1', x: 0, y: 0, w: 300, h: 120 },
  { id: 'k2', x: 320, y: 4, w: 300, h: 120 },
  { id: 'k4', x: 960, y: 0, w: 300, h: 120 },
  { id: 'chart', x: 0, y: 140, w: 1280, h: 360 },
  { id: 'table', x: 0, y: 520, w: 1280, h: 900 },
]

test('reads the arrangement in rows, left to right', () => {
  assert.deepEqual(readingRows(page).map((r) => r.map((x) => x.id)), [['k1', 'k2', 'k3', 'k4'], ['chart'], ['table']])
})

test('small cards go two to a line; big ones keep the height they were designed at', () => {
  const out = phoneLayout(page, 380, { gap: 10 })
  const by = Object.fromEntries(out.map((r) => [r.id, r]))
  assert.deepEqual([by.k1.x, by.k1.w, by.k2.x, by.k2.w], [0, 185, 195, 185])
  assert.equal(by.k1.y, by.k2.y)
  assert.equal(by.k3.y, by.k1.y + 120 + 10)
  assert.equal(by.chart.w, 380)
  assert.equal(by.chart.h, 360, 'not squashed to its proportions')
  assert.equal(by.table.h, PHONE_MAX_H, 'capped so one table is not the whole scroll')
  // Nothing overlaps.
  const sorted = [...out].sort((a, b) => a.y - b.y || a.x - b.x)
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]
    const b = sorted[i]
    assert.ok(b.y >= a.y + a.h || b.x >= a.x + a.w, `${a.id} overlaps ${b.id}`)
  }
})

test('too narrow to pair: one to a line', () => {
  const out = phoneLayout(page, 300)
  assert.ok(out.every((r) => r.w === 300))
})

test('an admin can leave a widget off, move it, or size it', () => {
  const options = {
    k4: { hide: true },
    table: { order: 1 },
    chart: { height: 'short' },
  }
  const out = phoneLayout(page, 380, { options })
  assert.deepEqual(out.map((r) => r.id), ['table', 'k1', 'k2', 'k3', 'chart'])
  assert.equal(out.find((r) => r.id === 'chart').h, 180)
  assert.equal(out.find((r) => r.id === 'k3').w, 380, 'left without a partner, it takes the line')
})

test('a tiny card still gets a usable height', () => {
  const out = phoneLayout([{ id: 'a', x: 0, y: 0, w: 1280, h: 20 }], 380)
  assert.equal(out[0].h, MIN_H)
})

test('phone settings read cleanly off a widget', () => {
  assert.deepEqual(phoneOptionsOf({}), { hide: false, order: undefined, height: '', full: false })
  assert.deepEqual(phoneOptionsOf({ phoneHide: true, phoneOrder: '2', phoneHeight: 'tall', phoneFull: true }), {
    hide: true,
    order: 2,
    height: 'tall',
    full: true,
  })
})
