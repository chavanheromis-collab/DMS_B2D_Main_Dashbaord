import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { BLEND_PAGE_FILTERS, blendFilterMode, joinUnderPageFilters } from './blend.js'
import { applyFilters } from './filterEngine.js'
import { buildFlow } from './flow.js'

// ---------------------------------------------------------------------
// The page's buttons and the tab a widget joins in
// ---------------------------------------------------------------------
// HERO: page buttons "Coming Today" / "Coming Tomorrow" / "Festival",
// written on Customers' Final Remark and reaching every tab with that
// column -- Final has one too. The Hot Leads flow reads Final, blended
// with Customers on NO. Each tab was narrowed by its OWN remark, the two
// disagree, and the leads' details lost their customer.

const FINAL = 'Final'
const CUSTOMERS = 'Customers'
const final = [
  { NO: '1', 'Final Remark': 'Coming Today' },
  { NO: '2', 'Final Remark': 'Coming Today' },
  { NO: '3', 'Final Remark': 'Not interested' },
]
const customers = [
  { NO: '1', 'Final Remark': 'Coming Today', 'Customer Name': 'Ravi' },
  { NO: '2', 'Final Remark': 'Follow up', 'Customer Name': 'Asha' }, // the customer master says otherwise
  { NO: '3', 'Final Remark': 'Coming Today', 'Customer Name': 'Imran' },
]
const comingToday = {
  id: 'c_today',
  kind: 'button',
  reach: 'auto',
  tab: CUSTOMERS,
  match: 'all',
  conditions: [{ tab: CUSTOMERS, column: 'Final Remark', operator: 'equals', value: 'Coming Today' }],
}
const tabColumns = { [FINAL]: ['NO', 'Final Remark'], [CUSTOMERS]: ['NO', 'Final Remark', 'Customer Name'] }
const pressed = (rows, tab) => applyFilters(rows, { tab, buttons: [comingToday], activeIds: ['c_today'], tabColumns })
const blend = { enabled: true, ref: CUSTOMERS, leftKey: 'NO', rightKey: 'NO', type: 'left', multi: 'first', prefix: 'Enq.', columns: [] }
const nameOf = (row) => row[Object.keys(row).find((k) => k.endsWith('Customer Name'))]

test('the setup: the button reaches both tabs, each judged by its own remark', () => {
  assert.deepEqual(pressed(final, FINAL).map((r) => r.NO), ['1', '2'])
  assert.deepEqual(pressed(customers, CUSTOMERS).map((r) => r.NO), ['1', '3'])
})

test('the default for a left join: a lookup -- every lead keeps its customer', () => {
  assert.equal(blendFilterMode(blend), 'lookup')
  const rows = joinUnderPageFilters(pressed(final, FINAL), customers, pressed(customers, CUSTOMERS), blend, tabColumns[CUSTOMERS])
  assert.deepEqual(rows.map((r) => [r.NO, nameOf(r)]), [['1', 'Ravi'], ['2', 'Asha']])
})

test('"only rows whose match passes": the leads whose CUSTOMER says Coming Today', () => {
  const rows = joinUnderPageFilters(pressed(final, FINAL), customers, pressed(customers, CUSTOMERS), { ...blend, pageFilters: 'require' }, tabColumns[CUSTOMERS])
  assert.deepEqual(rows.map((r) => [r.NO, nameOf(r)]), [['1', 'Ravi']])
})

test('"join against the filtered tab": the old behaviour, still there for anybody who wants it', () => {
  const rows = joinUnderPageFilters(pressed(final, FINAL), customers, pressed(customers, CUSTOMERS), { ...blend, pageFilters: 'narrow' }, tabColumns[CUSTOMERS])
  assert.deepEqual(rows.map((r) => [r.NO, nameOf(r) || '']), [['1', 'Ravi'], ['2', '']])
})

test('an inner join keeps what it always did, unless told otherwise', () => {
  const inner = { ...blend, type: 'inner' }
  assert.equal(blendFilterMode(inner), 'require')
  const rows = joinUnderPageFilters(pressed(final, FINAL), customers, pressed(customers, CUSTOMERS), inner, tabColumns[CUSTOMERS])
  assert.deepEqual(rows.map((r) => r.NO), ['1'])
  assert.equal(blendFilterMode({ ...inner, pageFilters: 'lookup' }), 'lookup')
  assert.equal(blendFilterMode({ ...blend, pageFilters: 'nonsense' }), 'lookup', 'an unknown value falls back to the join type')
  assert.equal(BLEND_PAGE_FILTERS.length, 3)
})

test('the flow: with the page button pressed, every row still has its customer', () => {
  const widget = { id: 'w', type: 'flow', tab: FINAL, flow: { trees: [{ id: 't0', tab: FINAL, blend, levels: [{ id: 'l1', kind: 'split', column: 'Final Remark' }] }] } }
  const filtered = { [FINAL]: pressed(final, FINAL), [CUSTOMERS]: pressed(customers, CUSTOMERS) }
  const raw = { [FINAL]: final, [CUSTOMERS]: customers }
  const built = buildFlow({ widget, tree: widget.flow.trees[0], rowsByTab: filtered, lookupRowsByTab: raw, headersByTab: tabColumns })
  assert.deepEqual(built.root.rows.map((r) => [r.NO, nameOf(r)]), [['1', 'Ravi'], ['2', 'Asha']])
  // Without the unfiltered map (any older caller) it is the filtered one, as before.
  const before = buildFlow({ widget, tree: widget.flow.trees[0], rowsByTab: filtered, headersByTab: tabColumns })
  assert.equal(nameOf(before.root.rows.find((r) => r.NO === '2')) || '', '')
})

test('every blended widget and every flow goes through it', () => {
  const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
  assert.ok(read('src/pages/Dashboard.jsx').includes('rows: joinUnderPageFilters(left, rightAll, right, w.blend,'))
  assert.ok(read('src/components/widgets/FlowWidget.jsx').includes('lookupRowsByTab: rawRowsByTab,'))
  assert.ok(read('src/pages/admin/BlendEditor.jsx').includes('options={BLEND_PAGE_FILTERS}'), 'and the setting is in the blend editor flows share')
})
