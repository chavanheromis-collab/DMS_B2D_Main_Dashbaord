import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  BLANK_TOKEN,
  applyColumnFilters,
  columnIsFiltered,
  columnOptions,
  compareDateCells,
  countInWindow,
  dateTree,
  inDateWindow,
  isDateColumn,
  nodeState,
  setAllOptions,
} from './columnFilters.js'

// ---------------------------------------------------------------------
// The smart filter a date column gets
// ---------------------------------------------------------------------
// What is worth defending: a column is judged a date column by its VALUES,
// a named period is stored as a name and resolved when the filter runs, and
// the year/month/day tree is only a view over the ordinary exclude list --
// not a second selection that can disagree with it.

// A Thursday, mid-month, mid-quarter.
const NOW = new Date(2026, 8, 17, 10, 30)

const rows = [
  { Ref: 'A', Booked: '17/09/2026', Branch: 'North' },
  { Ref: 'B', Booked: '16/09/2026 14:20:05', Branch: 'North' },
  { Ref: 'C', Booked: '12/09/2026', Branch: 'South' },
  { Ref: 'D', Booked: '30/08/2026', Branch: 'South' },
  { Ref: 'E', Booked: '03/06/2025', Branch: 'North' },
  { Ref: 'F', Booked: '', Branch: 'North' },
  { Ref: 'G', Booked: 'Pending', Branch: 'South' },
]

const refs = (list) => list.map((r) => r.Ref).join('')
const run = (filters, opts = {}) => refs(applyColumnFilters(rows, filters, { now: NOW, dateOrder: 'DMY', ...opts }))

// --- is it a date column? ------------------------------------------------

test('a column is a date column because of what is in it, not what it is called', () => {
  assert.equal(isDateColumn(rows, 'Booked'), true, 'a blank and a "Pending" do not stop it')
  assert.equal(isDateColumn(rows, 'Branch'), false)
  assert.equal(isDateColumn(rows, 'Ref'), false)
  assert.equal(isDateColumn(rows, 'Missing'), false)
  assert.equal(isDateColumn([], 'Booked'), false)
})

test('a column of amounts is not mistaken for dates', () => {
  // `new Date("109")` is a year, which is why the SHAPE is checked first.
  const money = [{ Amount: '109' }, { Amount: '2500' }, { Amount: '75' }, { Amount: '12000' }]
  assert.equal(isDateColumn(money, 'Amount'), false)
})

test('a column that is mostly free text with a few dates is not a date column', () => {
  const mixed = [
    { Note: 'call back' }, { Note: 'sent quote' }, { Note: 'no answer' },
    { Note: '12/05/2026' }, { Note: 'follow up' },
  ]
  assert.equal(isDateColumn(mixed, 'Note'), false)
})

// --- what a period keeps -------------------------------------------------

test('a named period keeps the rows inside it, and drops blanks and non-dates', () => {
  assert.equal(run({ Booked: { date: { preset: 'last_7' } } }), 'ABC')
  assert.equal(run({ Booked: { date: { preset: 'today' } } }), 'A')
  assert.equal(run({ Booked: { date: { preset: 'yesterday' } } }), 'B', 'the timestamp is still that day')
  assert.equal(run({ Booked: { date: { preset: 'this_month' } } }), 'ABC')
  assert.equal(run({ Booked: { date: { preset: 'last_month' } } }), 'D')
  assert.equal(run({ Booked: { date: { preset: 'last_year' } } }), 'E', 'June 2025 is last year')
  assert.equal(run({ Booked: { date: { preset: 'last_quarter' } } }), '', 'nothing in April to June 2026')
  assert.equal(run({ Booked: { date: { preset: 'this_fy' } } }), 'ABCD', 'FY 26-27 opened on 1 April 2026')
})

test('a period is a NAME, resolved when the filter runs', () => {
  // The same stored filter on a different day is a different answer, which
  // is the whole reason it is not saved as two dates.
  const filters = { Booked: { date: { preset: 'today' } } }
  assert.equal(run(filters), 'A')
  assert.equal(run(filters, { now: new Date(2026, 8, 12) }), 'C')
})

