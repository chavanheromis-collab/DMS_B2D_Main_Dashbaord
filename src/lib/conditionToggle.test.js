import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { matchesConditions, testCondition } from './filterEngine.js'
import { applyRowConditions, conditionCount, hasRowConditions } from './rowConditions.js'
import {
  FILTER_COLUMN,
  FILTER_OPERATOR,
  buildNamedFilters,
  filterColumns,
  installNamedFilters,
} from './namedFilters.js'
import { applyWidgetControls } from './widgetControls.js'

// ---------------------------------------------------------------------
// A condition can be switched off without being removed
// ---------------------------------------------------------------------
// Every condition list in the app -- a widget's "Only the rows where...", a
// page button, a widget control's button, a pipeline stage, a comparison, a
// visibility rule, a named filter -- is built with ConditionBuilder and
// evaluated by `matchesConditions`. Adding a per-condition ON/OFF toggle
// there, and teaching that ONE function to skip an off condition, is what
// makes it work everywhere the same list is used, rather than each screen
// needing its own switch.
//
// `disabled` is absent on every condition that existed before this, and
// absent is what "on" means -- so nothing already saved changes.

const ROWS = [
  { _row: 2, Source: 'WALK-IN', Branch: 'Pune', Amount: '150' },
  { _row: 3, Source: 'WEB', Branch: 'Pune', Amount: '40' },
  { _row: 4, Source: 'WALK-IN', Branch: 'Nashik', Amount: '10' },
]

const rowsWhere = (conditions, match = 'all') =>
  ROWS.filter((row) => matchesConditions(row, conditions, match)).map((r) => r._row)

const walkIn = { tab: 'T', column: 'Source', operator: 'equals', value: 'WALK-IN' }
const pune = { tab: 'T', column: 'Branch', operator: 'equals', value: 'Pune' }
const bigAmount = { tab: 'T', column: 'Amount', operator: 'gt', value: '100' }

// --- the evaluator ---------------------------------------------------------

test('an off condition takes no part in AND', () => {
  assert.deepEqual(rowsWhere([walkIn, pune]), [2])
  assert.deepEqual(rowsWhere([walkIn, { ...pune, disabled: true }]), [2, 4], 'Branch is no longer asked')
})

test('an off condition takes no part in OR either', () => {
  // Row 3 is WEB and only ₹40 -- neither side of the OR, so it is the one
  // this test turns on and off.
  assert.deepEqual(rowsWhere([walkIn, bigAmount], 'any'), [2, 4])
  assert.deepEqual(rowsWhere([walkIn, { ...bigAmount, disabled: true }], 'any'), [2, 4], 'only Source decides now')
  assert.deepEqual(rowsWhere([{ ...walkIn, disabled: true }, bigAmount], 'any'), [2], 'and only Amount here')
})

test('switching every condition off matches every row, same as no conditions at all', () => {
  assert.deepEqual(rowsWhere([{ ...walkIn, disabled: true }, { ...pune, disabled: true }]), [2, 3, 4])
  assert.deepEqual(rowsWhere([]), [2, 3, 4])
})

test('`disabled: false`, or no such field, is on -- exactly as every condition saved before this existed', () => {
  assert.deepEqual(rowsWhere([{ ...walkIn, disabled: false }]), [2, 4])
  assert.deepEqual(rowsWhere([walkIn]), [2, 4], 'walkIn itself has never carried the field')
})

test('a formula or named-filter condition can be switched off too, not only a plain one', () => {
  const formula = { tab: 'T', column: '=formula', operator: 'formula', value: 'TRUE' }
  assert.deepEqual(rowsWhere([formula]), [2, 3, 4])
  assert.deepEqual(rowsWhere([{ ...formula, disabled: true }]), [2, 3, 4], 'nothing left, still matches everything')
  assert.deepEqual(rowsWhere([{ ...formula, disabled: true }, walkIn]), [2, 4], 'and it drops out of a real AND too')
})

test('testCondition itself is unchanged -- the switch lives in the SET, not the single test', () => {
  // A single condition asked directly (blend fallbacks, clearing rules) has
  // no toggle UI and never will; `disabled` on one is simply not a field
  // those editors write, so it must not change what a direct ask means.
  assert.equal(testCondition(ROWS[0], { ...pune, disabled: true }), true)
})

