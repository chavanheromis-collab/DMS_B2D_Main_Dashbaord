import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  FILTER_COLUMN,
  FILTER_OPERATOR,
  buildNamedFilters,
  filterColumns,
  filterOptionsIn,
  filterWidgetOptions,
  installNamedFilters,
  missingColumns,
} from './namedFilters.js'
import { buttonConditionsFor, buttonTargets, testCondition } from './filterEngine.js'
import { applyWidgetControls } from './widgetControls.js'

// ---------------------------------------------------------------------
// A named filter, usable anywhere
// ---------------------------------------------------------------------
// A filter is asked of a row by column NAME, so one written on one tab works
// on another wherever the columns it reads exist. What went wrong was not the
// asking: it was that the pickers hid every other tab's filters, a page
// button could never carry one to another tab, and a filter that read a
// column the tab lacked matched nothing without a word said about why.

const LEADS = 'src_1::LEADS'
const QUOTES = 'src_1::QUOTES'
const REVIEWS = 'src_1::REVIEWS'

const pune = { tab: LEADS, column: 'Branch', operator: 'equals', value: 'Pune' }
const walkIn = { tab: LEADS, column: 'Source', operator: 'equals', value: 'WALK-IN' }
const uses = (tab, ref) => ({ tab, column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: ref })

const kpi = { id: 'w_pune', title: 'Pune', tab: LEADS, conditions: [pune], conditionsName: 'Pune only' }
const walkKpi = { id: 'w_walk', title: 'Walk-ins', tab: LEADS, conditions: [walkIn], conditionsName: 'Walk-ins' }
// A control button that is itself a named filter.
const table = {
  id: 'w_table',
  type: 'table',
  title: 'Leads table',
  tab: LEADS,
  controls: [{ id: 'c1', kind: 'button', label: 'Hot', match: 'all', conditions: [walkIn], conditionsName: 'Hot leads' }],
}

const registry = buildNamedFilters([{ id: 'p', name: 'Sales', widgets: [kpi, walkKpi, table] }])

const tabColumns = {
  [LEADS]: ['Branch', 'Source', 'DSE'],
  [QUOTES]: ['Branch', 'Amount'],
  [REVIEWS]: ['Rating'],
}

// --- the pickers --------------------------------------------------------------

test('the pickers still narrow to one tab unless asked for every tab', () => {
  assert.deepEqual(filterWidgetOptions(registry, { tab: QUOTES }), [])
  assert.equal(filterWidgetOptions(registry, { tab: LEADS }).length, 3)
})

test('asked for every tab, they offer the other tabs’ filters, this tab’s first', () => {
  const quote = { id: 'w_q', title: 'Quotes', tab: QUOTES, conditions: [{ tab: QUOTES, column: 'Amount', operator: 'gt', value: '1' }], conditionsName: 'Big' }
  const other = buildNamedFilters([{ id: 'p', name: 'Sales', widgets: [kpi, quote] }])

  const options = filterWidgetOptions(other, { tab: QUOTES, anyTab: true })
  assert.deepEqual(options.map((o) => [o.value, o.sameTab]), [['w_q', true], ['w_pune', false]])
  assert.equal(options[1].tab, LEADS, 'and says where it was written')
  assert.deepEqual(filterOptionsIn(other, 'w_pune', { tab: QUOTES }), [])
  assert.equal(filterOptionsIn(other, 'w_pune', { tab: QUOTES, anyTab: true }).length, 1)
})

test('a widget with filters on two tabs is “on this tab” if any of them is', () => {
  const two = buildNamedFilters([
    {
      id: 'p',
      widgets: [
        {
          id: 'w_two',
          title: 'Two',
          tab: LEADS,
          conditions: [pune],
          conditionsName: 'A',
          secondaryConditions: [{ tab: QUOTES, column: 'Amount', operator: 'gt', value: '1' }],
          secondaryConditionsName: 'B',
        },
      ],
    },
  ])
  const [option] = filterWidgetOptions(two, { tab: QUOTES, anyTab: true })
  assert.equal(option.sameTab, true)
})

// --- will it work here? -------------------------------------------------------

test('a filter’s columns are read out of its conditions, its formulas, and the filters it uses', () => {
  installNamedFilters(registry)
  assert.deepEqual(filterColumns(registry.byName.get('pune only')), ['Branch'])

  const formula = { tab: LEADS, column: '=formula', operator: 'formula', value: 'AND([Source] = "WALK-IN", [DSE] <> "")' }
  const nested = buildNamedFilters([
    {
      id: 'p',
      widgets: [
        kpi,
        {
          id: 'w_mix',
          title: 'Mix',
          tab: LEADS,
          conditions: [uses(LEADS, 'w_pune:conditions'), formula, { tab: LEADS, column: 'Model', operator: 'is_not_empty' }],
          conditionsName: 'Mix',
        },
      ],
    },
  ])
  installNamedFilters(nested)
  assert.deepEqual(filterColumns(nested.byName.get('mix')).sort(), ['Branch', 'DSE', 'Model', 'Source'])
})

