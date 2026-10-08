import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as X from './extraVisuals.js'
import { VISUALS, VISUAL_TYPES, visualDefaults } from './visualRegistry.js'
import { MORE_VISUAL_TYPES } from './moreVisuals.js'
import { WIDGET_TYPES } from './config.js'
import { applyFilters } from './filterEngine.js'
import { makeWidget } from './newWidget.js'

// A Wednesday afternoon.
const NOW = new Date(2026, 9, 7, 15, 0)
const ds = (y, m, d) => `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
const ago = (n) => {
  const d = new Date(2026, 9, 7 - n)
  return ds(d.getFullYear(), d.getMonth() + 1, d.getDate())
}
const w = (extra = {}) => ({ id: 'w', tab: 'T', aggregation: 'count', ...extra })
const opts = { now: NOW, dateOrder: 'DMY' }

test('twenty, none clashing with the first twenty, all in the add bar', () => {
  const types = Object.keys(X.EXTRA_VISUALS)
  assert.equal(types.length, 20)
  for (const t of types) assert.ok(!MORE_VISUAL_TYPES.includes(t), t)
  assert.equal(VISUAL_TYPES.length, 40)
  const listed = new Set(WIDGET_TYPES.map((t) => t.value))
  for (const t of types) {
    assert.ok(listed.has(t), t)
    const s = VISUALS[t]
    assert.ok(s.label && s.icon && s.hint && s.height && Array.isArray(s.fields), t)
  }
})

test('drawn, edited, sketched and sized, every one', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  const panel = read('../pages/admin/WidgetsPanel.jsx')
  const sketch = read('../components/WidgetTypePreview.jsx')
  const typo = read('./typography.js')
  for (const t of Object.keys(X.EXTRA_VISUALS)) {
    assert.ok(dash.includes(`widget.type === '${t}'`), t)
    assert.ok(panel.includes(`{widget.type === '${t}' && <SchemaEditor`), t)
    assert.ok(sketch.includes(`  ${t}: () => (`), t)
    assert.ok(typo.includes(`'${t}',`), t)
  }
})

test('a new one starts from sensible columns', () => {
  const cols = ['Enquiry Date', 'Booking Date', 'Delivery Date', 'Branch', 'Status', 'Mobile No', 'Discount Amount', 'Model', 'Finance']
  const isDate = (c) => /date/i.test(c)
  const st = visualDefaults('stagetime', cols, { isDate, groupColumn: () => 'Branch' })
  assert.equal(st.startColumn, 'Enquiry Date')
  assert.equal(st.endColumn, 'Booking Date')
  assert.equal(visualDefaults('statusage', cols, { isDate }).statusColumn, 'Status')
  assert.equal(visualDefaults('percentiles', cols, { isDate }).column, 'Discount Amount')
  assert.equal(visualDefaults('newcomers', cols, { isDate }).keyColumn, 'Mobile No')
  assert.deepEqual(visualDefaults('journey', cols, { isDate }).steps, ['Enquiry Date', 'Booking Date', 'Delivery Date'])
  const v = visualDefaults('venn', cols, { isDate })
  assert.ok(v.aColumn && v.bColumn && v.aColumn !== v.bColumn, 'two different columns to overlap')
  const mm = visualDefaults('marimekko', cols, { isDate, groupColumn: () => 'Branch' })
  assert.notEqual(mm.splitColumn, mm.groupBy)
  assert.equal(visualDefaults('yoy', cols, { isDate }).financialYear, true)
  assert.equal(visualDefaults('due', cols, { isDate }).closedColumn, '', 'optional columns start empty')
  // The factory hands the same thing to the canvas.
  const made = makeWidget({ type: 'podium', tab: 'T', name: 'T', cols })
  assert.equal(made.type, 'podium')
  assert.ok(made.title.includes('Podium'))
})

test('lead time: median per group, the slow ones first, over target counted', () => {
  const rows = [
    { B: 'N', S: ago(20), E: ago(10) },
    { B: 'N', S: ago(20), E: ago(14) },
    { B: 'S', S: ago(5), E: ago(3) },
    { B: 'S', S: ago(5), E: ago(5) },
    { B: 'S', S: ago(5), E: '' },
    { B: 'S', S: ago(5), E: ago(9) }, // ends before it starts: ignored
  ]
  const d = X.stageTimeData(w({ startColumn: 'S', endColumn: 'E', groupBy: 'B', targetDays: 5 }), rows, opts)
  assert.deepEqual(d.list.map((g) => [g.name, g.median, g.count]), [['N', 8, 2], ['S', 1, 2]])
  assert.equal(d.over, 2)
  assert.equal(d.total, 4)
  assert.equal(X.stageTimeData(w({ startColumn: 'S' }), rows, opts).ready, false)
})

test('status × age: counts land in their band, and a click filters to exactly them', () => {
  const rows = [
    { St: 'Open', D: ago(1) },
    { St: 'Open', D: ago(40) },
    { St: 'Hold', D: ago(10) },
    { St: '', D: ago(3) },
  ]
  const widget = w({ statusColumn: 'St', dateColumn: 'D', bands: '7, 30' })
  const d = X.statusAgeData(widget, rows, opts)
  assert.deepEqual(d.bands.map((b) => b.label), ['0–7 d', '8–30 d', '30+ d'])
  const open = d.matrix.find((m) => m.status === 'Open')
  assert.deepEqual(open.counts, [1, 0, 1])
  assert.ok(d.matrix.find((m) => m.status === '(blank)'))
  const conds = X.statusAgeConditions(widget, 'Open', d.bands[2], NOW)
  const hit = applyFilters(rows, { tab: 'T', crossFilters: [{ id: 'x', kind: 'conditions', tab: 'T', match: 'all', conditions: conds }] })
  assert.deepEqual(hit, [rows[1]])
})

test('forecast: a steady climb is forecast to keep climbing', () => {
  const rows = []
  for (let i = 1; i <= 30; i++) for (let k = 0; k < 31 - i; k++) rows.push({ D: ago(i) }) // more each day
  const d = X.forecastData(w({ dateColumn: 'D', lookback: 30, horizon: 7 }), rows, opts)
  assert.equal(d.direction, 'up')
  assert.ok(d.perWeek > 5)
  assert.equal(d.ahead.length, 7)
  assert.ok(d.ahead[6].value > d.ahead[0].value)
  for (const a of d.ahead) assert.ok(a.low <= a.value && a.value <= a.high)
})

test('seasonal: a month that runs double reads 200-ish, months without data are blank', () => {
  const rows = []
  for (const y of [2024, 2025]) {
    for (let m = 1; m <= 6; m++) for (let k = 0; k < (m === 3 ? 20 : 10); k++) rows.push({ D: ds(y, m, 5) })
  }
  const d = X.seasonalData(w({ dateColumn: 'D' }), rows, opts)
  assert.equal(d.years, 2)
  assert.equal(d.best, 2)
  assert.ok(d.index[2] > 150)
  assert.equal(d.index[8], null)
})

test('this year vs last: financial year, and the same stretch of last year', () => {
  const rows = [
    { D: ds(2026, 4, 10) }, // FY26-27, April
    { D: ds(2026, 10, 1) }, // this month, so far
    { D: ds(2025, 4, 10) }, // last FY, April
    { D: ds(2025, 10, 6) }, // last year, before today's date
    { D: ds(2025, 10, 20) }, // last year, after today's date: not in "so far"
    { D: ds(2026, 2, 1) }, // last FY, February
  ]
  const d = X.yoyData(w({ dateColumn: 'D', financialYear: true }), rows, opts)
  assert.equal(d.label, 'FY 2026-27')
  assert.equal(d.months[0].label, 'Apr')
  assert.equal(d.ytd, 2)
  assert.equal(d.lytd, 2)
  assert.equal(d.months[6].before, 2, 'all of last October')
  assert.equal(d.months[7].now, null, 'November is ahead')
  const cal = X.yoyData(w({ dateColumn: 'D', financialYear: false }), rows, opts)
  assert.equal(cal.label, '2026')
  assert.equal(cal.ytd, 3)
})

test('bridge: the steps add up from the old total to the new one', () => {
  const rows = [
    ...Array.from({ length: 5 }, () => ({ D: ago(40), B: 'N' })),
    ...Array.from({ length: 3 }, () => ({ D: ago(40), B: 'S' })),
    ...Array.from({ length: 9 }, () => ({ D: ago(5), B: 'N' })),
    ...Array.from({ length: 1 }, () => ({ D: ago(5), B: 'S' })),
    { D: ago(5), B: 'E' },
  ]
  const d = X.bridgeData(w({ dateColumn: 'D', groupBy: 'B', days: 30 }), rows, opts)
  assert.equal(d.start, 8)
  assert.equal(d.end, 11)
  assert.equal(d.bars[d.bars.length - 1].to, 11)
  assert.deepEqual(d.bars.map((b) => [b.name, b.delta]), [['N', 4], ['E', 1], ['S', -2]])
})

test('overlap: each row in exactly one part, and a click filters to that part', () => {
  const rows = [
    { F: 'Yes', X: 'Old bike' },
    { F: 'yes', X: '' },
    { F: 'No', X: 'Car' },
    { F: '', X: '' },
  ]
  const widget = w({ aColumn: 'F', aValue: 'Yes', bColumn: 'X', bValue: '', aLabel: 'Finance' })
  const d = X.vennData(widget, rows)
  assert.deepEqual([d.both, d.onlyA, d.onlyB, d.neither], [1, 1, 1, 1])
  assert.equal(d.aName, 'Finance')
  assert.equal(d.bName, 'X')
  assert.equal(d.ofA, 50)
  for (const [part, row] of [['both', 0], ['onlyA', 1], ['onlyB', 2], ['neither', 3]]) {
    const hit = applyFilters(rows, { tab: 'T', crossFilters: [{ id: 'x', kind: 'conditions', tab: 'T', match: 'all', conditions: X.vennConditions(widget, part) }] })
    assert.deepEqual(hit, [rows[row]], part)
  }
})

test('control chart: one wild day is flagged, an ordinary month is not', () => {
  const rows = []
  for (let i = 0; i < 30; i++) for (let k = 0; k < 5 + (i % 2); k++) rows.push({ D: ago(i) })
  const calm = X.controlData(w({ dateColumn: 'D', days: 30 }), rows, opts)
  assert.equal(calm.outs.length, 0)
  for (let k = 0; k < 40; k++) rows.push({ D: ago(3) })
  const d = X.controlData(w({ dateColumn: 'D', days: 30 }), rows, opts)
  assert.equal(d.outs.length, 1)
  assert.equal(d.outs[0].out, 'high')
  assert.equal(d.outs[0].day.getDate(), 4)
})

test('unusual today: flags the one far from its own usual, not the big one', () => {
  const rows = []
  for (let i = 0; i < 63; i++) {
    for (let k = 0; k < 10; k++) rows.push({ B: 'Big', D: ago(i) }) // always 10 a day
    rows.push({ B: 'Small', D: ago(i) }) // always 1 a day...
  }
  for (let k = 0; k < 14; k++) rows.push({ B: 'Small', D: ago(1) }) // ...but not last week
  const d = X.anomaliesData(w({ groupBy: 'B', dateColumn: 'D', window: 'week', baselineDays: 56, threshold: 30 }), rows, opts)
  assert.equal(d.flagged, 1)
  assert.equal(d.list[0].name, 'Small')
  assert.equal(d.list[0].recent, 21)
  assert.equal(d.list[0].usual, 7)
  assert.equal(d.list.find((x) => x.name === 'Big').flagged, false)
})

test('number spread: quartiles of the numbers, blanks and words ignored', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, '', 'n/a', '₹ 1,000'].map((v) => ({ A: v }))
  const d = X.percentilesData(w({ column: 'A' }), rows)
  assert.equal(d.count, 11)
  assert.equal(d.min, 1)
  assert.equal(d.max, 1000)
  assert.equal(d.p50, 6)
  assert.equal(X.percentilesData(w({ column: 'A' }), [{ A: 'x' }]).count, 0)
})

test('due: buckets by the day, done ones left out, a bucket click finds them', () => {
  const ahead = (n) => ago(-n)
  const rows = [
    { D: ago(3), Done: '', N: 'Late' },
    { D: ago(0), Done: '', N: 'Now' },
    { D: ahead(1), Done: '', N: 'Next' },
    { D: ahead(5), Done: '', N: 'Soon' },
    { D: ahead(30), Done: '', N: 'Far' },
    { D: ago(2), Done: 'yes', N: 'Closed' },
  ]
  const widget = w({ dateColumn: 'D', closedColumn: 'Done', labelColumn: 'N', days: 7 })
  const d = X.dueData(widget, rows, opts)
  assert.deepEqual(d.counts, { overdue: 1, today: 1, tomorrow: 1, soon: 1 })
  assert.equal(d.items[0].label, 'Late')
  assert.equal(d.oldestOverdue, 3)
  for (const [b, name] of [['overdue', 'Late'], ['today', 'Now'], ['tomorrow', 'Next'], ['soon', 'Soon']]) {
    const hit = applyFilters(rows, { tab: 'T', crossFilters: [{ id: 'x', kind: 'conditions', tab: 'T', match: 'all', conditions: X.dueConditions(widget, b, NOW) }] })
    assert.deepEqual(hit.map((r) => r.N), [name], b)
  }
})

test('anniversaries: next ones in date order, years counted, this year’s new ones skipped', () => {
  const rows = [
    { D: ds(2020, 10, 7), N: 'Today' },
    { D: ds(2023, 10, 20), N: 'Soon' },
    { D: ds(2024, 2, 29), N: 'Leap' }, // not within 30 days
    { D: ds(2026, 10, 8), N: 'Future' }, // not happened yet
    { D: ds(2026, 3, 1), N: 'This year' }, // a 0th anniversary is not one
    { D: ds(2019, 9, 1), N: 'Gone' }, // next one is eleven months away
  ]
  const d = X.anniversaryData(w({ dateColumn: 'D', labelColumn: 'N', days: 30 }), rows, opts)
  assert.deepEqual(d.items.map((x) => [x.label, x.away, x.years]), [['Today', 0, 6], ['Soon', 13, 3]])
  assert.equal(d.today, 1)
  // 29 February on a year with none falls on the 28th.
  const leap = X.anniversaryData(w({ dateColumn: 'D', days: 365 }), [{ D: ds(2024, 2, 29) }], opts)
  assert.equal(leap.items[0].next.getDate(), 28)
  assert.equal(leap.items[0].next.getMonth(), 1)
})

test('journey: who reaches each step, the drop from the one before, and how long it takes', () => {
  const rows = [
    { E: ago(20), B: ago(10), D: ago(2) },
    { E: ago(20), B: ago(16), D: '' },
    { E: ago(20), B: '', D: '' },
    { E: ago(20), B: '', D: '' },
  ]
  const d = X.journeyData(w({ steps: ['E', 'B', 'D'] }), rows, opts)
  assert.deepEqual(d.steps.map((s) => s.reached), [4, 2, 1])
  assert.equal(d.steps[1].fromPrev, 50)
  assert.equal(d.steps[2].ofFirst, 25)
  assert.equal(d.steps[1].days, 7)
  assert.equal(d.steps[2].days, 8)
  assert.equal(X.journeyData(w({ steps: ['E'] }), rows).ready, false)
})

test('podium and chase: ranked, ties share a rank, gaps are to the one strictly above', () => {
  const rows = [...'AAAABBBCCCD'].map((B) => ({ B }))
  const p = X.podiumData(w({ groupBy: 'B', more: 1 }), rows)
  assert.deepEqual(p.top.map((x) => x.name), ['A', 'B', 'C'])
  assert.deepEqual(p.rest.map((x) => x.name), ['D'])
  const c = X.chaseData(w({ groupBy: 'B' }), rows)
  assert.deepEqual(c.list.map((x) => [x.name, x.rank, x.gap, x.above]), [['A', 1, null, null], ['B', 2, 1, 'A'], ['C', 2, 1, 'A'], ['D', 4, 2, 'C']])
  assert.equal(c.lead, 1)
  assert.equal(X.chaseData(w({ groupBy: 'B' }), [{ B: 'x' }, { B: 'y' }]).lead, null, 'a tie for first leads by nothing')
})

test('punchcard: only rows with a time, placed by weekday and hour', () => {
  const rows = [
    { D: '05/10/2026 10:30 AM' }, // Monday
    { D: '05/10/2026 10:45' },
    { D: '10/10/2026 4:15 PM' }, // Saturday
    { D: '10/10/2026' }, // no time
  ]
  const d = X.punchcardData(w({ dateColumn: 'D' }), rows, opts)
  assert.equal(d.timed, 3)
  assert.equal(d.values[0][10], 2)
  assert.equal(d.values[5][16], 1)
  assert.deepEqual(d.peak, { day: 'Mon', hour: 10, value: 2 })
})

test('momentum: a busier last week reads as speeding up', () => {
  const rows = []
  for (let i = 1; i <= 35; i++) for (let k = 0; k < (i <= 7 ? 10 : 4); k++) rows.push({ D: ago(i) })
  for (let k = 0; k < 50; k++) rows.push({ D: ago(0) }) // today is not counted
  const d = X.momentumData(w({ dateColumn: 'D' }), rows, opts)
  assert.equal(d.a7, 10)
  assert.equal(d.a28, (7 * 10 + 21 * 4) / 28)
  assert.equal(d.state, 'up')
  assert.equal(d.series.length, 28)
})

test('mosaic: widths share the whole, each column’s parts share the column', () => {
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => ({ B: 'N', M: i < 4 ? 'X' : 'Y' })),
    ...Array.from({ length: 2 }, () => ({ B: 'S', M: 'Y' })),
  ]
  const d = X.marimekkoData(w({ groupBy: 'B', splitColumn: 'M' }), rows)
  assert.deepEqual(d.cols.map((c) => c.width), [75, 25])
  const n = d.cols[0].parts
  assert.equal(Math.round(n.find((p) => p.name === 'X').share), 67)
  assert.equal(d.cols[1].parts.find((p) => p.name === 'X').share, 0)
  assert.deepEqual(d.segments, ['X', 'Y'])
})

test('month calendar: starts on its weekday, future days blank, goals ticked', () => {
  const rows = [{ D: ds(2026, 10, 1) }, { D: ds(2026, 10, 1) }, { D: ds(2026, 10, 2) }, { D: ds(2026, 9, 30) }]
  const d = X.monthCalData(w({ dateColumn: 'D', goal: 2 }), rows, opts)
  // 1 October 2026 is a Thursday: three blanks before it, Monday first.
  assert.equal(d.cells.slice(0, 3).every((c) => c === null), true)
  assert.equal(d.cells[3].day.getDate(), 1)
  assert.equal(d.cells[3].value, 2)
  assert.equal(d.cells[3].hit, true)
  assert.equal(d.cells[4].hit, false)
  assert.equal(d.cells.find((c) => c?.day.getDate() === 20).value, null)
  assert.equal(d.total, 3)
  assert.equal(d.hits, 1)
  const sept = X.monthCalData(w({ dateColumn: 'D' }), rows, { ...opts, month: new Date(2026, 8, 1) })
  assert.equal(sept.total, 1)
})

test('newcomers: first-time keys are new once, after that they return', () => {
  const rows = [
    { K: '+91 98765 43210', D: ago(15) },
    { K: '9876543210', D: ago(1) }, // the same person, written differently
    { K: 'A2', D: ago(1) },
    { K: 'A2', D: ago(2) },
  ]
  const d = X.newcomersData(w({ keyColumn: 'K', dateColumn: 'D', grain: 'week', periods: 4 }), rows, opts)
  const last = d.periods[d.periods.length - 1]
  // This week began Monday the 5th: ago(1) and ago(2) are in it.
  assert.equal(last.fresh, 1)
  assert.equal(last.back, 1)
  assert.equal(d.periods.reduce((s, p) => s + p.fresh, 0), 2)
})
