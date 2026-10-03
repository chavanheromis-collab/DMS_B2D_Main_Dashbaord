// A number beside every value in a dropdown -- see lib/optionStats.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { formatStat, optionLabel, optionLabeller, optionStatOf, optionStats, sortByStat } from './optionStats.js'
import { controlOptions } from './pageControls.js'
import { applyWidgetControls } from './widgetControls.js'

const rows = [
  { Branch: 'Pune', Amount: '100000', DSE: 'Ravi', Date: '05/09/2026' },
  { Branch: 'Pune', Amount: '250000', DSE: 'Asha', Date: '12/09/2026' },
  { Branch: 'Pune', Amount: '50000', DSE: 'Ravi', Date: '15/10/2026' },
  { Branch: 'Nashik', Amount: '400000', DSE: 'Kiran', Date: '01/10/2026' },
  { Branch: 'Satara', Amount: '', DSE: 'Kiran', Date: '02/10/2026' },
  { Branch: '', Amount: '5', DSE: 'X', Date: '' },
]
const ctl = (optionStat, extra = {}) => ({ id: 'c', kind: 'select', column: 'Branch', optionStat, ...extra })

test('nothing asked for, nothing shown -- and the labels are the values', () => {
  assert.equal(optionStatOf(ctl(undefined)), null)
  assert.equal(optionStatOf(ctl({ kind: 'sum' })), null, 'a total needs its column')
  const label = optionLabeller(ctl(null), rows)
  assert.equal(label('Pune'), 'Pune')
})

test('rows per value', () => {
  const label = optionLabeller(ctl({ kind: 'count' }), rows)
  assert.equal(label('Pune'), 'Pune (3)')
  assert.equal(label('Nashik'), 'Nashik (1)')
  assert.equal(label('Gone'), 'Gone (0)', 'a selected value no row has left')
})

test('a share, a total, an average, the largest, the distinct', () => {
  assert.equal(optionLabeller(ctl({ kind: 'percent' }), rows)('Pune'), 'Pune (50%)')
  assert.equal(optionLabeller(ctl({ kind: 'sum', column: 'Amount', format: 'inr_lakh' }), rows)('Pune'), `Pune (${formatStat(400000, { kind: 'sum', format: 'inr_lakh' })})`)
  assert.equal(optionLabeller(ctl({ kind: 'sum', column: 'Amount', format: 'comma' }), rows)('Satara'), 'Satara (0)')
  const avg = optionStats(ctl({ kind: 'avg', column: 'Amount' }), rows)
  assert.ok(Math.abs(avg.values.get('Pune') - 133333.33) < 1)
  assert.equal(avg.values.get('Satara'), null, 'no numbers is no average, not zero')
  assert.equal(optionStats(ctl({ kind: 'max', column: 'Amount' }), rows).values.get('Pune'), 250000)
  assert.equal(optionLabeller(ctl({ kind: 'distinct', column: 'DSE' }), rows)('Pune'), 'Pune (2)')
})

test('counted the way the filter matches -- a bucketed control counts its buckets', () => {
  const months = { id: 'm', kind: 'select', column: 'Date', bucket: 'month', optionStat: { kind: 'count' } }
  const options = controlOptions(months, rows)
  const stats = optionStats(months, rows)
  // Every option has its number, and picking it leaves exactly that many rows.
  for (const opt of options) {
    const kept = applyWidgetControls(rows, [months], { m: opt })
    assert.equal(kept.length, stats.values.get(opt), opt)
  }
})

test('the list can be ordered by the number', () => {
  const desc = controlOptions(ctl({ kind: 'count', sort: 'desc' }), rows)
  assert.deepEqual(desc, ['Pune', 'Nashik', 'Satara'])
  const asc = controlOptions(ctl({ kind: 'sum', column: 'Amount', sort: 'asc' }), rows)
  // Pune and Nashik both total 4,00,000: a tie keeps the list's own order.
  assert.deepEqual(asc, ['Satara', 'Nashik', 'Pune'])
  // No sort asked: the list's own order.
  assert.deepEqual(controlOptions(ctl({ kind: 'count' }), rows), ['Nashik', 'Pune', 'Satara'])
  assert.deepEqual(sortByStat(['a', 'b'], null), ['a', 'b'])
})

test('counted once per set of rows', () => {
  const c = ctl({ kind: 'count' })
  assert.equal(optionStats(c, rows), optionStats(c, rows))
  assert.equal(optionLabel('Pune', null), 'Pune')
})

test('every place that draws values uses it, and both editors offer it', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const bar = read('../components/ControlBar.jsx')
  assert.equal((bar.match(/optionLabeller\(control, listRows, dateOrder\)/g) || []).length, 3, 'multi, chips and select')
  assert.equal((read('../components/WidgetControls.jsx').match(/optionLabeller\(control, rows, dateOrder\)/g) || []).length, 2)
  assert.ok(read('../components/widgets/FilterPanelWidget.jsx').includes('optionLabeller(control, rows, dateOrder)'))
  assert.ok(read('../pages/admin/ControlsPanel.jsx').includes('<OptionStatFields'))
  assert.ok(read('../pages/admin/WidgetControlsEditor.jsx').includes('<OptionStatFields'))
})
