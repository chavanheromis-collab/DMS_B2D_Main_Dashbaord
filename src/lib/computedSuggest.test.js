import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { applySuggestion, suggestionsAt } from './conditionFormula.js'

// ---------------------------------------------------------------------
// Suggestions in the calculated-column formula box
// ---------------------------------------------------------------------
// The same help the condition box gives -- the next column, the next
// function, the parts of the function being written -- for a formula that
// makes a VALUE. One engine for both, so they cannot disagree.

const COLUMNS = ['Amount', 'Total Amount', 'Order Date', 'Status']
const labels = (s) => s.items.map((i) => i.label)

test('after "[" it offers the tab columns, matched as you type', () => {
  const s = suggestionsAt('[Am', 3, COLUMNS)
  assert.equal(labels(s)[0], 'Amount', 'starts-with first')
  assert.ok(labels(s).includes('Total Amount'), 'then contains')
})

test('taking a column writes it bracketed, and closes an open bracket', () => {
  const s = suggestionsAt('[Am', 3, COLUMNS)
  const { text, cursor } = applySuggestion('[Am', s.items[0], s)
  assert.equal(text, '[Amount]')
  assert.equal(cursor, text.length)
})

test('a calculated column is offered whole-table functions; a condition is not', () => {
  // "Share of the total" is one of the commonest calculated columns, and
  // a condition cannot use TOTAL() at all.
  assert.ok(labels(suggestionsAt('TOT', 3, COLUMNS, { aggregates: true })).includes('TOTAL()'))
  assert.equal(labels(suggestionsAt('TOT', 3, COLUMNS)).includes('TOTAL()'), false)
})

test('ordinary functions are offered either way', () => {
  assert.ok(labels(suggestionsAt('ROU', 3, COLUMNS, { aggregates: true })).some((l) => l.startsWith('ROUND')))
})

test('inside a call it says which part is being written', () => {
  const s = suggestionsAt('IF([Amount] > 0, ', 17, COLUMNS, { aggregates: true })
  assert.equal(s.signature.name, 'IF')
  assert.equal(s.signature.argIndex, 1, 'the "then" part')
})

test('nothing is offered inside quoted text', () => {
  assert.deepEqual(suggestionsAt('"Tot', 4, COLUMNS, { aggregates: true }).items, [])
})

// --- the wiring -------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the calculated-column formula box suggests, with other calculated columns offered too', () => {
  const panel = read('pages/admin/ComputedColumns.jsx')
  assert.ok(panel.includes('<FormulaSuggestBox'))
  assert.ok(panel.includes('columns={[...headers, ...defs.filter((d) => d.id !== def.id && d.name).map((d) => d.name)]}'))
  assert.ok(panel.includes('aggregates'))
})

test('the box buffers typing and uses the one suggestion engine', () => {
  const box = read('pages/admin/FormulaSuggestBox.jsx')
  assert.ok(box.includes('useTypingBuffer(value || \'\', onChange)'))
  assert.ok(box.includes('suggestionsAt(text, cursor ?? text.length, columns, { aggregates })'))
  // Keyboard: arrows choose, Enter or Tab inserts, Esc closes.
  for (const key of ["'ArrowDown'", "'ArrowUp'", "'Enter'", "'Tab'", "'Escape'"]) assert.ok(box.includes(key), key)
})