// --- reach: an off condition's column does not count -----------------------

test('an off condition inside a named filter does not count toward what the filter needs', () => {
  const filter = { ref: 'w1:conditions', conditions: [walkIn, { ...bigAmount, disabled: true }] }
  assert.deepEqual(filterColumns(filter), ['Source'], 'Amount is not actually read while its condition is off')
})

test('turning it back on brings the column requirement back too', () => {
  const filter = { ref: 'w1:conditions', conditions: [walkIn, bigAmount] }
  assert.deepEqual(filterColumns(filter).sort(), ['Amount', 'Source'])
})

test('an off named-filter condition does not pull in the filter it points at', () => {
  const registry = buildNamedFilters([
    { id: 'p', widgets: [{ id: 'w1', title: 'Pune', tab: 'T', conditions: [pune], conditionsName: 'Pune only' }] },
  ])
  installNamedFilters(registry)
  const uses = { tab: 'T', column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: 'w1:conditions', disabled: true }
  const filter = { ref: 'w2:conditions', conditions: [walkIn, uses] }
  assert.deepEqual(filterColumns(filter), ['Source'])
})

// --- badges ------------------------------------------------------------------

test('the "how many" badge counts only the ones switched on', () => {
  const widget = { rowConditions: [walkIn, { ...pune, disabled: true }, bigAmount] }
  assert.equal(conditionCount(widget), 2)
  assert.equal(hasRowConditions(widget), true)
})

test('a widget whose only condition is switched off reads as having none', () => {
  const widget = { rowConditions: [{ ...walkIn, disabled: true }] }
  assert.equal(conditionCount(widget), 0)
  assert.equal(hasRowConditions(widget), false)
})

// --- it reaches every consumer of the shared evaluator -----------------------

test('a widget’s "Only the rows where..." rule honours an off condition', () => {
  const widget = { rowConditions: [walkIn, { ...pune, disabled: true }] }
  const out = applyRowConditions(ROWS, widget, 'T')
  assert.deepEqual(out.map((r) => r._row), [2, 4])
})

test('a widget control button honours an off condition, same as any other set', () => {
  const controls = [{ id: 'c1', kind: 'button', match: 'all', conditions: [walkIn, { ...pune, disabled: true }] }]
  const out = applyWidgetControls(ROWS, controls, { c1: true })
  assert.deepEqual(out.map((r) => r._row), [2, 4])
})

// --- the editor ---------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs.readFileSync(path.join(SRC, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ').replace(/\s+/g, ' ')

test('every condition row gets its own on/off toggle', () => {
  const builder = read('pages/admin/ConditionBuilder.jsx')
  assert.ok(builder.includes("import { Select, TextInput, Toggle, optValue, toTabOptions, useWorkspaceCtx } from './ui.jsx'"))
  assert.ok(builder.includes('const off = cond.disabled === true'))
  assert.ok(builder.includes('onChange={(on) => setCondition(ci, { disabled: on ? undefined : true })}'))
  // Re-enabling clears the field rather than writing `disabled: false`, so a
  // condition nobody has ever touched and one just switched back on save
  // identically -- see lib/firestoreSafe.js.
  assert.ok(builder.includes('disabled: on ? undefined : true'))
})

test('the toggle is the same builder every condition list in the app already shares', () => {
  // Not re-implemented per screen: page buttons, widget controls, KPI
  // conditions, pipeline stages, comparisons, visibility rules and user row
  // scopes all render <ConditionBuilder>, so the same toggle reaches all of
  // them without any of those files changing.
  const callers = [
    'pages/admin/WidgetsPanel.jsx',
    'pages/admin/WidgetControlsEditor.jsx',
    'pages/admin/WidgetEditors.jsx',
    'pages/admin/MetricEditors.jsx',
    'pages/admin/ControlsPanel.jsx',
    'pages/admin/VisibilityEditor.jsx',
    'pages/admin/UsersPanel.jsx',
  ]
  for (const file of callers) {
    assert.ok(read(file).includes('<ConditionBuilder'), file)
  }
})
