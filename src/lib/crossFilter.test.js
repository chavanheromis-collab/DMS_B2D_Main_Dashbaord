// Clicking any widget narrows the rest of the page. Each test replays a
// widget's REAL click -- the object its component sends -- through the
// same engine the page runs, the way the page runs it.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { applyFilters } from './filterEngine.js'
import { crossFilterKind, isSameSelection, normalizeCrossFilter, selectionKey, widgetSubset } from './crossFilter.js'

const TAB = 'src_x::FUEL REQUESTS'
const OTHER = 'src_x::VEHICLES'
const rows = [
  { 'FUEL TYPE': 'PETROL', Status: 'Approved', 'Request For': 'Bike', City: 'Pune', 'Fuel NEEDED': '5' },
  { 'FUEL TYPE': 'DIESEL', Status: 'Approved', 'Request For': 'Truck', City: 'Pune', 'Fuel NEEDED': '40' },
  { 'FUEL TYPE': 'PETROL', Status: 'Pending', 'Request For': 'Car', City: 'Nashik', 'Fuel NEEDED': '12' },
  { 'FUEL TYPE': 'CNG', Status: 'Approved', 'Request For': 'Car', City: 'Satara', 'Fuel NEEDED': '8' },
]
const narrow = (cf, tab = TAB, list = rows) =>
  applyFilters(list, { tab, crossFilters: [normalizeCrossFilter(cf)] })

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

// --- the widgets that sent conditions without saying so ----------------------

// Exactly what each one sends (see the component named).
const clicks = {
  // InfographicWidgets.jsx -- pyramid, rings and process steps share it.
  pyramid: {
    id: 'pyramid_w1',
    label: 'Request For: Car',
    match: 'all',
    conditions: [{ tab: TAB, column: 'Request For', operator: 'equals', value: 'Car' }],
  },
  // DistributionWidgets.jsx
  boxplot: { id: 'boxplot_w', match: 'all', conditions: [{ tab: TAB, column: 'City', operator: 'equals', value: 'Pune' }] },
  sankey: { id: 'sankey_w', match: 'all', conditions: [{ tab: TAB, column: 'City', operator: 'equals', value: 'Nashik' }] },
  wordcloud: { id: 'wordcloud_w', match: 'all', conditions: [{ tab: TAB, column: 'Request For', operator: 'contains', value: 'ruck' }] },
  // MetricWidgets.jsx
  movers: { id: 'movers_w', match: 'all', conditions: [{ tab: TAB, column: 'City', operator: 'equals', value: 'Satara' }] },
  waffle: { id: 'waffle_w', match: 'all', conditions: [{ tab: TAB, column: 'FUEL TYPE', operator: 'equals', value: 'CNG' }] },
  // TimeWidgets.jsx
  cohort: { id: 'cohort_w', match: 'all', conditions: [{ tab: TAB, column: 'Status', operator: 'equals', value: 'Pending' }] },
}
const expected = { pyramid: 2, boxplot: 2, sankey: 1, wordcloud: 1, movers: 1, waffle: 1, cohort: 1 }

test('every widget that sent conditions without a kind now narrows the page', () => {
  for (const [name, cf] of Object.entries(clicks)) {
    assert.equal(cf.kind, undefined, `${name} is replayed as sent`)
    assert.equal(crossFilterKind(cf), 'conditions')
    assert.equal(narrow(cf).length, expected[name], name)
  }
})

test('the engine reads them right even if they skip the page', () => {
  // The last line of defence: straight into the engine, never normalised.
  const out = applyFilters(rows, { tab: TAB, crossFilters: [clicks.pyramid] })
  assert.equal(out.length, 2)
})

test('a click on one tab leaves another tab alone', () => {
  const vehicles = [{ Model: 'X' }, { Model: 'Y' }]
  assert.equal(narrow(clicks.pyramid, OTHER, vehicles).length, 2)
})

test('a condition with no tab takes the filter’s own', () => {
  const cf = normalizeCrossFilter({
    id: 'x',
    tab: TAB,
    conditions: [{ column: 'City', operator: 'equals', value: 'Pune' }],
  })
  assert.equal(cf.conditions[0].tab, TAB)
  assert.equal(narrow(cf).length, 2)
})

test('the shapes that already worked are untouched', () => {
  const value = { id: 'chart_w', kind: 'value', tab: TAB, column: 'City', value: 'Pune' }
  assert.equal(normalizeCrossFilter(value).kind, 'value')
  assert.equal(narrow(value).length, 2)
  assert.equal(crossFilterKind({ keys: ['a'] }), 'keys')
  assert.equal(normalizeCrossFilter(null), null)
})

// --- a KPI and a gauge ---------------------------------------------------------

// The Fuel System page's "Petrol in (ℓ)": a SUM, over its Conditions tab.
const petrol = {
  id: 'w_petrol',
  type: 'kpi',
  tab: TAB,
  aggregation: 'sum',
  column: 'Fuel NEEDED',
  rowConditions: [
    { tab: TAB, column: 'FUEL TYPE', operator: 'equals', value: 'PETROL' },
    { tab: TAB, column: 'Status', operator: 'equals', value: 'Approved' },
  ],
}

