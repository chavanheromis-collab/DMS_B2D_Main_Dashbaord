import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { canList, hasValue, joinValues, splitValues, summarise, toggleValue, visibleOptions } from './multiValue.js'
import { testCondition } from './filterEngine.js'

test('a comma string becomes a clean list, and back', () => {
  assert.deepEqual(splitValues('Pune, Nashik ,pune,, '), ['Pune', 'Nashik'])
  assert.equal(joinValues(['Pune', ' Nashik', 'pune']), 'Pune, Nashik')
  assert.deepEqual(splitValues(''), [])
})

test('what the picker saves is exactly what "is one of" matches', () => {
  const value = joinValues(toggleValue(toggleValue([], 'Pune'), 'Nashik'))
  const cond = { column: 'Branch', operator: 'one_of', value }
  assert.equal(testCondition({ Branch: 'nashik' }, cond), true)
  assert.equal(testCondition({ Branch: 'Delhi' }, cond), false)
  assert.equal(testCondition({ Branch: 'Delhi' }, { ...cond, operator: 'none_of' }), true)
})

test('ticking and unticking ignore case, as the engine does', () => {
  assert.deepEqual(toggleValue(['Pune'], 'PUNE'), [])
  assert.deepEqual(toggleValue(['Pune'], 'Delhi'), ['Pune', 'Delhi'])
  assert.equal(hasValue(['Pune'], ' pune '), true)
})

test('a value with a comma cannot go in a comma list', () => {
  assert.equal(canList('SPLENDOR PLUS, BLACK'), false)
  assert.equal(canList('SPLENDOR PLUS'), true)
})

test('ticked values first -- even ones the column no longer has -- then matches, capped', () => {
  const { shown, more } = visibleOptions(['A', 'B', 'C', 'D'], ['C', 'Old'], '', 2)
  assert.deepEqual(shown, ['C', 'Old', 'A', 'B'])
  assert.equal(more, 1)
  assert.deepEqual(visibleOptions(['Apple', 'Banana'], [], 'an').shown, ['Banana'])
})

test('the closed box says what is chosen', () => {
  assert.equal(summarise(['Pune', 'Nashik', 'Delhi', 'Goa']), 'Pune, Nashik +2')
  assert.equal(summarise([]), '')
})

test('used wherever a list of values is picked', () => {
  const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
  const builder = read('src/pages/admin/ConditionBuilder.jsx')
  assert.ok(builder.includes("const LIST_OPERATORS = new Set(['one_of', 'none_of'])"))
  assert.ok(builder.includes('onChange={(list) => onChange({ value: joinValues(list) })}'))
  assert.ok(read('src/pages/admin/ControlsPanel.jsx').includes('onChange={(listed) => onChange(joinValues(listed))}'))
  const rows = read('src/pages/admin/RowAccessPanel.jsx')
  assert.ok(rows.includes("allToken={{ value: ALL_VALUES, label: 'Every value' }}"))
  assert.ok(rows.includes('onChange={(list) => setRule(i, { columns: list })}'))
  const picker = read('src/components/MultiValuePicker.jsx')
  assert.ok(picker.includes('createPortal(') && picker.includes('fixed z-[9990]'), 'floats above the page')
})
