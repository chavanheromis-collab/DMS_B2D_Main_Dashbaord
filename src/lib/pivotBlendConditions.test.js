import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { blendedHeaders } from './blend.js'

// ---------------------------------------------------------------------
// A blended widget's own condition set can use either tab
// ---------------------------------------------------------------------
// A Pivot (or any widget) with a blend enabled reads ONE tab whose rows
// carry extra, blended-in columns -- "just more columns on the left tab's
// rows" (see blend.js). "Only the rows where..." and a control button's
// conditions are both built with the same ConditionBuilder, and both were
// handed the tab's RAW header list -- the columns the blend brought in were
// never offered, so a condition could only ever test the left tab's own
// columns, never the ones the point of blending was to bring in.
//
// The fix does not touch what a condition IS or how it is evaluated -- a
// blended cell is just a cell under a longer name, and `testCondition`
// already reads it correctly. It only widens what the two editors OFFER to
// pick from, to the same blended list every other picker on the widget
// already uses.

const leftHeaders = ['Order #', 'Customer']
const rightHeaders = ['Order No', 'Amount', 'Status']
const blend = { enabled: true, ref: 'src_b::Quotations', leftKey: 'Order #', rightKey: 'Order No', prefix: 'Quotations.' }

test('the blended list a condition can pick from includes both tabs’ columns', () => {
  const cols = blendedHeaders(leftHeaders, rightHeaders, blend)
  assert.deepEqual(cols, [
    'Order #',
    'Customer',
    'Quotations.Order No',
    'Quotations.Amount',
    'Quotations.Status',
    'Quotations.Match count',
  ])
})

test('a widget with no blend offers only its own columns, exactly as before', () => {
  assert.deepEqual(blendedHeaders(leftHeaders, rightHeaders, { enabled: false }), leftHeaders)
})

// --- the editors ---------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('"Only the rows where..." offers a blended widget’s brought-in columns too', () => {
  const panel = read('pages/admin/WidgetsPanel.jsx')
  const at = panel.indexOf("conditions={widget.rowConditions || []}")
  assert.ok(at !== -1, 'the rowConditions builder is still where this test expects it')
  // Wide enough to take in the scope choice now written between them.
  const nearby = panel.slice(at, at + 2600)
  assert.ok(
    nearby.includes('tabHeaders={{ ...tabHeaders, [widget.tab]: cols }}'),
    'it must read from `cols` (the blended list), not the raw per-tab map alone'
  )
  assert.ok(panel.includes("Each condition can use either tab's columns"))
})

test('cols (the blended column list) is computed once per widget, above every editor that needs it', () => {
  const panel = read('pages/admin/WidgetsPanel.jsx')
  assert.ok(panel.includes('const cols = blendedHeaders( columnsOf(widget.tab), columnsOf(widget.blend?.ref), widget.blend )'))
})

test('a widget control button offers the same blended columns as the widget’s other pickers', () => {
  const editor = read('pages/admin/WidgetControlsEditor.jsx')
  const at = editor.indexOf('conditions={control.conditions || []}')
  assert.ok(at !== -1, 'the button ConditionBuilder is still where this test expects it')
  const nearby = editor.slice(at, at + 400)
  assert.ok(nearby.includes('tabHeaders={{ ...tabHeaders, [widget.tab]: cols }}'))
  // The non-button, column-based controls (dropdown, chips, sliders...)
  // already read `cols` for their own picker -- the button is the one that
  // was left out.
  assert.ok(editor.includes('options={cols}'))
})

test('a Pivot reads no condition field of its own besides rowConditions, so this is the whole surface', () => {
  const widget = read('components/widgets/AnalyticsWidgets.jsx')
  const start = widget.indexOf('export function PivotWidget(')
  const end = widget.indexOf('export function', start + 1)
  const body = widget.slice(start, end === -1 ? undefined : end)
  assert.ok(!body.includes('widget.conditions'))
  assert.ok(!body.includes('widget.secondaryConditions'))
  // It reads the already-narrowed `rows` / `unfilteredRows` -- the ones
  // `applyRowConditions` (rowConditions) and the widget's own controls build
  // upstream in Dashboard.jsx, blend included.
  assert.ok(body.includes('const source = widget.ignoreFilters ? unfilteredRows : rows'))
})

test('a blended widget draws no caption line under its card', () => {
  // Asked for: the "🔗 blended with..." line below the widget is gone. The
  // blend is still described in the admin panel, where it is edited.
  const dash = read('pages/Dashboard.jsx')
  assert.equal(dash.includes('describeBlend('), false)
})
