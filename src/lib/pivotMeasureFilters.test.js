import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { MEASURE_FILTERS, measureFilters, pivotMeasures, rowsForMeasures } from './pivotMeasures.js'
import { pivotTree } from './dataUtils.js'

// ---------------------------------------------------------------------
// A pivot value that follows the filters, beside one that does not
// ---------------------------------------------------------------------
// "Present today, out of how many" is one row of two numbers, and only one
// of them should move when somebody picks a date. Worked here on the real
// shape it was asked for: an attendance tab, one row per person per day.

const attendance = [
  { Date: '01/09', Employee_Id: 'E1', Department: 'Sales', Status: 'Present' },
  { Date: '01/09', Employee_Id: 'E2', Department: 'Sales', Status: 'Present' },
  { Date: '01/09', Employee_Id: 'E3', Department: 'Sales', Status: 'Absent' },
  { Date: '01/09', Employee_Id: 'E4', Department: 'Service', Status: 'Absent' },
  { Date: '02/09', Employee_Id: 'E1', Department: 'Sales', Status: 'Present' },
  { Date: '02/09', Employee_Id: 'E4', Department: 'Service', Status: 'Present' },
]
// The page's date filter picked 01/09; the widget's rule keeps "Present".
const filtered = attendance.filter((r) => r.Date === '01/09' && r.Status === 'Present')
// Before the page's filters, with the rule still applied.
const unfiltered = attendance.filter((r) => r.Status === 'Present')

const HEADCOUNT = { id: 'h', label: 'Headcount', aggregation: 'count_distinct', column: 'Employee_Id', filters: 'none' }
const PRESENT = { id: 'p', label: 'Present', aggregation: 'count_filled', column: 'Employee_Id' }

function draw(measures) {
  const resolved = pivotMeasures({ measures })
  return pivotTree(filtered, {
    rowColumns: ['Department'],
    measures: resolved,
    measureRows: rowsForMeasures(resolved, { unfiltered, bare: attendance }),
    sort: 'name_asc',
  })
}
const byGroup = (tree) => Object.fromEntries(tree.rows.map((r) => [r.parts[0], r.values]))

// --- the choice ---------------------------------------------------------------

test('a value follows every filter unless it says otherwise', () => {
  assert.equal(measureFilters({}), 'all')
  assert.equal(measureFilters({ filters: 'page' }), 'page')
  assert.equal(measureFilters({ filters: 'none' }), 'none')
  assert.equal(measureFilters({ filters: 'sometimes' }), 'all', 'nonsense is the default')
  assert.deepEqual(MEASURE_FILTERS.map((f) => f.value), ['all', 'page', 'none'])
})

test('the choice survives being read back from a saved widget', () => {
  assert.equal(pivotMeasures({ measures: [HEADCOUNT] })[0].filters, 'none')
  assert.equal(pivotMeasures({ measures: [PRESENT] })[0].filters, 'all')
})

test('each value is handed the rows its choice names', () => {
  const U = [1]
  const B = [2]
  const rows = rowsForMeasures([{ filters: 'all' }, { filters: 'page' }, { filters: 'none' }, {}], { unfiltered: U, bare: B })
  assert.deepEqual(rows, [null, U, B, null])
  // A widget with no bare rows falls back to the unfiltered ones, not to
  // the filtered -- "ignore filters" must never quietly mean "follow them".
  assert.deepEqual(rowsForMeasures([{ filters: 'none' }], { unfiltered: U, bare: null }), [U])
})

// --- the numbers ----------------------------------------------------------------

test('the headcount stays put while "present" follows the date and the rule', () => {
  const groups = byGroup(draw([HEADCOUNT, PRESENT]))
  assert.deepEqual(groups.Sales, [3, 2], 'three people, two present on 01/09')
})

test('a group with nobody present still shows, beside a 0', () => {
  // Service had nobody present on 01/09. Grouped on the filtered rows alone
  // it would vanish -- and "0 present out of 1" is the number wanted.
  const groups = byGroup(draw([HEADCOUNT, PRESENT]))
  assert.deepEqual(groups.Service, [1, 0])
})

test('"ignores page filters" drops the date but keeps the widget rule', () => {
  const EVER_PRESENT = { ...HEADCOUNT, label: 'Ever present', filters: 'page' }
  const groups = byGroup(draw([EVER_PRESENT, PRESENT]))
  // E3 was never present, so the rule still keeps them out of it.
  assert.deepEqual(groups.Sales, [2, 2])
  assert.deepEqual(groups.Service, [1, 0])
})

test('each total is worked out over that value own rows', () => {
  const tree = draw([HEADCOUNT, PRESENT])
  assert.deepEqual(tree.grandTotals, [4, 2])
})

test('every value following the filters is exactly the pivot it always was', () => {
  const measures = pivotMeasures({ measures: [PRESENT, { ...PRESENT, id: 'q', aggregation: 'count' }] })
  const before = pivotTree(filtered, { rowColumns: ['Department'], measures })
  const after = pivotTree(filtered, {
    rowColumns: ['Department'],
    measures,
    measureRows: rowsForMeasures(measures, { unfiltered, bare: attendance }),
  })
  assert.deepEqual(after.rows, before.rows)
  assert.deepEqual(after.grandTotals, before.grandTotals)
})

// --- the wiring -----------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the pivot counts each value over its own rows', () => {
  const widget = read('components/widgets/AnalyticsWidgets.jsx')
  assert.ok(widget.includes('rowsForMeasures(measures, { unfiltered: unfilteredRows, bare: bareRows })'))
  assert.ok(widget.includes('measures, measureRows, })'))
})

test('the page hands the pivot its rows before any filter', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('blended ? blended.bare || blended.unfiltered : rawRowsByLabel[widget.tab] || []'))
  // The bare join costs a second join, so it is only made when asked for.
  assert.ok(dash.includes("(w.measures || []).some((m) => m?.filters === 'none')"))
})

test('a value that ignores filters shows only its own label, no tag', () => {
  // Asked for: the heading is the label the admin typed, nothing added.
  const widget = read('components/widgets/AnalyticsWidgets.jsx')
  assert.equal(widget.includes("'all rows'"), false)
  assert.equal(widget.includes("'unfiltered'"), false)
  assert.equal(widget.includes('ignores every filter'), false)
})

test('the editor offers the choice per value, and stores nothing for the default', () => {
  const editor = read('pages/admin/WidgetEditors.jsx')
  assert.ok(editor.includes("onChange={(v) => setM({ filters: v === 'all' ? undefined : v })}"))
  assert.ok(editor.includes('options={MEASURE_FILTERS}'))
})
