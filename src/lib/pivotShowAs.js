// ---------------------------------------------------------------------
// A pivot's numbers as shares
// ---------------------------------------------------------------------
// "Pune sold 412" answers how many. "Pune is 31% of all sales", "Splendor
// is 58% of Pune's", "Pune is 40% of September's" answer how much it
// MATTERS -- which is the question a pivot is usually opened to ask, and
// one a reader otherwise answers with a calculator.
//
//   value       the figure, as always
//   pct_total   of the grand total
//   pct_row     of its row's total      (matrix only)
//   pct_col     of its column's total   (matrix only)
//
// Only for figures that ADD UP. A share of an average, or of a largest
// value, is a number with no meaning; those pivots keep their figures.
//
// The heat shading still follows the figure, not the share: a cell that
// is 100% of a row of one is not the biggest thing on the table.
//
// Pure.

export const PIVOT_SHOW_AS = [
  { value: 'value', label: 'The figures' },
  { value: 'pct_total', label: '% of the grand total' },
  { value: 'pct_row', label: '% of each row’s total', matrixOnly: true },
  { value: 'pct_col', label: '% of each column’s total', matrixOnly: true },
]

const ADDITIVE = new Set(['count', 'count_filled', 'count_empty', 'count_true', 'sum'])

/** The setting that applies, given the aggregation and the view -- 'value' when a share would mean nothing. */
export function showAsOf(widget, { matrix = true } = {}) {
  const want = widget?.showAs || 'value'
  if (want === 'value' || !ADDITIVE.has(widget?.aggregation || 'count')) return 'value'
  const opt = PIVOT_SHOW_AS.find((o) => o.value === want)
  if (!opt || (opt.matrixOnly && !matrix)) return 'value'
  return want
}

/** A share, 0–100, of a base -- null when the base is nothing. */
export const shareOf = (v, base) => (Number(base) ? (Number(v) / Number(base)) * 100 : null)

/** "31%" / "4.5%" / "—". */
export function formatShare(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  if (n === 0) return '0%'
  return `${Math.abs(n) >= 10 ? Math.round(n) : n.toFixed(1)}%`
}

/**
 * What a matrix cell shows. `kind` is cell | rowTotal | colTotal | grand.
 * Returns the text, so the caller writes it unchanged.
 */
export function matrixText(showAs, kind, { v, rowTotal, colTotal, grand }, formatValue) {
  if (showAs === 'value') return formatValue(v)
  if (showAs === 'pct_total') return formatShare(shareOf(v, grand))
  if (showAs === 'pct_row') {
    // A row's own total is all of itself; the totals row is each column's
    // share of everything, which is what "of the row" means for it.
    if (kind === 'rowTotal' || kind === 'grand') return formatShare(100)
    if (kind === 'colTotal') return formatShare(shareOf(v, grand))
    return formatShare(shareOf(v, rowTotal))
  }
  if (showAs === 'pct_col') {
    if (kind === 'colTotal' || kind === 'grand') return formatShare(100)
    if (kind === 'rowTotal') return formatShare(shareOf(v, grand))
    return formatShare(shareOf(v, colTotal))
  }
  return formatValue(v)
}
