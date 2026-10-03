// ---------------------------------------------------------------------
// A number beside every value in a dropdown
// ---------------------------------------------------------------------
// "Pune (412)", "Splendor · ₹3.4 Cr", "Pending — 23%". A dropdown that
// says how much is behind each value answers the question somebody opens
// it to ask -- which branch is biggest, is there anything in "Cancelled" --
// before they pick, instead of after.
//
// The admin chooses, per control (`control.optionStat`):
//
//   kind     count | percent | sum | avg | max | distinct   ('' = nothing)
//   column   what to add up, for sum / avg / max / distinct
//   format   how a sum or average is written (the usual number formats)
//   sort     'desc' | 'asc' -- order the values by this number
//
// Measured over the rows the control is offering values FROM -- the page
// as the other controls have narrowed it -- so the number beside a value
// is the number of rows picking it will leave. Grouped the same way the
// filter matches (`shownValue`), so a bucketed or joined control counts
// what it lists.
//
// One pass over the rows, kept against them: a control drawn twenty times
// while the page settles counts once.
//
// Pure.

import { formatNumber, shownValue, toNumber } from './dataUtils.js'

export const OPTION_STAT_KINDS = [
  { value: '', label: 'Nothing — just the values' },
  { value: 'count', label: 'How many rows', needsColumn: false },
  { value: 'percent', label: 'Share of rows (%)', needsColumn: false },
  { value: 'sum', label: 'Total of a column', needsColumn: true },
  { value: 'avg', label: 'Average of a column', needsColumn: true },
  { value: 'max', label: 'Largest in a column', needsColumn: true },
  { value: 'distinct', label: 'Different values in a column', needsColumn: true },
]

export const OPTION_STAT_SORTS = [
  { value: '', label: 'Keep the list’s order' },
  { value: 'desc', label: 'Biggest number first' },
  { value: 'asc', label: 'Smallest number first' },
]

/** The control's setting, or null when it shows nothing. */
export function optionStatOf(control) {
  const s = control?.optionStat
  const kind = OPTION_STAT_KINDS.find((k) => k.value && k.value === s?.kind)
  if (!kind) return null
  if (kind.needsColumn && !s.column) return null
  return { kind: kind.value, column: s.column || '', format: s.format || '', sort: s.sort || '' }
}

const cache = new WeakMap()

/**
 * value → number, for every value the rows hold. A value with no rows
 * (one kept on the list because it is selected) is simply absent: its
 * number is 0 for a count, and nothing otherwise.
 */
export function optionStats(control, rows, dateOrder = 'DMY') {
  const stat = optionStatOf(control)
  if (!stat || !Array.isArray(rows)) return null
  const key = JSON.stringify([control.column, control.columns, control.join, control.bucket, control.bucketSize, control.bucketBreaks, stat, dateOrder])
  let byKey = cache.get(rows)
  if (!byKey) cache.set(rows, (byKey = new Map()))
  if (byKey.has(key)) return byKey.get(key)

  const acc = new Map()
  for (const row of rows) {
    const value = shownValue(row, control, dateOrder)
    if (value === null || value === undefined || value === '') continue
    const label = String(value).trim()
    let a = acc.get(label)
    if (!a) acc.set(label, (a = { n: 0, sum: 0, nums: 0, max: null, set: null }))
    a.n += 1
    if (stat.kind === 'sum' || stat.kind === 'avg' || stat.kind === 'max') {
      const x = toNumber(row?.[stat.column])
      if (x !== null) {
        a.sum += x
        a.nums += 1
        if (a.max === null || x > a.max) a.max = x
      }
    } else if (stat.kind === 'distinct') {
      const v = row?.[stat.column]
      if (v !== null && v !== undefined && String(v).trim() !== '') (a.set ||= new Set()).add(String(v).trim().toLowerCase())
    }
  }

  const total = rows.length
  const out = new Map()
  for (const [label, a] of acc) {
    out.set(
      label,
      stat.kind === 'count'
        ? a.n
        : stat.kind === 'percent'
          ? total ? (a.n / total) * 100 : 0
          : stat.kind === 'sum'
            ? a.sum
            : stat.kind === 'avg'
              ? a.nums ? a.sum / a.nums : null
              : stat.kind === 'max'
                ? a.max
                : a.set ? a.set.size : 0
    )
  }
  const result = { stat, values: out }
  byKey.set(key, result)
  return result
}

/** One number, written the way this control asked. */
export function formatStat(n, stat) {
  if (!stat) return ''
  if (n === null || n === undefined || !Number.isFinite(n)) return stat.kind === 'count' || stat.kind === 'distinct' ? '0' : '—'
  if (stat.kind === 'count' || stat.kind === 'distinct') return Math.round(n).toLocaleString('en-IN')
  if (stat.kind === 'percent') return `${n >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`
  return formatNumber(n, stat.format || 'compact')
}

/** What a value is SHOWN as -- "Pune (412)". The value itself is unchanged. */
export function optionLabel(value, stats) {
  if (!stats) return value
  const n = stats.values.get(String(value).trim())
  return `${value} (${formatStat(n ?? (stats.stat.kind === 'count' || stats.stat.kind === 'distinct' ? 0 : null), stats.stat)})`
}

/** A label function for a control's draw site; identity when nothing is shown. */
export function optionLabeller(control, rows, dateOrder = 'DMY') {
  const stats = optionStats(control, rows, dateOrder)
  return stats ? (value) => optionLabel(value, stats) : (value) => value
}

/**
 * The values ordered by their number, when the control asks -- biggest
 * branch first. Ties keep the order they came in. Values with no number
 * go last either way.
 */
export function sortByStat(options, stats) {
  const dir = stats?.stat?.sort
  if (!dir) return options
  const num = (v) => {
    const n = stats.values.get(String(v).trim())
    return Number.isFinite(n) ? n : null
  }
  return options
    .map((v, i) => ({ v, i, n: num(v) }))
    .sort((a, b) => {
      if (a.n === null && b.n === null) return a.i - b.i
      if (a.n === null) return 1
      if (b.n === null) return -1
      return (dir === 'asc' ? a.n - b.n : b.n - a.n) || a.i - b.i
    })
    .map((x) => x.v)
}