test('a filter that names itself does not loop the column search', () => {
  const loop = buildNamedFilters([
    { id: 'p', widgets: [{ id: 'w_loop', title: 'Loop', tab: LEADS, conditions: [uses(LEADS, 'w_loop:conditions')], conditionsName: 'Loop' }] },
  ])
  installNamedFilters(loop)
  assert.deepEqual(filterColumns(loop.byName.get('loop')), [])
})

test('the columns a tab lacks are named, and an unknown tab is not accused', () => {
  installNamedFilters(registry)
  const filter = registry.byName.get('pune only')
  assert.deepEqual(missingColumns(filter, tabColumns[QUOTES]), [], 'Quotes has a Branch too')
  assert.deepEqual(missingColumns(filter, tabColumns[REVIEWS]), ['Branch'])
  assert.deepEqual(missingColumns(filter, []), [], 'no columns known is not evidence of none')
  assert.deepEqual(missingColumns(filter, undefined), [])
  assert.deepEqual(missingColumns(null, tabColumns[LEADS]), [])
})

test('a filter written on one tab really does answer for another tab’s rows', () => {
  installNamedFilters(registry)
  const cond = uses(QUOTES, 'w_pune:conditions')
  assert.equal(testCondition({ Branch: 'Pune', Amount: '10' }, cond), true)
  assert.equal(testCondition({ Branch: 'Nagpur', Amount: '10' }, cond), false)
  // ...and a tab without the column says no to every row -- which is what
  // the picker now warns about.
  assert.equal(testCondition({ Rating: '5' }, cond), false)
})

// --- page buttons -------------------------------------------------------------

test('a page button carries a named filter to every tab whose columns fit', () => {
  installNamedFilters(registry)
  const button = { kind: 'button', id: 'b1', reach: 'auto', match: 'all', conditions: [uses(LEADS, 'w_pune:conditions')] }

  // The tab it was written for, always.
  assert.equal(buttonConditionsFor(button, LEADS, tabColumns).length, 1)
  // A tab with the columns it reads.
  assert.equal(buttonConditionsFor(button, QUOTES, tabColumns).length, 1)
  assert.equal(buttonConditionsFor(button, QUOTES, tabColumns)[0].tab, QUOTES)
  // A tab without them is left alone -- silence, not an empty table.
  assert.deepEqual(buttonConditionsFor(button, REVIEWS, tabColumns), [])

  assert.deepEqual(buttonTargets(button, tabColumns).map((t) => t.tab).sort(), [LEADS, QUOTES].sort())
})

test('without a reach a named filter stays on the tab it names, as every condition does', () => {
  installNamedFilters(registry)
  const button = { kind: 'button', id: 'b1', match: 'all', conditions: [uses(LEADS, 'w_pune:conditions')] }
  assert.equal(buttonConditionsFor(button, QUOTES, tabColumns).length, 0)
  assert.deepEqual(buttonTargets(button, tabColumns).map((t) => t.tab), [LEADS])
})

test('a filter that is gone reaches nowhere new', () => {
  installNamedFilters(registry)
  const button = { kind: 'button', id: 'b1', reach: 'auto', conditions: [uses(LEADS, 'w_gone:conditions')] }
  assert.equal(buttonConditionsFor(button, QUOTES, tabColumns).length, 0)
})

// --- a control button is a filter too ------------------------------------------

test('a widget-control button, once named, is a filter anything can use', () => {
  installNamedFilters(registry)
  const named = registry.byName.get('hot leads')
  assert.ok(named, 'found under the control it lives on')
  assert.equal(named.ref, 'w_table:controls.c1.conditions')
  assert.equal(named.widgetTitle, 'Leads table')

  // Used by ANOTHER widget's control button...
  const other = [{ id: 'c9', kind: 'button', match: 'all', conditions: [uses(LEADS, named.ref)] }]
  const rows = [{ Source: 'WALK-IN' }, { Source: 'WEB' }]
  assert.equal(applyWidgetControls(rows, other, { c9: true }).length, 1)
  // ...and off, it narrows nothing.
  assert.equal(applyWidgetControls(rows, other, { c9: false }).length, 2)
})

// --- the editors ---------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) => fs.readFileSync(path.join(SRC, p), 'utf8').replace(/\s+/g, ' ')

test('the control editor can name a button’s conditions', () => {
  const editor = read('pages/admin/WidgetControlsEditor.jsx')
  assert.ok(editor.includes('name={control.conditionsName}'))
  assert.ok(editor.includes('onName={(conditionsName) => setControl({ conditionsName })}'))
})

test('the pickers say when a filter will not fit the tab it is used on', () => {
  const builder = read('pages/admin/ConditionBuilder.jsx')
  assert.ok(builder.includes('missingColumns(chosen, columns, registry)'))
  assert.ok(builder.includes('which this tab does not have'))
  const columns = read('pages/admin/ComputedColumns.jsx')
  assert.ok(columns.includes('filterWidgetOptions(registry, { tab, anyTab: true })'))
  assert.ok(columns.includes('needs ${missing.join'))
})
