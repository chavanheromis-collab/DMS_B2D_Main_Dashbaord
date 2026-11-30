import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  MULTI_TAB_TYPES,
  SCOPE_TAB,
  SCOPE_WIDGET,
  applyRowConditions,
  applyRowConditionsByTab,
  blendSplit,
  defaultScope,
  narrowRows,
  offersScope,
  scopeOf,
  usableConditions,
  widgetTabs,
} from './rowConditions.js'
import { blendRows } from './blend.js'

// ---------------------------------------------------------------------
// "Only the rows where..." -- for the whole widget, or for one tab
// ---------------------------------------------------------------------
// On a widget that reads one tab, a condition means one thing. On a blend,
// or a widget that reads several tabs, it can mean two -- and they give
// different numbers. What is worth defending: each choice does what it
// says, a condition nobody has set a choice on does exactly what it did
// before, and the choice is only offered where it changes something.

// --- the choice, and what "no choice" means ---------------------------------

const BLEND = {
  enabled: true,
  ref: 'src::Quotes',
  leftKey: 'Order',
  rightKey: 'Order',
  prefix: 'Q.',
  type: 'left',
  multi: 'first',
}

test('an unset condition does what it always did on that widget', () => {
  // A blend's conditions always tested the joined rows; a multi-tab
  // widget's always reached only its own tab.
  assert.equal(defaultScope({ blend: BLEND }), SCOPE_WIDGET)
  assert.equal(defaultScope({ type: 'pipeline' }), SCOPE_TAB)
  assert.equal(defaultScope({}), SCOPE_TAB)
  assert.equal(scopeOf({}, { blend: BLEND }), SCOPE_WIDGET)
  assert.equal(scopeOf({}, { type: 'flow' }), SCOPE_TAB)
})

test('a saved choice wins, and nonsense is no choice', () => {
  assert.equal(scopeOf({ scope: 'tab' }, { blend: BLEND }), SCOPE_TAB)
  assert.equal(scopeOf({ scope: 'widget' }, { type: 'flow' }), SCOPE_WIDGET)
  assert.equal(scopeOf({ scope: 'everywhere' }, { blend: BLEND }), SCOPE_WIDGET)
})

test('the tabs a widget reads: its own first, never its rule or controls', () => {
  const pipeline = {
    type: 'pipeline',
    tab: 'Leads',
    stages: [{ tab: 'Leads' }, { tab: 'Quotes' }, { tab: 'Orders' }],
    rowConditions: [{ tab: 'Elsewhere', column: 'x' }],
    controls: [{ tab: 'AlsoElsewhere' }],
  }
  assert.deepEqual(widgetTabs(pipeline), ['Leads', 'Quotes', 'Orders'])
  assert.deepEqual(widgetTabs({ type: 'kpi', tab: 'A', secondaryTab: 'B' }), ['A', 'B'])
  assert.deepEqual(widgetTabs({ tab: 'A' }), ['A'])
})

test('the choice is only offered where it changes the answer', () => {
  assert.equal(offersScope({ type: 'chart', tab: 'A' }), false, 'one tab: one meaning')
  assert.equal(offersScope({ type: 'pivot', tab: 'A', blend: BLEND }), true)
  assert.equal(offersScope({ type: 'kpi', tab: 'A', secondaryTab: 'B' }), true)
  assert.equal(offersScope({ type: 'pipeline', tab: 'A', stages: [{ tab: 'A' }] }), false, 'a pipeline on one tab')
  // A widget drawn from ONE list of rows cannot reach its second tab, so
  // "whole widget" there would be a switch that does nothing.
  assert.equal(offersScope({ type: 'chart', tab: 'A', secondaryTab: 'B' }), false)
  assert.deepEqual(MULTI_TAB_TYPES, ['kpi', 'pipeline', 'flow', 'flipcard'])
})

// --- a blend ------------------------------------------------------------------

const orders = [{ Order: 'O1' }, { Order: 'O2' }]
const quotes = [
  { Order: 'O1', Status: 'Closed' },
  { Order: 'O1', Status: 'Open' },
  { Order: 'O2', Status: 'Closed' },
]
const LEFT = ['Order']
const RIGHT = ['Order', 'Status']

