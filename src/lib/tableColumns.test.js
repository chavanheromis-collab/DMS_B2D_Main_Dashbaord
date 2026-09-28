import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { chooseTableColumns, shownTableColumns } from './tableColumns.js'

const headers = ['Name', 'Date', 'Status', 'Phone', 'CALC Status', 'CALC Late']
const calculated = ['CALC Status', 'CALC Late']

test('no columns ticked: every column, calculated ones included', () => {
  assert.deepEqual(shownTableColumns({}, headers, calculated), headers)
})

test('columns ticked before a calculated column existed: it shows anyway, at the end', () => {
  // The Employee Master case: twelve columns chosen, CALC Status added later.
  const widget = { columns: ['Name', 'Status'] }
  assert.deepEqual(shownTableColumns(widget, headers, calculated), ['Name', 'Status', 'CALC Status', 'CALC Late'])
})

test('a calculated column left unticked on purpose stays hidden', () => {
  const widget = chooseTableColumns(['Name', 'Status', 'CALC Status'], headers)
  assert.deepEqual(shownTableColumns(widget, headers, calculated), ['Name', 'Status', 'CALC Status'])
  // ...and one added after THAT choice shows.
  const later = [...headers, 'CALC New']
  assert.deepEqual(shownTableColumns(widget, later, [...calculated, 'CALC New']), ['Name', 'Status', 'CALC Status', 'CALC New'])
})

test('a new SHEET column is not forced in -- only calculated ones', () => {
  const widget = { columns: ['Name'] }
  assert.deepEqual(shownTableColumns(widget, [...headers, 'Aadhaar'], []), ['Name'])
})

test('a ticked column the tab no longer has is dropped', () => {
  assert.deepEqual(shownTableColumns({ columns: ['Name', 'Gone'] }, headers, []), ['Name'])
})

test('the table and its editor both use it, and the editor records what was offered', () => {
  const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
  assert.ok(read('src/components/widgets/TableWidget.jsx').includes('shownTableColumns(widget, tabHeaders || [], calculatedColumns)'))
  const editor = read('src/pages/admin/WidgetsPanel.jsx')
  assert.ok(editor.includes('const selected = shownTableColumns(widget, cols, calculated)'))
  assert.ok(editor.includes('const choose = (next) => set(chooseTableColumns(next, cols))'))
  assert.ok(read('src/pages/Dashboard.jsx').includes('calculatedColumns={calculatedNamesFor(refByLabel[widget.tab])}'))
})
