import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { applyWidgetControlsByTab } from './widgetControls.js'
import { FILTER_COLUMN, FILTER_OPERATOR, buildNamedFilters, installNamedFilters } from './namedFilters.js'

// ---------------------------------------------------------------------
// A Flow's own controls, narrowing the tabs it actually reads
// ---------------------------------------------------------------------
// Every other widget is handed ONE array of rows, already narrowed by its
// own controls before it ever sees them. A Flow is handed a MAP of every
// tab it might hop to, because it does not know in advance which of them a
// reader will open -- and that map went to it completely raw: the control
// bar drew above the card, toggled, and narrowed nothing. This is the fix,
// tested on its own before trusting Dashboard.jsx's wiring of it.

const LEADS = 'Leads'
const QUOTES = 'Quotes'
const REVIEWS = 'Reviews'

const rowsByTab = {
  [LEADS]: [
    { Source: 'WALK-IN', Branch: 'Pune' },
    { Source: 'WEB', Branch: 'Pune' },
    { Source: 'WALK-IN', Branch: 'Nashik' },
  ],
  [QUOTES]: [
    { Branch: 'Pune', Amount: '10' },
    { Branch: 'Nashik', Amount: '20' },
  ],
  [REVIEWS]: [{ Rating: '5' }, { Rating: '2' }],
}

const headersByTab = {
  [LEADS]: ['Source', 'Branch'],
  [QUOTES]: ['Branch', 'Amount'],
  [REVIEWS]: ['Rating'],
}

// --- a column control only ever means the widget's own tab -----------------

test('a select control narrows only the primary tab, untouched elsewhere', () => {
  const controls = [{ id: 'c1', kind: 'select', column: 'Source' }]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: 'WALK-IN' }, { primaryTab: LEADS, headersByTab })

  assert.equal(out[LEADS].length, 2)
  assert.ok(out[LEADS].every((r) => r.Source === 'WALK-IN'))
  // Untouched, and the SAME array -- no wasted copy of a tab nothing said
  // anything about.
  assert.equal(out[QUOTES], rowsByTab[QUOTES])
  assert.equal(out[REVIEWS], rowsByTab[REVIEWS])
})

test('inactive controls change nothing, and the map comes back as a copy', () => {
  const controls = [{ id: 'c1', kind: 'select', column: 'Source' }]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: '' }, { primaryTab: LEADS, headersByTab })
  assert.deepEqual(out, rowsByTab)
  assert.notEqual(out, rowsByTab, 'a fresh object, so the caller can hand it to a child without aliasing')
})

// --- a button's plain conditions stay on the tabs they name -----------------

test('a plain condition on a button narrows the tab it names, and nowhere it does not', () => {
  const controls = [
    {
      id: 'c1',
      kind: 'button',
      match: 'all',
      conditions: [{ tab: LEADS, column: 'Branch', operator: 'equals', value: 'Pune' }],
    },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: true }, { primaryTab: LEADS, headersByTab })

  assert.equal(out[LEADS].length, 2)
  assert.ok(out[LEADS].every((r) => r.Branch === 'Pune'))
  // Quotes also has a Branch column, but the condition never named it --
  // a shared column name is not, on its own, a reason to spread.
  assert.equal(out[QUOTES], rowsByTab[QUOTES])
})

test('a condition with no tab at all applies wherever it is asked, same as usableConditions', () => {
  const controls = [
    { id: 'c1', kind: 'button', match: 'all', conditions: [{ column: 'Branch', operator: 'equals', value: 'Pune' }] },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: true }, { primaryTab: LEADS, headersByTab })
  assert.equal(out[LEADS].length, 2)
  assert.equal(out[QUOTES].length, 1)
  // Reviews has no Branch column, so every row fails the condition -- left
  // with nothing, not left alone, because the condition DID name this tab
  // (by naming none in particular).
  assert.equal(out[REVIEWS].length, 0)
})

// --- a named filter reaches every tab whose columns it can read ------------

test('a named filter carried by a button narrows every tab that has its columns', () => {
  const registry = buildNamedFilters([
    {
      id: 'p',
      widgets: [
        {
          id: 'w_pune',
          title: 'Pune',
          tab: LEADS,
          conditions: [{ tab: LEADS, column: 'Branch', operator: 'equals', value: 'Pune' }],
          conditionsName: 'Pune only',
        },
      ],
    },
  ])
  installNamedFilters(registry)

  const controls = [
    {
      id: 'c1',
      kind: 'button',
      label: 'Pune',
      match: 'all',
      conditions: [{ tab: LEADS, column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: 'w_pune:conditions' }],
    },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: true }, { primaryTab: LEADS, headersByTab })

  // The tab it was written on.
  assert.equal(out[LEADS].length, 2)
  assert.ok(out[LEADS].every((r) => r.Branch === 'Pune'))
  // Quotes has Branch too, so the filter reaches it -- this is the whole
  // point of a filter answering by column NAME rather than by tab.
  assert.equal(out[QUOTES].length, 1)
  assert.equal(out[QUOTES][0].Branch, 'Pune')
  // Reviews has no Branch, so the filter says nothing about it -- silence,
  // not an empty tab.
  assert.equal(out[REVIEWS], rowsByTab[REVIEWS])
})

