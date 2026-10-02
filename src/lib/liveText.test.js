// Live numbers inside a widget's title, a control's label, a button's name.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  checkLiveText,
  compileLiveText,
  formatLive,
  hasLiveText,
  renderLiveText,
  withLiveLabels,
  withLiveTitle,
} from './liveText.js'

const rows = [
  { Status: 'Pending', Amount: '1200000', Branch: 'Pune', Date: '05/09/2026', Model: 'Splendor' },
  { Status: 'Done', Amount: '300000', Branch: 'Nashik', Date: '12/09/2026', Model: 'Glamour' },
  { Status: 'Pending', Amount: '50', Branch: 'Pune', Date: '', Model: 'Splendor' },
]
const all = [...rows, { Status: 'Done', Amount: '1', Branch: 'Satara', Model: 'Xpulse' }]
const r = (text, extra = {}) => renderLiveText(text, { rows, allRows: all, ...extra })

test('plain text is untouched, and costs nothing', () => {
  assert.equal(hasLiveText('Sales by branch'), false)
  assert.equal(r('Sales by branch'), 'Sales by branch')
  assert.equal(renderLiveText(undefined), undefined)
  assert.equal(renderLiveText(''), '')
})

test('counts', () => {
  assert.equal(r('Leads ({COUNT()})'), 'Leads (3)')
  assert.equal(r('Pending ({COUNTIF([Status] = "Pending")})'), 'Pending (2)')
  assert.equal(r('With a date: {COUNT([Date])}'), 'With a date: 2')
  assert.equal(r('No date: {COUNTBLANK([Date])}'), 'No date: 1')
  assert.equal(r('Branches ({DISTINCT([Branch])})'), 'Branches (2)')
  assert.equal(r('{PERCENT([Status] = "Done") | 0}% done'), '33% done')
})

test('measures, with formats', () => {
  assert.equal(r('Sales {SUM([Amount]) | lakh}'), 'Sales ₹15 L')
  assert.equal(r('{SUMIF([Amount], [Branch] = "Pune")}'), '12,00,050')
  assert.equal(r('{AVG([Amount]) | 0}'), '5,00,017')
  assert.equal(r('{MAXOF([Amount]) | compact}'), formatLive(1200000, 'compact'))
  assert.equal(r('{MEDIAN([Amount])}'), '3,00,000')
  assert.equal(r('{ROUND(AVG([Amount]) / 1000, 1)}k'), '500k')
})

test('values and dates', () => {
  assert.equal(r('Best seller: {TOPVALUE([Model])}'), 'Best seller: Splendor')
  assert.equal(r('Updated {LATEST([Date])}'), 'Updated 12 Sep 2026')
  assert.equal(r('Since {EARLIEST([Date])}'), 'Since 5 Sep 2026')
  assert.equal(r('{FIRSTVALUE([Branch]) | upper}'), 'PUNE')
})

test('a measure inside a row test is measured first', () => {
  // Rows above the average amount.
  assert.equal(r('{COUNTIF([Amount] > AVG([Amount]))}'), '1')
})

test('which rows: before the filters, another tab, a control, a button', () => {
  assert.equal(r('{COUNT()} of {UNFILTERED(COUNT())}'), '3 of 4')
  const rowsByTab = { 'Sheet · Customers': all }
  assert.equal(r('Customers {TAB("Customers", COUNT())}', { rowsByTab }), 'Customers 4')
  assert.equal(r('{TAB("Nope", COUNT())}', { rowsByTab }), '—')
  assert.equal(r('Branch · {VALUE()}', { value: ['Pune', 'Nashik'] }), 'Branch · Pune, Nashik')
  assert.equal(r('Branch · {VALUE()}', { value: '' }), 'Branch · —')
  assert.equal(r('Overdue ({MATCHING()})', { matching: [rows[0]] }), 'Overdue (1)')
})

test('braces can be written, and a broken formula never shows a viewer the formula', () => {
  assert.equal(r('{{ literal }} {COUNT()}'), '{ literal } 3')
  assert.equal(r('bad {SUMM([x])}'), 'bad —')
  assert.equal(r('unclosed {COUNT('), 'unclosed —')
  assert.equal(r('{"a|b" & "c"}'), 'a|bc', 'a bar inside text is not a format')
})

