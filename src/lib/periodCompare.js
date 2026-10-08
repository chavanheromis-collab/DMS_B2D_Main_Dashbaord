// ---------------------------------------------------------------------
// This period against the one before
// ---------------------------------------------------------------------
// A number alone does not say whether it is good. "412 bookings" is a
// figure; "412, up 12% on the previous 30 days" is an answer. The page's
// date filter already says which period is being looked at -- so the
// period to compare with is that same filter, moved back:
//
//   previous   the same length, ending the day before this one starts
//              (1–7 Oct → 24–30 Sep)
//   lastMonth  the same dates a month earlier (1–7 Oct → 1–7 Sep) -- what
//              "month to date against last month" means
//   lastYear   the same dates a year earlier
//
// The earlier rows come from running the page's OWN filter pipeline again
// with each date filter moved back and everything else unchanged -- every
// other control, button, cross-filter and row rule applies to both periods
// alike, so the two numbers are comparable by construction rather than by
// a second, parallel calculation that could drift.
//
// No date filter set, nothing to compare -- and nothing is invented: a
// widget asked to compare says so rather than guessing a period.
//
// Pure.

import { dateWindow, dateValueIsSet, describeRange, toDateInput } from './datePresets.js'

export const COMPARE_MODES = [
  { value: '', label: 'Nothing' },
  { value: 'previous', label: 'The previous period (same length, just before)' },
  { value: 'lastMonth', label: 'The same dates last month' },
  { value: 'lastYear', label: 'The same dates last year' },
]

export const COMPARE_SHORT = { previous: 'previous period', lastMonth: 'last month', lastYear: 'last year' }

/** Whether "up" is good news -- bookings -- or bad -- pending, overdue. */
export const COMPARE_GOOD = [
  { value: 'up', label: 'Higher is better' },
  { value: 'down', label: 'Lower is better' },
]

export const isCompareMode = (mode) => ['previous', 'lastMonth', 'lastYear'].includes(mode)

const DAY = 86400000
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Same day-of-month, `months` earlier -- the 31st falls back to the month's last day. */
function addMonths(d, months) {
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last))
}

/** The earlier window for a `{ from, to }` of Dates, or null when it is open-ended. */
export function shiftRange(range, mode) {
  const from = range?.from instanceof Date ? startOfDay(range.from) : null
  const to = range?.to instanceof Date ? startOfDay(range.to) : null
  if (!from || !to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return null
  if (mode === 'previous') {
    const days = Math.round((to - from) / DAY) + 1
    const newTo = new Date(from.getTime() - DAY)
    return { from: new Date(newTo.getFullYear(), newTo.getMonth(), newTo.getDate() - (days - 1)), to: newTo }
  }
  if (mode === 'lastMonth') return { from: addMonths(from, -1), to: addMonths(to, -1) }
  if (mode === 'lastYear') return { from: addMonths(from, -12), to: addMonths(to, -12) }
  return null
}

/**
 * The page's control values with every set date range moved back --
 * what to run the page's filters with to get the earlier period.
 *
 * Returns `{ values, ranges }` -- `ranges` says, per date control, what was
 * compared with what, for the label -- or null when no date range is set
 * in full (an open "from…" has no length to move back by).
 *
 * `skip` is control ids a widget ignores: a widget not narrowed by the date
 * filter has no period to compare.
 */
export function comparisonValues(controls, values, mode, { now = new Date(), fyStart, skip = [] } = {}) {
  if (!isCompareMode(mode)) return null
  const next = { ...(values || {}) }
  const ranges = []
  for (const control of controls || []) {
    if (control?.kind !== 'date' || skip.includes(control.id)) continue
    const value = values?.[control.id]
    if (!dateValueIsSet(value)) continue
    const current = dateWindow(value, { now, ...(fyStart ? { fyStart } : null) })
    const previous = shiftRange(current, mode)
    if (!previous) return null
    next[control.id] = { preset: '', from: toDateInput(previous.from), to: toDateInput(previous.to) }
    ranges.push({ controlId: control.id, current, previous })
  }
  return ranges.length ? { values: next, ranges } : null
}

/** The change from one number to another: amount, percent (null from nothing), and direction. */
export function changeOf(now, before) {
  const a = Number(now)
  const b = Number(before)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  const diff = a - b
  return {
    diff,
    percent: b === 0 ? null : (diff / Math.abs(b)) * 100,
    dir: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
  }
}

/** Good, bad or neither -- by which way is better for this number. */
export function changeTone(change, good = 'up') {
  if (!change || change.dir === 'flat') return 'flat'
  return change.dir === good ? 'good' : 'bad'
}

/** "vs 24 Sep – 30 Sep" -- the earlier period, said once. */
export function compareLabel(spec, mode) {
  const first = spec?.ranges?.[0]
  if (!first) return ''
  return `vs ${describeRange(first.previous) || COMPARE_SHORT[mode] || 'before'}`
}

/** "▲ 12%" / "▼ 3" / "no change" -- the chip's words. */
export function changeText(change, format = (n) => String(n)) {
  if (!change) return ''
  if (change.dir === 'flat') return 'no change'
  const arrow = change.dir === 'up' ? '▲' : '▼'
  if (change.percent === null) return `${arrow} ${format(Math.abs(change.diff))}`
  const pct = Math.abs(change.percent)
  return `${arrow} ${pct >= 10 ? Math.round(pct) : pct.toFixed(1)}%`
}
