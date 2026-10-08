// Ageing ladder, target pace, tile board -- see lib/visualWidgets.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ageingBands, ageingConditions, ageingData, paceData, pacePeriod, tilesData } from './visualWidgets.js'
import { applyFilters } from './filterEngine.js'
import { makeWidget } from './newWidget.js'

const NOW = new Date(2026, 9, 15) // Thu 15 Oct 2026
const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
const ago = (n) => fmt(new Date(2026, 9, 15 - n))

// --- ageing --------------------------------------------------------------------------

test('bands from a list of days, youngest green to oldest red', () => {
  const b = ageingBands('15, 7, 30, x, 7')
  assert.deepEqual(b.map((x) => x.label), ['0–7 d', '8–15 d', '16–30 d', '30+ d'])
  assert.equal(b[0].color, '#16a34a')
  assert.equal(b[b.length - 1].hi, null)
})

const stock = [
  { In: ago(2), VIN: 'A' },
  { In: ago(10), VIN: 'B' },
  { In: ago(40), VIN: 'C' },
  { In: ago(120), VIN: 'D' },
  { In: ago(5), VIN: 'E', Out: 'delivered' },
  { In: '', VIN: 'F' },
]
const ageing = { tab: 'T', dateColumn: 'In', closedColumn: 'Out', labelColumn: 'VIN', stuckDays: 60 }

test('only what is still waiting, by age, with the oldest named and the alarm counted', () => {
  const a = ageingData(ageing, stock, { now: NOW })
  assert.deepEqual(a.bands.map((b) => b.count), [1, 1, 0, 1, 0, 1], 'E is delivered and not waiting')
  assert.deepEqual(a.oldest, { days: 120, label: 'D' })
  assert.equal(a.stuck, 1)
  assert.equal(a.undated, 1)
  assert.equal(Math.round(a.avgAge), 43)
  assert.equal(ageingData({}, stock).ready, false)
})

test('clicking a band filters the page to exactly that band', () => {
  const a = ageingData(ageing, stock, { now: NOW })
  const band = a.bands[3] // 31–60 d
  const conds = ageingConditions(ageing, band, NOW)
  const hit = applyFilters(stock, { tab: 'T', crossFilters: [{ id: 'x', kind: 'conditions', tab: 'T', match: 'all', conditions: conds }] })
  assert.deepEqual(hit.map((r) => r.VIN), ['C'])
  const oldest = ageingConditions(ageing, a.bands[a.bands.length - 1], NOW)
  const tail = applyFilters(stock, { tab: 'T', crossFilters: [{ id: 'x', kind: 'conditions', tab: 'T', match: 'all', conditions: oldest }] })
  assert.deepEqual(tail.map((r) => r.VIN), ['D'])
})

// --- pace -------------------------------------------------------------------------------

test('periods: month, week (Mon–Sun), quarter, financial year from April', () => {
  const span = (p) => {
    const { start, end } = pacePeriod(p, NOW)
    return [fmt(start), fmt(end)]
  }
  assert.deepEqual(span('month'), ['01/10/2026', '31/10/2026'])
  assert.deepEqual(span('week'), ['12/10/2026', '18/10/2026'])
  assert.deepEqual(span('quarter'), ['01/10/2026', '31/12/2026'])
  assert.deepEqual(span('fy'), ['01/04/2026', '31/03/2027'])
})

test('where it is, where it should be by today, where it ends, what it needs', () => {
  const rows = []
  for (let d = 1; d <= 15; d++) rows.push({ D: fmt(new Date(2026, 9, d)) })
  rows.push({ D: fmt(new Date(2026, 9, 20)) }, { D: fmt(new Date(2026, 8, 30)) }) // future, last month: not counted
  const p = paceData({ dateColumn: 'D', target: 54, period: 'month', skipSundays: true }, rows, { now: NOW })
  assert.equal(p.actual, 15)
  assert.equal(p.totalWork, 27, 'October 2026 has 4 Sundays')
  assert.equal(p.elapsedWork, 13)
  assert.equal(Math.round(p.expected), 26)
  assert.equal(p.status, 'behind')
  assert.equal(Math.round(p.projected), 31)
  assert.equal(Math.round(p.needPerDay * 100) / 100, 2.79, '39 to go over 14 working days')
  assert.equal(p.cumulative.length, 15)
  assert.equal(p.cumulative.at(-1).value, 15)
  // Without a target: the pace, no verdict.
  assert.equal(paceData({ dateColumn: 'D' }, rows, { now: NOW }).status, 'none')
  assert.equal(paceData({ dateColumn: 'D', target: 10 }, rows, { now: NOW }).status, 'done')
})

// --- tiles --------------------------------------------------------------------------------

test('a tile per group: ranked and toned by value, equals sharing both', () => {
  const rows = [...'PPPPPP', ...'NNN', ...'SS', 'W', 'K', 'K'].map((b) => ({ B: b }))
  const t = tilesData({ groupBy: 'B', maxTiles: 4 }, rows)
  assert.deepEqual(t.tiles.map((x) => [x.name, x.value, x.rank, x.tone]), [
    ['P', 6, 1, 'top'],
    ['N', 3, 2, 'mid'],
    ['K', 2, 3, 'mid'],
    ['S', 2, 3, 'mid'],
  ])
  assert.equal(t.hidden, 1)
  assert.equal(Math.round(t.tiles[0].share), 43)
  const even = tilesData({ groupBy: 'B' }, [...'ABC'].map((b) => ({ B: b })))
  assert.ok(even.tiles.every((x) => x.tone === 'flat' && x.rank === 1), 'all equal: no winner, no loser')
})

test('a new tile board groups by a natural group, never an identifier', () => {
  const w = makeWidget({ type: 'tiles', tab: 'S::Stock', name: 'Stock', cols: ['VIN', 'Chassis No', 'Branch', 'Date'] })
  assert.equal(w.groupBy, 'Branch')
  assert.equal(w.title, 'Stock by Branch')
  assert.equal(w.sparkColumn, 'Date')
  assert.equal(makeWidget({ type: 'ageing', tab: 'S::Stock', name: 'Stock', cols: ['VIN', 'Stock In Date'] }).dateColumn, 'Stock In Date')
})

test('registered everywhere a widget type has to be', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  for (const t of ['ageing', 'pace', 'tiles']) {
    assert.ok(dash.includes(`widget.type === '${t}'`), t)
    assert.ok(dash.includes(`if (type === '${t}') return`), `${t} height`)
    assert.ok(read('../pages/admin/WidgetsPanel.jsx').includes(`widget.type === '${t}'`), `${t} form`)
    assert.ok(read('../components/WidgetTypePreview.jsx').includes(`${t}: () => (`), `${t} sketch`)
  }
})