test('the editor is told exactly what is wrong', () => {
  const problems = checkLiveText('x {SUM([Amt]) | lakhz} {COUNT(}', ['Amount'])
  assert.equal(problems.length, 3)
  assert.match(problems[0], /no column “Amt”/)
  assert.match(problems[1], /not a format/)
  assert.match(problems[2], /ends too early/)
  assert.deepEqual(checkLiveText('Pending ({COUNTIF([Status] = "Pending")})', ['Status']), [])
  // Another tab's columns cannot be checked here, so they are not flagged.
  assert.deepEqual(checkLiveText('{TAB("Leads", COUNT([Anything]))}', ['Status']), [])
})

test('parsed once, answered once per set of rows', () => {
  const text = 'Pending ({COUNTIF([Status] = "Pending")})'
  assert.equal(compileLiveText(text), compileLiveText(text), 'parsed again')
  // 40,000 rows, five live labels, rendered twenty times: the first pass
  // works it out, the rest are lookups.
  const big = Array.from({ length: 40000 }, (_, i) => ({ Status: i % 3 ? 'Done' : 'Pending', Amount: String(i), Branch: `B${i % 50}` }))
  const labels = [
    'Pending ({COUNTIF([Status] = "Pending")})',
    'Sales {SUM([Amount]) | lakh}',
    'Branches ({DISTINCT([Branch])})',
    '{PERCENT([Status] = "Done") | 0}% done',
    '{COUNT()} of {UNFILTERED(COUNT())}',
  ]
  const t0 = performance.now()
  for (const l of labels) renderLiveText(l, { rows: big })
  const first = performance.now() - t0
  const t1 = performance.now()
  for (let i = 0; i < 20; i++) for (const l of labels) renderLiveText(l, { rows: big })
  const repeat = performance.now() - t1
  assert.ok(first < 1500, `first pass ${first.toFixed(0)}ms`)
  assert.ok(repeat < 20, `twenty re-renders ${repeat.toFixed(1)}ms -- not cached`)
  assert.equal(renderLiveText(labels[0], { rows: big }), 'Pending (13,334)')
})

test('a widget keeps its stored title as the template', () => {
  const w = { id: 'w', title: 'Leads ({COUNT()})' }
  const shown = withLiveTitle(w, { rows })
  assert.equal(shown.title, 'Leads (3)')
  assert.equal(shown.titleTemplate, 'Leads ({COUNT()})')
  const plain = { id: 'p', title: 'Leads' }
  assert.equal(withLiveTitle(plain, { rows }), plain)
})

test('controls and buttons: their own rows, their value, the rows a button selects', () => {
  const controls = [
    { id: 'b', kind: 'button', label: 'Pending ({MATCHING()})', conditions: [{ tab: 'T', column: 'Status', operator: 'equals', value: 'Pending' }] },
    { id: 's', kind: 'select', tab: 'T', column: 'Branch', label: 'Branch · {VALUE()}' },
    { id: 'p', kind: 'select', tab: 'T', column: 'Model', label: 'Model' },
  ]
  const out = withLiveLabels(controls, { rowsFor: () => rows, valueFor: (c) => (c.id === 's' ? 'Pune' : undefined) })
  assert.equal(out[0].label, 'Pending (2)')
  assert.equal(out[0].labelTemplate, 'Pending ({MATCHING()})')
  assert.equal(out[1].label, 'Branch · Pune')
  assert.equal(out[2], controls[2], 'a plain label is the same object')
  const none = [controls[2]]
  assert.equal(withLiveLabels(none, {}), none, 'no live label: the same array back')
})

test('the page and the editors use it', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  assert.ok(dash.includes('widget: liveWidget,'))
  assert.ok(dash.includes('controls={liveControls}'))
  // Not while arranging: the bar is edited in place, and must show the formula.
  assert.ok(dash.includes('arranging\n        ? shownControls') || dash.includes('arranging\r\n        ? shownControls'))
  assert.ok(read('../pages/admin/WidgetsPanel.jsx').includes('<LiveTextField'))
  assert.ok(read('../pages/admin/ControlsPanel.jsx').includes('<LiveTextField'))
  assert.ok(read('../pages/admin/WidgetControlsEditor.jsx').includes('<LiveTextField'))
})
