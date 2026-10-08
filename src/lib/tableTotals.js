// ---------------------------------------------------------------------
// A totals row under a table
// ---------------------------------------------------------------------
// A table of bookings answers "which ones"; the line under it answers "how
// much, altogether" -- the question asked of nearly every table, which
// until now meant exporting it to a spreadsheet to add up a column.
//
// Over EVERY row the filters have left, not just the page on screen: a
// total of the 25 rows that happen to be visible is a number of nothing.
//
// Per column (`widget.columnTotals = { column: kind }`), or worked out:
// a column that holds numbers is summed; one that holds numbers which are
// really codes -- an ID, a phone number, a VIN, a year -- is not, because
// adding up phone numbers is a figure nobody wants on the screen.
//
// Pure.

import { toNumber } from './dataUtils.js'

export const TOTAL_KINDS = [
  { value: 'auto', label: 'Automatic' },
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Smallest' },
  { value: 'max', label: 'Largest' },
  { value: 'count', label: 'Filled cells' },
  { value: 'distinct', label: 'Different values' },
  { value: 'none', label: 'Nothing' },
]

/** A column whose numbers are names, not amounts. */
const CODE_LIKE = /(^|[^a-z])(id|no|num|number|code|phone|mobile|mob|contact|pin|pincode|zip|vin|chassis|engine|year|yr|sr|serial|sl|invoice|order|ref|reg|registration)([^a-z]|$)|#/i

/** Does this column hold amounts -- mostly numbers, and not codes? */
export function isAmountColumn(column, rows, sample = 200) {
  if (CODE_LIKE.test(String(column))) return false
  let filled = 0
  let numeric = 0
  for (const row of (rows || []).slice(0, sample)) {
    const v = row?.[column]
    if (v === null || v === undefined || String(v).trim() === '') continue
    filled += 1
    if (toNumber(v) !== null) numeric += 1
  }
  return filled > 0 && numeric / filled >= 0.8
}

/** What each column's total is: `{ column: { kind, value } }`, for columns that have one. */
export function tableTotals(rows, columns, overrides = {}) {
  const out = {}
  const list = rows || []
  for (const column of columns || []) {
    let kind = overrides?.[column] || 'auto'
    if (kind === 'auto') kind = isAmountColumn(column, list) ? 'sum' : 'none'
    if (kind === 'none') continue
    let value = null
    if (kind === 'count') value = list.filter((r) => String(r?.[column] ?? '').trim() !== '').length
    else if (kind === 'distinct') {
      value = new Set(list.map((r) => String(r?.[column] ?? '').trim().toLowerCase()).filter(Boolean)).size
    } else {
      const ns = list.map((r) => toNumber(r?.[column])).filter((n) => n !== null)
      if (kind === 'sum') value = ns.reduce((s, n) => s + n, 0)
      else if (!ns.length) value = null
      else if (kind === 'avg') value = ns.reduce((s, n) => s + n, 0) / ns.length
      else if (kind === 'min') value = Math.min(...ns)
      else if (kind === 'max') value = Math.max(...ns)
    }
    out[column] = { kind, value }
  }
  return out
}

/** A total, written: grouped the Indian way, two places at most. */
export function formatTotal(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

/** The word in front of a non-sum total, so "avg 1,200" is not read as a sum. */
export const TOTAL_PREFIX = { avg: 'avg', min: 'min', max: 'max', count: 'filled', distinct: 'different' }