const blended = (cond) => ({ tab: 'Orders', blend: BLEND, rowConditions: [cond] })
const openQuote = { tab: 'Orders', column: 'Q.Status', operator: 'equals', value: 'Open' }

/** The widget's rows, exactly as the page assembles them. */
function draw(widget) {
  const { before, rest } = blendSplit(widget, LEFT, RIGHT)
  const right = narrowRows(quotes, before, widget.rowMatch)
  const joined = blendRows(orders, right, widget.blend, RIGHT)
  return applyRowConditions(joined, rest, widget.tab)
}

test('whole widget: an order whose joined quote is not open is dropped', () => {
  // "first" brings O1's FIRST quote across -- Closed -- so after the join
  // nothing is Open and the widget is empty. What it always did.
  const rows = draw(blended({ ...openQuote, scope: 'widget' }))
  assert.deepEqual(rows, [])
  assert.deepEqual(draw(blended(openQuote)), [], 'and an unset condition does the same')
})

test('only that tab: every order stays, and only open quotes are brought across', () => {
  const rows = draw(blended({ ...openQuote, scope: 'tab' }))
  assert.deepEqual(
    rows.map((r) => [r.Order, r['Q.Status']]),
    [
      ['O1', 'Open'],
      ['O2', ''],
    ]
  )
})

test('the split moves the condition to the second tab, under its own name', () => {
  const widget = blended({ ...openQuote, scope: 'tab' })
  const { before, rest } = blendSplit(widget, LEFT, RIGHT)
  assert.deepEqual(before, [{ ...openQuote, scope: 'tab', tab: 'src::Quotes', column: 'Status' }])
  assert.deepEqual(rest.rowConditions, [])
})

test('a column of this tab is not moved: before or after the join reads the same', () => {
  const widget = blended({ tab: 'Orders', column: 'Order', operator: 'equals', value: 'O1', scope: 'tab' })
  const { before, rest } = blendSplit(widget, LEFT, RIGHT)
  assert.deepEqual(before, [])
  assert.equal(rest, widget)
})

test('a column made BY the join has nothing to test before it', () => {
  // "Q.Match count" starts with the prefix but is not a column of Quotes.
  const widget = blended({ tab: 'Orders', column: 'Q.Match count', operator: 'greater_than', value: '0', scope: 'tab' })
  assert.deepEqual(blendSplit(widget, LEFT, RIGHT).before, [])
})

test('nothing moved means the very same widget, so cached answers survive', () => {
  const widget = blended({ ...openQuote, scope: 'widget' })
  assert.equal(blendSplit(widget, LEFT, RIGHT).rest, widget)
  const plain = { tab: 'A', rowConditions: [openQuote] }
  assert.equal(blendSplit(plain, LEFT, RIGHT).rest, plain)
})

// --- a widget that reads several tabs -----------------------------------------

const byTab = {
  Leads: [
    { Branch: 'Pune', Id: 1 },
    { Branch: 'Mumbai', Id: 2 },
  ],
  Quotes: [
    { Branch: 'Pune', Id: 3 },
    { Branch: 'Mumbai', Id: 4 },
  ],
  Stock: [{ Model: 'X' }],
}
const headers = { Leads: ['Branch', 'Id'], Quotes: ['Branch', 'Id'], Stock: ['Model'] }
const pune = (scope) => ({
  type: 'pipeline',
  tab: 'Leads',
  rowConditions: [{ tab: 'Leads', column: 'Branch', operator: 'equals', value: 'Pune', ...(scope ? { scope } : {}) }],
})

test('only that tab: the tab it names, and no other', () => {
  const out = applyRowConditionsByTab(byTab, pune('tab'), headers)
  assert.deepEqual(out.Leads.map((r) => r.Id), [1])
  assert.equal(out.Quotes, byTab.Quotes, 'untouched, the very same rows')
  assert.equal(out.Stock, byTab.Stock)
})

test('an unset condition on a multi-tab widget reaches only its own tab, as before', () => {
  const out = applyRowConditionsByTab(byTab, pune(), headers)
  assert.deepEqual(out.Leads.map((r) => r.Id), [1])
  assert.equal(out.Quotes, byTab.Quotes)
})

