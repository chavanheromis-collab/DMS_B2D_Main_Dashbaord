// ---------------------------------------------------------------------
// A KPI's number, from a set of rows -- and its shape over time
// ---------------------------------------------------------------------
// The card works its figure out from the rows it is handed. Comparing it
// with another period, or drawing how it moved, means working the SAME
// figure out from other rows -- so the rule is here, once, and the card,
// the comparison and the trend line all ask it.
//
// Pure.

import { aggregate, toDate } from './dataUtils.js'
import { matchesConditions } from './filterEngine.js'
import { aggNeedsColumn } from './config.js'

const scope = (rows, conditions, match) =>
  conditions?.length ? (rows || []).filter((row) => matchesConditions(row, conditions, match || 'all')) : rows || []

/**
 * The card's figure from these rows. A conversion KPI (`secondaryTab`) is
 * the second count as a percentage of the first, so it needs the second
 * tab's rows too.
 */
export function kpiValue(widget, rows, secondaryRows = []) {
  const primary = aggregate(scope(rows, widget?.conditions, widget?.conditionsMatch), widget?.column, widget?.aggregation)
  if (!widget?.secondaryTab) return primary
  const agg = widget.secondaryAggregation || widget.aggregation
  if (aggNeedsColumn(agg) && !widget.secondaryColumn) return 0
  const secondary = aggregate(
    scope(secondaryRows, widget.secondaryConditions, widget.secondaryConditionsMatch),
    widget.secondaryColumn,
    agg
  )
  return primary ? (secondary / primary) * 100 : 0
}

export const SPARK_GRAINS = [
  { value: 'day', label: 'By day' },
  { value: 'week', label: 'By week' },
  { value: 'month', label: 'By month' },
]

const DAY = 86400000
const bucketStart = (d, grain) => {
  if (grain === 'month') return new Date(d.getFullYear(), d.getMonth(), 1)
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  if (grain === 'week') return new Date(day.getTime() - ((day.getDay() + 6) % 7) * DAY)
  return day
}
const nextBucket = (d, grain) =>
  grain === 'month'
    ? new Date(d.getFullYear(), d.getMonth() + 1, 1)
    : new Date(d.getFullYear(), d.getMonth(), d.getDate() + (grain === 'week' ? 7 : 1))

/**
 * The card's figure, bucket by bucket along a date column -- the points of
 * its trend line. Every bucket from the first row's to the last row's is
 * present, empty ones as the figure of no rows, so a quiet week is a dip
 * and not a gap that the line silently draws across. At most the last
 * `max` buckets. A conversion KPI's trend is its first figure's: the rate
 * per day on a handful of rows is noise, not a trend.
 */
export function kpiSeries(widget, rows, { dateColumn, grain = 'day', dateOrder = 'DMY', max = 30 } = {}) {
  if (!dateColumn) return []
  const byBucket = new Map()
  let first = null
  let last = null
  for (const row of rows || []) {
    const d = toDate(row?.[dateColumn], dateOrder)
    if (!d) continue
    const b = bucketStart(d, grain)
    const key = b.getTime()
    if (!byBucket.has(key)) byBucket.set(key, [])
    byBucket.get(key).push(row)
    if (!first || b < first) first = b
    if (!last || b > last) last = b
  }
  if (!first) return []
  const keys = []
  for (let b = first; b <= last; b = nextBucket(b, grain)) keys.push(b.getTime())
  const plain = { ...widget, secondaryTab: '' }
  return keys.slice(-max).map((key) => {
    const v = kpiValue(plain, byBucket.get(key) || [])
    return Number.isFinite(v) ? v : 0
  })
}
