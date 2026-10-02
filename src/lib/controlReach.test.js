import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  controlApplies,
  isDateControl,
  narrowingControls,
  skipKey,
  skipNote,
  skippedControls,
  toggleSkip,
  withoutControls,
} from './controlReach.js'
import { applyFilters } from './filterEngine.js'

const month = { id: 'c_month', kind: 'date', label: 'Month', tab: 'Sales', column: 'Date' }
const branch = { id: 'c_branch', kind: 'select', label: 'Branch', tab: 'Sales', column: 'Branch' }
const hot = { id: 'b_hot', kind: 'button', label: 'Hot', tab: 'Sales', conditions: [{ tab: 'Sales', column: 'Stage', operator: 'equals', value: 'Hot' }] }
const link = { id: 'b_link', kind: 'button', label: 'Open sheet', action: 'link' }

test('date controls are listed first, and a link button is not a control to skip', () => {
  assert.deepEqual(narrowingControls([branch, link, hot, month]).map((c) => c.id), ['c_month', 'c_branch', 'b_hot'])
  assert.equal(isDateControl(month), true)
  assert.equal(isDateControl({ kind: 'dateslider' }), true)
  assert.equal(isDateControl(branch), false)
})

test('a widget skips the controls it was told to, and only those', () => {
  const kpi = { skipControls: ['c_month'] }
  assert.equal(controlApplies(kpi, month), false)
  assert.equal(controlApplies(kpi, branch), true)
  assert.equal(controlApplies({}, month), true)
  assert.equal(controlApplies({ ignoreFilters: true }, branch), false, 'ignore-all still wins')
})

test('the skip list is a stable key, so widgets skipping the same controls share one run', () => {
  assert.equal(skipKey({ skipControls: ['b', 'a', 'a'] }), 'a|b')
  assert.equal(skipKey({ skipControls: ['a', 'b'] }), 'a|b')
  assert.equal(skipKey({}), '')
  assert.deepEqual(skippedControls({ ignoreFilters: true, skipControls: ['a'] }), [], 'already sees everything')
})

test('ticking and unticking', () => {
  assert.deepEqual(toggleSkip({}, 'c_month', false), ['c_month'])
  assert.deepEqual(toggleSkip({ skipControls: ['c_month'] }, 'c_month', true), [])
})

test('a widget skipping the month still follows the branch -- the actual rows', () => {
  const rows = [
    { Date: '05/06/2026', Branch: 'Pune' },
    { Date: '05/01/2026', Branch: 'Pune' },
    { Date: '05/06/2026', Branch: 'Nashik' },
  ]
  const values = { c_month: { from: '2026-06-01', to: '2026-06-30' }, c_branch: 'Pune' }
  const all = applyFilters(rows, { tab: 'Sales', filters: [month, branch], values })
  assert.equal(all.length, 1, 'the page: June AND Pune')
  const kpi = { skipControls: ['c_month'] }
  const { filters, buttons } = withoutControls({ filters: [month, branch], buttons: [] }, skippedControls(kpi))
  const mine = applyFilters(rows, { tab: 'Sales', filters, buttons, values })
  assert.equal(mine.length, 2, 'this widget: Pune, any month')
})

test('the card says so, only while a skipped control is set', () => {
  const kpi = { skipControls: ['c_month'] }
  assert.equal(skipNote(kpi, [month, branch]), 'not date-filtered')
  assert.equal(skipNote(kpi, [branch]), '', 'the month is not set: nothing to explain')
  assert.equal(skipNote({ skipControls: ['c_branch'] }, [branch]), 'ignores Branch')
})

test('the page runs each different skip set once, and every widget reads its own', () => {
  const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
  const dash = read('src/pages/Dashboard.jsx')
  assert.ok(dash.includes('const filteredByRef = useMemo(() => runPageFilters(filters, buttons), [runPageFilters, filters, buttons])'))
  assert.ok(dash.includes('const narrowed = withoutControls({ filters, buttons }, key.split(\'|\'))'))
  assert.ok(dash.includes("blended ? blended.rows : rowsByLabelFor(widget)[widget.tab] || []"), 'a plain widget')
  assert.ok(dash.includes('const left = filtered[w.tab] || []'), 'a blended widget')
  assert.ok(dash.includes('rows: applyRowConditionsByTab(mine, w, headersByLabel, dateOrder)'), 'a multi-tab widget')
  assert.ok(dash.includes('rowsByTab={controlledTabs?.rows || ruledTabs?.rows || rowsByLabelFor(widget)}'), 'flows and pipelines')
  assert.ok(read('src/pages/admin/WidgetsPanel.jsx').includes('<ControlReachEditor widget={widget} pageControls={pageControls} set={set} />'))
})