test('whole widget: every tab it reads that has the column', () => {
  const out = applyRowConditionsByTab(byTab, pune('widget'), headers)
  assert.deepEqual(out.Leads.map((r) => r.Id), [1])
  assert.deepEqual(out.Quotes.map((r) => r.Id), [3])
  // A tab with no Branch column cannot answer, so it is left alone rather
  // than emptied.
  assert.equal(out.Stock, byTab.Stock)
})

test('a condition on a column its tab lacks is dropped, not failed', () => {
  const widget = { type: 'kpi', tab: 'Stock', rowConditions: [{ tab: 'Stock', column: 'Branch', operator: 'equals', value: 'Pune' }] }
  const out = applyRowConditionsByTab(byTab, widget, headers)
  assert.equal(out, byTab, 'nothing applied, the very same map')
})

test('a condition can be written on any tab the widget reads', () => {
  const widget = {
    type: 'pipeline',
    tab: 'Leads',
    rowConditions: [{ tab: 'Quotes', column: 'Branch', operator: 'equals', value: 'Mumbai', scope: 'tab' }],
  }
  const out = applyRowConditionsByTab(byTab, widget, headers)
  assert.equal(out.Leads, byTab.Leads)
  assert.deepEqual(out.Quotes.map((r) => r.Id), [4])
})

test('ANY is applied within each tab', () => {
  const widget = {
    type: 'flow',
    tab: 'Leads',
    rowMatch: 'any',
    rowConditions: [
      { tab: 'Leads', column: 'Id', operator: 'equals', value: '1' },
      { tab: 'Leads', column: 'Id', operator: 'equals', value: '2' },
    ],
  }
  assert.deepEqual(applyRowConditionsByTab(byTab, widget, headers).Leads.map((r) => r.Id), [1, 2])
})

test('no rule, no work: the same map back', () => {
  assert.equal(applyRowConditionsByTab(byTab, { tab: 'Leads' }, headers), byTab)
})

test('a whole-widget condition written on another tab applies to this one too', () => {
  const owner = { rowConditions: [{ tab: 'Quotes', column: 'Branch', operator: 'equals', value: 'Pune', scope: 'widget' }] }
  assert.equal(usableConditions(owner, 'Leads', ['Branch']).length, 1)
  assert.equal(usableConditions(owner, 'Leads', ['Model']).length, 0, 'not where the column is missing')
  // "Only that tab" stays on its tab, exactly as before.
  const onlyThere = { rowConditions: [{ ...owner.rowConditions[0], scope: 'tab' }] }
  assert.equal(usableConditions(onlyThere, 'Leads', ['Branch']).length, 0)
})

// --- the wiring -------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('a blend narrows its second tab before the join, filtered and unfiltered alike', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes("const right = narrowRows(filtered[w.blend.ref] || [], before, match, dateOrder)"))
  assert.ok(dash.includes("narrowRows(scopedByRef[w.blend.ref]?.rows || [], before, match, dateOrder)"))
})

test('KPI, pipeline and flow are handed the map their rule has narrowed', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('applyRowConditionsByTab(mine, w, headersByLabel, dateOrder)'))
  // KPI takes the ruled map; pipeline and flow take it with their own
  // controls applied on top -- see `controlledTabsByWidget`.
  assert.ok(dash.includes('rowsByTab={ruledTabs?.rows || rowsByLabelFor(widget)}'), 'KPI')
  assert.equal(
    (dash.match(/rowsByTab=\{controlledTabs\?\.rows \|\| ruledTabs\?\.rows \|\| rowsByLabelFor\(widget\)\}/g) || []).length,
    2,
    'pipeline and flow'
  )
  assert.ok(dash.includes('applyWidgetControlsByTab(ruled?.rows || mine, w.controls, controlValues[w.id], opts)'))
})

test('the editor offers the choice per condition, and only where it matters', () => {
  const builder = read('pages/admin/ConditionBuilder.jsx')
  assert.ok(builder.includes('{scope && scope.applies(cond) && ('))
  assert.ok(builder.includes("{ value: 'widget', label: 'Whole widget' }"))
  assert.ok(builder.includes("onChange={(v) => setCondition(ci, { scope: v })}"))
  const panel = read('pages/admin/WidgetsPanel.jsx')
  assert.ok(panel.includes('offersScope(widget) ? {'))
  assert.ok(panel.includes('tabs={MULTI_TAB_TYPES.includes(widget.type) ? widgetTabs(widget) : [widget.tab]}'))
})