test('a typed range is inclusive at both ends, and either end may be open', () => {
  const range = (from, to) => ({ Booked: { date: { preset: '', from, to } } })
  assert.equal(run(range('2026-09-12', '2026-09-16')), 'BC', 'the 16th, timestamped, is inside')
  assert.equal(run(range('2026-09-16', '')), 'AB')
  assert.equal(run(range('', '2026-08-31')), 'DE')
})

test('a period with nothing in it says nothing', () => {
  assert.equal(columnIsFiltered({ date: {} }), false)
  assert.equal(columnIsFiltered({ date: { preset: '' } }), false)
  assert.equal(columnIsFiltered({ date: { preset: 'today' } }), true)
  assert.equal(columnIsFiltered({ date: { preset: '', from: '2026-01-01' } }), true)
  assert.equal(run({ Booked: { date: {} } }), 'ABCDEFG')
})

test('a period an old page names but this build has never heard of is not "all time"', () => {
  // Falls back to the typed boxes, which are empty -- so it filters nothing
  // rather than throwing, and the header still shows the column as filtered.
  assert.equal(columnIsFiltered({ date: { preset: 'fortnight' } }), true)
  assert.equal(run({ Booked: { date: { preset: 'fortnight' } } }), 'ABCDEFG')
})

test('the order of an ambiguous date is the table\'s, not the browser\'s', () => {
  const ambiguous = [{ Ref: 'X', Booked: '03/06/2026' }]
  const jun = { Booked: { date: { preset: '', from: '2026-06-01', to: '2026-06-30' } } }
  assert.equal(refs(applyColumnFilters(ambiguous, jun, { dateOrder: 'DMY' })), 'X')
  assert.equal(refs(applyColumnFilters(ambiguous, jun, { dateOrder: 'MDY' })), '', 'March 6th')
})

// --- it stacks with everything else --------------------------------------

test('a period ANDs with the value list, the text box and other columns', () => {
  assert.equal(run({ Booked: { date: { preset: 'this_month' }, exclude: ['12/09/2026'] } }), 'AB')
  assert.equal(run({ Booked: { date: { preset: 'this_month' } }, Branch: { exclude: ['South'] } }), 'AB')
  assert.equal(run({ Booked: { date: { preset: 'this_month' }, text: '16/09' } }), 'B')
})

test("a column's own period never narrows its own options, but another column's does", () => {
  const own = columnOptions(rows, 'Booked', { Booked: { date: { preset: 'today' } } }, 1000, { now: NOW })
  assert.equal(own.length, 7, 'you can always see what your own filter is hiding')

  const other = columnOptions(rows, 'Branch', { Booked: { date: { preset: 'today' } } }, 1000, { now: NOW })
  assert.deepEqual(other.map((o) => [o.label, o.count]), [['North', 1]])
})

// --- the tree ------------------------------------------------------------

test('the tree groups by year, month and day, newest first', () => {
  const tree = dateTree(columnOptions(rows, 'Booked', {}, 50000), 'DMY')

  assert.deepEqual(tree.years.map((y) => y.label), ['2026', '2025'])
  assert.deepEqual(tree.years[0].months.map((m) => m.label), ['September', 'August'])
  assert.deepEqual(tree.years[0].months[0].days.map((d) => d.key), ['2026-09-17', '2026-09-16', '2026-09-12'])
  assert.equal(tree.years[0].count, 4)
})

test('every timestamp on one day is one day in the tree', () => {
  const stamped = [
    { Seen: '16/09/2026 09:00:01' }, { Seen: '16/09/2026 09:00:02' }, { Seen: '16/09/2026 17:45:10' },
    { Seen: '17/09/2026 08:00:00' },
  ]
  const tree = dateTree(columnOptions(stamped, 'Seen', {}), 'DMY')
  const days = tree.years[0].months[0].days

  assert.equal(days.length, 2)
  assert.equal(days.find((d) => d.key === '2026-09-16').options.length, 3)
  assert.equal(days.find((d) => d.key === '2026-09-16').count, 3)
})