test('several button controls narrow together, AND, exactly as one widget’s controls always have', () => {
  const registry = buildNamedFilters([
    {
      id: 'p',
      widgets: [
        {
          id: 'w_pune',
          title: 'Pune',
          tab: LEADS,
          conditions: [{ tab: LEADS, column: 'Branch', operator: 'equals', value: 'Pune' }],
          conditionsName: 'Pune only',
        },
      ],
    },
  ])
  installNamedFilters(registry)

  const controls = [
    {
      id: 'c1',
      kind: 'button',
      match: 'all',
      conditions: [{ tab: LEADS, column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: 'w_pune:conditions' }],
    },
    { id: 'c2', kind: 'button', match: 'all', conditions: [{ tab: LEADS, column: 'Source', operator: 'equals', value: 'WALK-IN' }] },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: true, c2: true }, { primaryTab: LEADS, headersByTab })

  assert.equal(out[LEADS].length, 1)
  assert.equal(out[LEADS][0].Source, 'WALK-IN')
  // The Source condition names only LEADS, so Quotes is narrowed by the
  // named filter alone.
  assert.equal(out[QUOTES].length, 1)
})

test('a filter that no longer exists reaches nowhere, on any tab', () => {
  installNamedFilters(buildNamedFilters([]))
  const controls = [
    {
      id: 'c1',
      kind: 'button',
      match: 'all',
      conditions: [{ tab: LEADS, column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: 'w_gone:conditions' }],
    },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: true }, { primaryTab: LEADS, headersByTab })
  // Every row on LEADS fails the (unresolvable) condition -- the tab it
  // named is still narrowed to nothing, which is the existing "fails
  // closed" rule for a broken named filter.
  assert.equal(out[LEADS].length, 0)
  // It never claimed to reach Quotes in the first place.
  assert.equal(out[QUOTES], rowsByTab[QUOTES])
})

// --- column controls and button controls combine ---------------------------

test('a column control and a named-filter button work together across tabs', () => {
  const registry = buildNamedFilters([
    {
      id: 'p',
      widgets: [
        {
          id: 'w_pune',
          title: 'Pune',
          tab: LEADS,
          conditions: [{ tab: LEADS, column: 'Branch', operator: 'equals', value: 'Pune' }],
          conditionsName: 'Pune only',
        },
      ],
    },
  ])
  installNamedFilters(registry)

  const controls = [
    { id: 'c1', kind: 'select', column: 'Source' },
    {
      id: 'c2',
      kind: 'button',
      match: 'all',
      conditions: [{ tab: LEADS, column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: 'w_pune:conditions' }],
    },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, controls, { c1: 'WALK-IN', c2: true }, { primaryTab: LEADS, headersByTab })

  assert.equal(out[LEADS].length, 1)
  assert.equal(out[LEADS][0].Source, 'WALK-IN')
  // The select control is LEADS-only; Quotes only sees the named filter.
  assert.equal(out[QUOTES].length, 1)
})

// --- the wiring --------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs.readFileSync(path.join(SRC, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ').replace(/\s+/g, ' ')

test('the Flow widget is handed its own controls, narrowed per tab, not the raw map', () => {
  const dash = read('pages/Dashboard.jsx')
  // Over the map its own rule has already narrowed -- see
  // `applyRowConditionsByTab` -- or the page's map when it has none.
  // Worked out ONCE per change rather than inline while drawing -- inline,
  // every render of the page re-filtered every tab and rebuilt the flow.
  // Pipelines go through the same step: their controls used to do nothing.
  assert.ok(dash.includes("if ((w.type !== 'pipeline' && w.type !== 'flow') || !(w.controls || []).length) continue"))
  assert.ok(dash.includes('applyWidgetControlsByTab(ruled?.rows || rowsByLabel, w.controls, controlValues[w.id], opts)'))
  assert.ok(dash.includes('applyWidgetControlsByTab(ruled?.raw || rawRowsByLabel, w.controls, controlValues[w.id], opts)'))
  // Scoped to the widget's own tab and headers, and falling back to the
  // plain maps when it has no controls at all.
  // ...and a flow's blend targets left whole -- see flowBlendLookup.test.js.
  assert.ok(dash.includes('const opts = { dateOrder, primaryTab: w.tab, headersByTab: headersByLabel, lookupTabs }'))
  assert.ok(dash.includes('rawRowsByTab={controlledTabs?.raw || ruledTabs?.raw || rawRowsByLabel}'))
  assert.equal(/applyWidgetControlsByTab\(ruledTabs/.test(dash), false, 'no longer applied inline while drawing')
})
