// A widget's search box can look in every column, not only one.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  ANY_COLUMN,
  applyWidgetControls,
  applyWidgetControlsByTab,
  rowMatchesSearch,
  searchColumnLabel,
  searchColumnOptions,
} from './widgetControls.js'

const rows = [
  { Name: 'Ravi Patil', City: 'Pune', Model: 'Splendor', Amount: '72000', __row: 'pune-ravi' },
  { Name: 'Asha Kale', City: 'Nashik', Model: 'Glamour', Amount: '81000' },
  { Name: 'Ravi Shinde', City: 'Satara', Model: 'Xpulse', Amount: '140000' },
]
const search = (column) => [{ id: 's', kind: 'search', label: 'Search', column }]

test('any column finds the text wherever it is', () => {
  const found = (q) => applyWidgetControls(rows, search(ANY_COLUMN), { s: q }).map((r) => r.Name)
  assert.deepEqual(found('glamour'), ['Asha Kale'])
  assert.deepEqual(found('PUNE'), ['Ravi Patil'], 'case does not matter')
  assert.deepEqual(found('140000'), ['Ravi Shinde'], 'numbers are text too')
  assert.deepEqual(found('ravi'), ['Ravi Patil', 'Ravi Shinde'])
})

test('several words must all be in the row, in any columns', () => {
  const found = (q) => applyWidgetControls(rows, search(ANY_COLUMN), { s: q }).map((r) => r.Name)
  assert.deepEqual(found('ravi satara'), ['Ravi Shinde'])
  assert.deepEqual(found('  ravi   pune '), ['Ravi Patil'])
  assert.deepEqual(found('asha pune'), [])
})

test('a word cannot match across two cells, and bookkeeping is not searched', () => {
  // "patilpune" would only match if the cells were run together.
  assert.equal(rowMatchesSearch(rows[0], ANY_COLUMN, 'patilpune'), false)
  assert.equal(rowMatchesSearch(rows[0], ANY_COLUMN, 'pune-ravi'), false)
})

test('one column still means that column, exactly as before', () => {
  const found = (q) => applyWidgetControls(rows, search('City'), { s: q }).map((r) => r.Name)
  assert.deepEqual(found('ravi'), [])
  assert.deepEqual(found('sat'), ['Ravi Shinde'])
  // A phrase in one column is still a phrase.
  assert.equal(rowMatchesSearch({ N: 'ravi patil' }, 'N', 'ravi patil'), true)
  assert.equal(rowMatchesSearch({ N: 'patil ravi' }, 'N', 'ravi patil'), false)
})

test('an empty box narrows nothing', () => {
  assert.equal(applyWidgetControls(rows, search(ANY_COLUMN), { s: '   ' }).length, 3)
  assert.equal(rowMatchesSearch(rows[0], ANY_COLUMN, ''), true)
})

test('a flow searches its own tab in every column', () => {
  const out = applyWidgetControlsByTab({ Leads: rows, Other: rows }, search(ANY_COLUMN), { s: 'nashik' }, { primaryTab: 'Leads' })
  assert.deepEqual(out.Leads.map((r) => r.Name), ['Asha Kale'])
})

test('the editor offers it first, and starts a new search box on it', () => {
  assert.equal(searchColumnOptions(['City'])[0].value, ANY_COLUMN)
  assert.equal(searchColumnOptions(['City'])[1], 'City')
  assert.equal(searchColumnLabel(ANY_COLUMN), 'Any column')
  const editor = fs.readFileSync(new URL('../pages/admin/WidgetControlsEditor.jsx', import.meta.url), 'utf8')
  assert.ok(editor.includes("options={control.kind === 'search' ? searchColumnOptions(cols) : cols}"))
  assert.ok(editor.includes("Object.assign(base, { label: 'Search', column: ANY_COLUMN })"))
})