test('blanks and non-dates are their own node, so they can still be ticked off', () => {
  const tree = dateTree(columnOptions(rows, 'Booked', {}), 'DMY')
  assert.equal(tree.other.count, 2)
  assert.ok(tree.other.options.some((o) => o.key === BLANK_TOKEN))
  assert.equal(dateTree(columnOptions([{ D: '12/05/2026' }], 'D', {}), 'DMY').other, null)
})

test('ticking a node is the ordinary exclude list, and the states follow', () => {
  const options = columnOptions(rows, 'Booked', {}, 50000)
  const tree = dateTree(options, 'DMY')
  const sept = tree.years[0].months[0]

  assert.equal(nodeState(sept.options), 'all')

  // Unticking September excludes exactly its cells...
  const filter = setAllOptions({}, sept.options, false)
  assert.equal(applyColumnFilters(rows, { Booked: filter }).length, rows.length - 3, 'A, B and C are September')
  assert.equal(refs(applyColumnFilters(rows, { Booked: filter })), 'DEFG')

  // ...and the tree, rebuilt from the same list, reads back as unticked.
  const again = dateTree(columnOptions(rows, 'Booked', { Booked: filter }, 50000), 'DMY')
  assert.equal(nodeState(again.years[0].months[0].options), 'none')
  assert.equal(nodeState(again.years[0].options), 'some')
  assert.equal(nodeState(again.years[1].options), 'all')

  // A single day within it can be put back.
  const day = again.years[0].months[0].days[0]
  const restored = setAllOptions(filter, day.options, true)
  assert.equal(refs(applyColumnFilters(rows, { Booked: restored })), 'ADEFG')
})

test('nothing under a node reads as unticked rather than throwing', () => {
  assert.equal(nodeState([]), 'none')
  assert.equal(nodeState(undefined), 'none')
})

// --- counting and sorting ------------------------------------------------

test('the count says how many rows the period keeps before anything else is applied', () => {
  const options = columnOptions(rows, 'Booked', {}, 50000)
  const window = { from: new Date(2026, 8, 1), to: new Date(2026, 8, 30, 23, 59, 59, 999) }
  assert.equal(countInWindow(options, window, 'DMY'), 3)
  assert.equal(countInWindow(options, { from: null, to: null }, 'DMY'), 7, 'no window keeps everything')
  assert.equal(inDateWindow('', window), false)
  assert.equal(inDateWindow('Pending', window), false)
})

test('dates sort as dates, and empty cells go last in either direction', () => {
  const cells = ['03/06/2026', '12/05/2026', '', '28/12/2025', 'Pending']
  const sorted = (dir) => [...cells].sort((a, b) => compareDateCells(a, b, dir, 'DMY'))

  // As text "03/06/2026" comes first; as dates it is the THIRD.
  assert.deepEqual(sorted('asc').slice(0, 3), ['28/12/2025', '12/05/2026', '03/06/2026'])
  assert.deepEqual(sorted('desc').slice(0, 3), ['03/06/2026', '12/05/2026', '28/12/2025'])
  assert.deepEqual(sorted('asc').slice(3).sort(), ['', 'Pending'])
  assert.deepEqual(sorted('desc').slice(3).sort(), ['', 'Pending'])
})

// --- wiring ---------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the table hands its date order to the filter, the menu and the sort', () => {
  const table = read('components/widgets/TableWidget.jsx')
  assert.ok(table.includes('applyColumnFilters(rows, colFilters, { dateOrder })'))
  assert.ok(/<ColumnFilterMenu[^>]*dateOrder=\{dateOrder\}/.test(table))
  assert.ok(table.includes('compareDateCells('))
})

test('the menu only offers the date filter to a column that holds dates', () => {
  const menu = read('components/ColumnFilterMenu.jsx')
  assert.ok(menu.includes('isDateColumn(rows, column, dateOrder)'))
  assert.ok(menu.includes('{isDate && ('))
})
