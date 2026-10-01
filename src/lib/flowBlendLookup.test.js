import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { applyWidgetControlsByTab } from './widgetControls.js'
import { FILTER_COLUMN, FILTER_OPERATOR, buildNamedFilters, installNamedFilters } from './namedFilters.js'
import { buildFlow, flowLookupTabs } from './flow.js'

// ---------------------------------------------------------------------
// A flow's buttons leave the tab it is BLENDED with alone
// ---------------------------------------------------------------------
// The HERO "Hot Leads" flow: it reads Final, blended with Customers on NO.
// Its DSE button is the named condition "DSE calls", which reads Source and
// Scheduled For -- and Customers has both columns too. So pressing DSE used
// to narrow Customers by Customers' own Scheduled For, the join found
// nothing, and every row's details lost the blended columns.

const FINAL = 'Telecalller Report · Final'
const CUSTOMERS = 'Customers'

const rowsByTab = {
  [FINAL]: [
    { NO: '1', Source: 'WALK-IN', 'Scheduled For': '1ST FOLL', 'Final Remark': 'Hot' },
    { NO: '2', Source: 'WALK-IN', 'Scheduled For': '9 FOLL', 'Final Remark': 'Hot' },
  ],
  // The same enquiries in the customer master -- with ITS OWN follow-up
  // stage, which is not the call sheet's.
  [CUSTOMERS]: [
    { NO: '1', Source: 'WALK-IN', 'Scheduled For': '', 'Customer Name': 'Ravi' },
    { NO: '2', Source: 'WALK-IN', 'Scheduled For': '', 'Customer Name': 'Asha' },
  ],
}
const headersByTab = {
  [FINAL]: ['NO', 'Source', 'Scheduled For', 'Final Remark'],
  [CUSTOMERS]: ['NO', 'Source', 'Scheduled For', 'Customer Name'],
}

function install() {
  installNamedFilters(
    buildNamedFilters([
      {
        id: 'p',
        widgets: [
          {
            id: 'w_dse',
            title: 'Attempted BY DSE',
            tab: FINAL,
            conditions: [{ tab: FINAL, column: 'Scheduled For', operator: 'contains', value: '1ST FOLL' }],
            conditionsName: 'DSE calls',
          },
        ],
      },
    ])
  )
}

const dse = [
  {
    id: 'b_dse',
    kind: 'button',
    label: 'DSE',
    match: 'all',
    conditions: [{ tab: FINAL, column: FILTER_COLUMN, operator: FILTER_OPERATOR, value: 'w_dse:conditions' }],
  },
]

const flowWidget = {
  id: 'w_flow',
  type: 'flow',
  tab: FINAL,
  flow: {
    trees: [
      {
        id: 't0',
        tab: FINAL,
        blend: { enabled: true, ref: 'src_c::Customers', leftKey: 'NO', rightKey: 'NO', type: 'left', multi: 'first', prefix: 'Enq.', columns: [] },
        levels: [{ id: 'l1', kind: 'split', column: 'Final Remark' }],
      },
    ],
  },
}
// The flow as the page draws it: its blend target in label space.
const mapped = () => ({
  ...flowWidget,
  flow: { trees: [{ ...flowWidget.flow.trees[0], blend: { ...flowWidget.flow.trees[0].blend, ref: CUSTOMERS } }] },
})
const labelFor = (ref) => (ref === 'src_c::Customers' ? CUSTOMERS : ref)

test('the blended tab is a lookup, the tab the flow reads is not', () => {
  assert.deepEqual(flowLookupTabs(flowWidget, labelFor), [CUSTOMERS])
  // A tab a tree also READS is not a lookup: its buttons should narrow it.
  const both = { ...flowWidget, flow: { trees: [...flowWidget.flow.trees, { id: 't1', tab: CUSTOMERS, levels: [] }] } }
  assert.deepEqual(flowLookupTabs(both, labelFor), [])
})

test('before: the DSE button reached Customers and emptied it', () => {
  install()
  const out = applyWidgetControlsByTab(rowsByTab, dse, { b_dse: true }, { primaryTab: FINAL, headersByTab })
  assert.equal(out[CUSTOMERS].length, 0, 'what the fix is for')
})

test('now: the button narrows Final and leaves Customers whole', () => {
  install()
  const out = applyWidgetControlsByTab(rowsByTab, dse, { b_dse: true }, {
    primaryTab: FINAL,
    headersByTab,
    lookupTabs: flowLookupTabs(flowWidget, labelFor),
  })
  assert.deepEqual(out[FINAL].map((r) => r.NO), ['1'])
  assert.equal(out[CUSTOMERS], rowsByTab[CUSTOMERS], 'untouched -- the same rows')
})

test('so the pressed button keeps every row its blended details', () => {
  install()
  const out = applyWidgetControlsByTab(rowsByTab, dse, { b_dse: true }, {
    primaryTab: FINAL,
    headersByTab,
    lookupTabs: flowLookupTabs(flowWidget, labelFor),
  })
  const widget = mapped()
  const built = buildFlow({ widget, tree: widget.flow.trees[0], rowsByTab: out, headersByTab })
  const rows = built.root.rows
  assert.equal(rows.length, 1)
  const name = Object.keys(rows[0]).find((k) => k.endsWith('Customer Name'))
  assert.ok(name, 'the blended column is on the row')
  assert.equal(rows[0][name], 'Ravi')
})

test('a condition written ON the blended tab still applies there', () => {
  install()
  const onCustomers = [
    { id: 'b', kind: 'button', conditions: [{ tab: CUSTOMERS, column: 'Customer Name', operator: 'equals', value: 'Asha' }] },
  ]
  const out = applyWidgetControlsByTab(rowsByTab, onCustomers, { b: true }, {
    primaryTab: FINAL,
    headersByTab,
    lookupTabs: [CUSTOMERS],
  })
  assert.deepEqual(out[CUSTOMERS].map((r) => r.NO), ['2'])
})

test('the page passes each flow its lookup tabs', () => {
  const dash = fs.readFileSync(path.join(process.cwd(), 'src/pages/Dashboard.jsx'), 'utf8')
  assert.ok(dash.includes("const lookupTabs = w.type === 'flow' ? flowLookupTabs(w, labelFor) : []"))
  assert.ok(dash.includes('headersByTab: headersByLabel, lookupTabs }'))
})