test('a card that says its rows on the Conditions tab is clickable, and narrows to them', () => {
  const subset = widgetSubset(petrol)
  assert.ok(subset, 'nothing to filter by -- the card was not clickable')
  const out = narrow({ id: 'kpi_w_petrol', kind: 'conditions', tab: TAB, ...subset })
  assert.deepEqual(out.map((r) => r['Request For']), ['Bike'])
})

test('a card with no rows of its own stays inert, as it always was', () => {
  assert.equal(widgetSubset({ type: 'kpi', tab: TAB, aggregation: 'sum', column: 'Fuel NEEDED' }), null)
  // Switched-off conditions are not a subset.
  assert.equal(widgetSubset({ tab: TAB, rowConditions: [{ tab: TAB, column: 'City', operator: 'equals', value: 'Pune', disabled: true }] }), null)
})

test('each set keeps its own any/all, and the row must pass every set', () => {
  const card = {
    tab: TAB,
    conditions: [{ tab: TAB, column: 'FUEL TYPE', operator: 'equals', value: 'PETROL' }],
    rowConditions: [
      { tab: TAB, column: 'City', operator: 'equals', value: 'Nashik' },
      { tab: TAB, column: 'City', operator: 'equals', value: 'Satara' },
    ],
    rowMatch: 'any',
  }
  const subset = widgetSubset(card)
  assert.equal(subset.groups.length, 2)
  // PETROL and (Nashik or Satara): only the Nashik petrol row.
  const out = narrow({ id: 'kpi_x', kind: 'conditions', tab: TAB, ...subset })
  assert.deepEqual(out.map((r) => r.City), ['Nashik'])
  // A single "any" set keeps it.
  assert.equal(widgetSubset({ tab: TAB, rowConditions: card.rowConditions, rowMatch: 'any' }).match, 'any')
})

test('a named filter or formula condition is not dropped from a click', () => {
  // The shape the condition builder writes: the text in `value`.
  const formula = { tab: TAB, column: '=formula', operator: 'formula', value: '[Fuel NEEDED] > 10' }
  const out = narrow({ id: 'k', kind: 'conditions', tab: TAB, conditions: [formula] })
  assert.deepEqual(out.map((r) => r['Fuel NEEDED']), ['40', '12'])
  // Even one that arrived without its placeholder column is kept -- the
  // card is clickable, and the click still narrows.
  const bare = { ...formula, column: '' }
  const subset = widgetSubset({ tab: TAB, rowConditions: [bare] })
  assert.ok(subset)
  assert.equal(narrow({ id: 'k', kind: 'conditions', tab: TAB, ...subset }).length, 2)
})

// --- clicking again, and clicking elsewhere --------------------------------------

test('a second cell of the same pivot moves the filter rather than clearing it', () => {
  const cell = (v) => ({
    id: 'pivot_w',
    kind: 'conditions',
    tab: TAB,
    conditions: [{ tab: TAB, column: 'City', operator: 'equals', value: v }],
  })
  assert.equal(isSameSelection(cell('Pune'), cell('Pune')), true, 'clicking the same cell turns it off')
  assert.equal(isSameSelection(cell('Pune'), cell('Nashik')), false, 'clicking another cell turned it off')
  // A value-carrying click is compared by its value, as before.
  const bar = (v) => ({ id: 'c', kind: 'value', tab: TAB, column: 'City', value: v })
  assert.equal(isSameSelection(bar('Pune'), bar('Pune')), true)
  assert.equal(isSameSelection(bar('Pune'), bar('Satara')), false)
  // A pipeline stage, which carries no value, still toggles.
  const stage = { id: 's', kind: 'conditions', tab: TAB, conditions: [{ tab: TAB, column: 'Status', operator: 'is_not_empty' }] }
  assert.equal(isSameSelection(stage, { ...stage }), true)
  assert.notEqual(selectionKey(cell('Pune')), selectionKey(cell('Nashik')))
})

// --- the page and the cards use all of it -------------------------------------------

test('every click is made complete on its way in', () => {
  const dash = read('../pages/Dashboard.jsx')
  assert.ok(dash.includes('function toggleCrossFilter(raw) {'))
  assert.ok(dash.includes('const cf = normalizeCrossFilter(raw)'))
  assert.ok(dash.includes('if (existing && isSameSelection(existing, cf)) {'))
  // The blended-widget translator reads `kind`, so it normalises first.
  assert.ok(dash.includes('return (raw) => {'))
})

test('the KPI and the gauge read the Conditions tab', () => {
  const kpi = read('../components/widgets/KpiWidget.jsx')
  const gauge = read('../components/widgets/AnalyticsWidgets.jsx')
  assert.ok(kpi.includes('const own = widgetSubset(widget)'))
  assert.ok(gauge.includes('const crossFilter = widgetSubset(widget)'))
  assert.ok(kpi.includes('...(crossFilter.groups ? { groups: crossFilter.groups } : null)'))
})
