// Pivot shares, table totals, chart drill levels.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { formatShare, matrixText, shareOf, showAsOf } from './pivotShowAs.js'
import { formatTotal, isAmountColumn, tableTotals } from './tableTotals.js'
import { chartLevels, clickedName, levelWidget, rowsAlongPath } from './chartLevels.js'

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

// --- pivot: figures or shares --------------------------------------------------

test('a pivot shows shares only of figures that add up', () => {
  assert.equal(showAsOf({ aggregation: 'count', showAs: 'pct_total' }), 'pct_total')
  assert.equal(showAsOf({ aggregation: 'sum', showAs: 'pct_row' }), 'pct_row')
  assert.equal(showAsOf({ aggregation: 'avg', showAs: 'pct_total' }), 'value', 'a share of an average means nothing')
  assert.equal(showAsOf({ aggregation: 'count', showAs: 'pct_row' }, { matrix: false }), 'value', 'the grouped list has no columns')
  assert.equal(showAsOf({}), 'value')
})

test('every cell, total and corner of the matrix says the right share', () => {
  const fmt = (n) => String(n)
  const t = { rowTotal: 40, colTotal: 50, grand: 200 }
  assert.equal(matrixText('pct_total', 'cell', { v: 20, ...t }, fmt), '10%')
  assert.equal(matrixText('pct_row', 'cell', { v: 20, ...t }, fmt), '50%')
  assert.equal(matrixText('pct_col', 'cell', { v: 20, ...t }, fmt), '40%')
  assert.equal(matrixText('pct_row', 'rowTotal', { v: 40, ...t }, fmt), '100%')
  assert.equal(matrixText('pct_row', 'colTotal', { v: 50, ...t }, fmt), '25%', 'each column’s share of everything')
  assert.equal(matrixText('pct_col', 'rowTotal', { v: 40, ...t }, fmt), '20%')
  assert.equal(matrixText('pct_total', 'grand', { v: 200, ...t }, fmt), '100%')
  assert.equal(matrixText('value', 'cell', { v: 20, ...t }, fmt), '20')
  assert.equal(formatShare(shareOf(1, 3)), '33%')
  assert.equal(formatShare(shareOf(1, 300)), '0.3%')
  assert.equal(formatShare(shareOf(1, 0)), '—')
})

// --- table: totals row -------------------------------------------------------------

const rows = [
  { Name: 'Ravi', Amount: '1,20,000', 'Mobile No': '9876543210', VIN: '123', Qty: '2', Year: '2024', Branch: 'Pune' },
  { Name: 'Asha', Amount: '80000', 'Mobile No': '9123456780', VIN: '456', Qty: '3', Year: '2025', Branch: 'Pune' },
  { Name: 'Kiran', Amount: '', 'Mobile No': '9000000000', VIN: '789', Qty: '1', Year: '2025', Branch: 'Nashik' },
]

test('a totals row sums amounts and leaves codes alone', () => {
  assert.equal(isAmountColumn('Amount', rows), true)
  assert.equal(isAmountColumn('Qty', rows), true)
  for (const code of ['Mobile No', 'VIN', 'Year']) assert.equal(isAmountColumn(code, rows), false, code)
  assert.equal(isAmountColumn('Name', rows), false)
  const t = tableTotals(rows, ['Name', 'Amount', 'Mobile No', 'Qty', 'Branch'])
  assert.deepEqual(Object.keys(t), ['Amount', 'Qty'])
  assert.equal(t.Amount.value, 200000)
  assert.equal(t.Qty.value, 6)
  assert.equal(formatTotal(t.Amount.value), '2,00,000')
})

test('a column’s total can be chosen, or switched off', () => {
  const t = tableTotals(rows, ['Amount', 'Branch', 'Name', 'Qty'], { Amount: 'avg', Branch: 'distinct', Name: 'count', Qty: 'none' })
  assert.equal(t.Amount.value, 100000, 'the average of the amounts that are there')
  assert.equal(t.Branch.value, 2)
  assert.equal(t.Name.value, 3)
  assert.equal('Qty' in t, false)
  assert.equal(tableTotals(rows, ['Qty'], { Qty: 'max' }).Qty.value, 3)
  assert.equal(formatTotal(null), '—')
})

// --- chart: drill levels -------------------------------------------------------------

const sales = [
  { Model: 'Splendor', Variant: 'Disc', Colour: 'Red' },
  { Model: 'Splendor', Variant: 'Drum', Colour: 'Black' },
  { Model: 'Glamour', Variant: 'Disc', Colour: 'Blue' },
]

test('a chart steps through its levels, each column once', () => {
  const w = { id: 'c', tab: 'T', groupBy: 'Model', drillColumns: ['Variant', 'Model', 'Colour'], bucket: 'month' }
  assert.deepEqual(chartLevels(w), ['Model', 'Variant', 'Colour'])
  assert.equal(levelWidget(w, 0), w)
  assert.equal(levelWidget(w, 1).groupBy, 'Variant')
  assert.equal(levelWidget(w, 1).bucket, '', 'a bucket belongs to the first level only')
  assert.equal(levelWidget(w, 9).groupBy, 'Colour')
  assert.deepEqual(chartLevels({ groupBy: 'Model' }), ['Model'])
})

test('a level’s rows are the click’s own selection, through the filter engine', () => {
  const click = { id: 'chart_c', kind: 'value', tab: 'T', column: 'Model', value: 'Splendor' }
  assert.equal(clickedName(click), 'Splendor')
  const inSplendor = rowsAlongPath(sales, [{ cf: click }], 'T')
  assert.deepEqual(inSplendor.map((r) => r.Variant), ['Disc', 'Drum'])
  const deeper = rowsAlongPath(sales, [{ cf: click }, { cf: { id: 'chart_c', kind: 'value', tab: 'T', column: 'Variant', value: 'Disc' } }], 'T')
  assert.deepEqual(deeper.map((r) => r.Colour), ['Red'])
  // A binned range names no single value: it filters the page instead.
  assert.equal(clickedName({ kind: 'conditions', conditions: [{ operator: 'between', value: '1', value2: '5' }] }), null)
  assert.equal(rowsAlongPath(sales, [], 'T'), sales)
})

test('wired in: pivot, table, chart and their editors', () => {
  const analytics = read('../components/widgets/AnalyticsWidgets.jsx')
  assert.ok(analytics.includes("const showAs = showAsOf(widget, { matrix: true })"))
  assert.ok(analytics.includes("cellText('cell', v, rowTotals[ri], colTotals[ci])"))
  assert.ok(analytics.includes("const asShare = !many && showAsOf(widget, { matrix: false }) === 'pct_total'"))
  const table = read('../components/widgets/TableWidget.jsx')
  assert.ok(table.includes('tableTotals(sorted, columns, widget.columnTotals)'), 'every filtered row, not the page')
  assert.ok(table.includes('<tfoot'))
  const chart = read('../components/widgets/ChartWidget.jsx')
  assert.ok(chart.includes('export default function ChartWidget(props) {'))
  assert.ok(chart.includes('if (levels.length < 2) return <ChartBody {...props} />'), 'no levels: the chart it always was')
  const panel = read('../pages/admin/WidgetsPanel.jsx')
  assert.ok(panel.includes('label="Totals row (sums the number columns)"'))
  assert.ok(panel.includes('Drill into, on click'))
  assert.ok(read('../pages/admin/WidgetEditors.jsx').includes('label="Show the numbers as"'))
})
