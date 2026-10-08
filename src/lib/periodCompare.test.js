// This period against the one before -- see lib/periodCompare.js and lib/kpiValue.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { changeOf, changeText, changeTone, compareLabel, comparisonValues, shiftRange } from './periodCompare.js'
import { kpiSeries, kpiValue } from './kpiValue.js'
import { applyFilters } from './filterEngine.js'
import { toDateInput } from './datePresets.js'

const d = (y, m, day) => new Date(y, m - 1, day)
const ymd = (r) => r && [toDateInput(r.from), toDateInput(r.to)]

test('the earlier period, three ways', () => {
  const week = { from: d(2026, 10, 1), to: d(2026, 10, 7) }
  assert.deepEqual(ymd(shiftRange(week, 'previous')), ['2026-09-24', '2026-09-30'])
  assert.deepEqual(ymd(shiftRange(week, 'lastMonth')), ['2026-09-01', '2026-09-07'])
  assert.deepEqual(ymd(shiftRange(week, 'lastYear')), ['2025-10-01', '2025-10-07'])
  // The 31st a month back is the last day of that month.
  assert.deepEqual(ymd(shiftRange({ from: d(2026, 3, 1), to: d(2026, 3, 31) }, 'lastMonth')), ['2026-02-01', '2026-02-28'])
  // An open range has no length to move back by.
  assert.equal(shiftRange({ from: d(2026, 10, 1), to: null }, 'previous'), null)
})

const controls = [
  { id: 'dt', kind: 'date', tab: 'T', column: 'Date' },
  { id: 'br', kind: 'select', tab: 'T', column: 'Branch' },
]

test('the page values with every set date range moved back, and nothing else', () => {
  const values = { dt: { preset: '', from: '2026-10-01', to: '2026-10-07' }, br: 'Pune' }
  const spec = comparisonValues(controls, values, 'previous')
  assert.deepEqual(spec.values.dt, { preset: '', from: '2026-09-24', to: '2026-09-30' })
  assert.equal(spec.values.br, 'Pune', 'every other filter is the same in both periods')
  assert.match(compareLabel(spec, 'previous'), /^vs 24 Sep/)
  // No date set: nothing to compare with -- nothing invented.
  assert.equal(comparisonValues(controls, { br: 'Pune' }, 'previous'), null)
  // A widget not narrowed by the date filter has no period to compare.
  assert.equal(comparisonValues(controls, values, 'previous', { skip: ['dt'] }), null)
  assert.equal(comparisonValues(controls, values, ''), null)
})

test('run through the real filter engine, the earlier rows are the earlier rows', () => {
  const rows = [
    { Date: '02/10/2026', Branch: 'Pune' },
    { Date: '05/10/2026', Branch: 'Pune' },
    { Date: '05/10/2026', Branch: 'Nashik' },
    { Date: '25/09/2026', Branch: 'Pune' },
    { Date: '15/09/2026', Branch: 'Pune' },
  ]
  const values = { dt: { preset: '', from: '2026-10-01', to: '2026-10-07' }, br: 'Pune' }
  const now = applyFilters(rows, { tab: 'T', filters: controls, values })
  const spec = comparisonValues(controls, values, 'previous')
  const before = applyFilters(rows, { tab: 'T', filters: controls, values: spec.values })
  assert.equal(now.length, 2)
  assert.deepEqual(before.map((r) => r.Date), ['25/09/2026'])
  const change = changeOf(kpiValue({ aggregation: 'count' }, now), kpiValue({ aggregation: 'count' }, before))
  assert.equal(changeText(change), '▲ 100%')
  assert.equal(changeTone(change, 'up'), 'good')
  assert.equal(changeTone(change, 'down'), 'bad', 'pending going up is bad news')
})

test('the change, said', () => {
  assert.equal(changeText(changeOf(112, 100)), '▲ 12%')
  assert.equal(changeText(changeOf(97, 100)), '▼ 3.0%')
  assert.equal(changeText(changeOf(5, 0), (n) => String(n)), '▲ 5', 'from nothing: the amount, never a percent')
  assert.equal(changeText(changeOf(4, 4)), 'no change')
  assert.equal(changeTone(changeOf(4, 4)), 'flat')
  assert.equal(changeOf('x', 1), null)
})

test('a KPI’s figure from any rows: plain, conditioned, a conversion', () => {
  const rows = [{ S: 'Done', A: '10' }, { S: 'Done', A: '30' }, { S: 'Open', A: '5' }]
  assert.equal(kpiValue({ aggregation: 'sum', column: 'A' }, rows), 45)
  assert.equal(
    kpiValue({ aggregation: 'count', conditions: [{ column: 'S', operator: 'equals', value: 'Done' }] }, rows),
    2
  )
  assert.equal(kpiValue({ aggregation: 'count', secondaryTab: 'X', secondaryAggregation: 'count' }, rows, [{}, {}, {}, {}]), (4 / 3) * 100)
})

test('the trend line: every bucket present, quiet ones included, newest last', () => {
  const rows = [{ D: '01/10/2026' }, { D: '01/10/2026' }, { D: '03/10/2026' }, { D: 'not a date' }]
  assert.deepEqual(kpiSeries({ aggregation: 'count' }, rows, { dateColumn: 'D', grain: 'day' }), [2, 0, 1])
  assert.deepEqual(kpiSeries({ aggregation: 'count' }, rows, { dateColumn: 'D', grain: 'month' }), [3])
  assert.deepEqual(kpiSeries({ aggregation: 'count' }, rows, { dateColumn: '' }), [])
  const many = Array.from({ length: 50 }, (_, i) => ({ D: `${String((i % 28) + 1).padStart(2, '0')}/0${(i % 2) + 1}/2026` }))
  assert.ok(kpiSeries({ aggregation: 'count' }, many, { dateColumn: 'D', max: 30 }).length <= 30)
})

test('the page compares only when a KPI asks, and through its own rows and controls', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  assert.ok(dash.includes('const runPageFilters = useCallback((filters, buttons, values = effectiveValues) => {'))
  assert.ok(dash.includes("w.type === 'kpi' && isCompareMode(w.compareTo) && !w.ignoreFilters"))
  assert.ok(dash.includes('const narrowed = withoutControls({ filters, buttons }, skips ? skips.split(\'|\') : [])'))
  assert.ok(dash.includes('applyRowConditions(c.byLabel[widget.tab] || [], rule, widget.tab, dateOrder, headers)'))
  assert.ok(dash.includes('comparison={comparison}'))
  const kpi = read('../components/widgets/KpiWidget.jsx')
  assert.ok(kpi.includes('<KpiTrend'))
  const editor = read('../pages/admin/WidgetsPanel.jsx')
  assert.ok(editor.includes('label="Compare with"'))
  assert.ok(editor.includes('label="Trend line by"'))
})
