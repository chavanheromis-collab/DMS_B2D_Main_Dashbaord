// ---------------------------------------------------------------------
// Three widgets for the questions a dealership asks every morning
// ---------------------------------------------------------------------
//
//   AGEING LADDER  "How long has it been waiting?" Stock since it came in,
//                  an enquiry since it was taken, a follow-up since it was
//                  due -- split into age bands, green to red, with the
//                  oldest named and the ones past the alarm counted.
//
//   TARGET PACE    "Are we on track this month?" Not just how much is done,
//                  but how much SHOULD be done by today, where today's pace
//                  ends the month, and what it now takes per day.
//
//   TILE BOARD     "Who is doing what?" One small card per branch, DSE or
//                  model -- its figure, its share, its trend, and how it
//                  sits against the middle of the pack.
//
// Pure: rows in, what to draw out. The components only draw.

import { aggregate, groupKey, toDate } from './dataUtils.js'
import { toDateInput } from './datePresets.js'
import { kpiSeries } from './kpiValue.js'

const DAY = 86400000
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY)
const ADDITIVE = new Set(['count', 'count_filled', 'count_empty', 'count_true', 'sum'])
const filled = (v) => v !== null && v !== undefined && String(v).trim() !== ''

/** Green → amber → red, for `n` steps. */
export function heatSteps(n) {
  const stops = ['#16a34a', '#65a30d', '#ca8a04', '#ea580c', '#dc2626', '#991b1b']
  if (n <= 1) return [stops[0]]
  return Array.from({ length: n }, (_, i) => stops[Math.round((i / (n - 1)) * (stops.length - 1))])
}

// =====================================================================
// Ageing ladder
// =====================================================================
export const DEFAULT_AGEING = {
  dateColumn: '',
  // Rows with something here are done, and not waiting: "Delivered on".
  closedColumn: '',
  labelColumn: '',
  bands: '7, 15, 30, 60, 90',
  stuckDays: 60,
  aggregation: 'count',
  column: null,
  format: 'comma',
}

/** "7, 15, 30" → 0–7, 8–15, 16–30, 30+ days. */
export function ageingBands(spec) {
  const edges = [...new Set(String(spec || DEFAULT_AGEING.bands).split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0))]
    .map(Math.round)
    .sort((a, b) => a - b)
  const bands = []
  let lo = 0
  for (const hi of edges) {
    bands.push({ lo, hi, label: `${lo}–${hi} d` })
    lo = hi + 1
  }
  bands.push({ lo, hi: null, label: `${Math.max(0, lo - 1)}+ d` })
  const colors = heatSteps(bands.length)
  return bands.map((b, i) => ({ ...b, color: colors[i] }))
}

/** Everything the ladder draws. */
export function ageingData(widget, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!widget?.dateColumn) return { ready: false }
  const bands = ageingBands(widget.bands).map((b) => ({ ...b, rows: [] }))
  let undated = 0
  let ageSum = 0
  let aged = 0
  let oldest = null
  const stuckDays = Number(widget.stuckDays) > 0 ? Number(widget.stuckDays) : null
  let stuck = 0
  for (const row of rows || []) {
    if (widget.closedColumn && filled(row?.[widget.closedColumn])) continue
    const d = toDate(row?.[widget.dateColumn], dateOrder)
    if (!d) {
      undated += 1
      continue
    }
    const age = Math.max(0, daysBetween(d, now))
    ageSum += age
    aged += 1
    if (stuckDays !== null && age > stuckDays) stuck += 1
    if (!oldest || age > oldest.days) oldest = { days: age, label: widget.labelColumn ? String(row?.[widget.labelColumn] ?? '').trim() : '' }
    const band = bands.find((b) => age >= b.lo && (b.hi === null || age <= b.hi))
    if (band) band.rows.push(row)
  }
  const agg = widget.aggregation || 'count'
  const out = bands.map(({ rows: r, ...b }) => ({ ...b, value: aggregate(r, widget.column, agg), count: r.length }))
  const total = ADDITIVE.has(agg) ? out.reduce((s, b) => s + (Number(b.value) || 0), 0) : aged
  return {
    ready: true,
    bands: out.map((b) => ({ ...b, share: total ? ((ADDITIVE.has(agg) ? Number(b.value) || 0 : b.count) / total) * 100 : 0 })),
    total,
    avgAge: aged ? ageSum / aged : null,
    oldest,
    stuck,
    stuckDays,
    undated,
  }
}

/** The conditions a band stands for -- what clicking it filters the page to. */
export function ageingConditions(widget, band, now = new Date()) {
  const day = (n) => toDateInput(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n))
  const conds = [
    { tab: widget.tab, column: widget.dateColumn, operator: 'date_between', value: band.hi === null ? '' : day(band.hi), value2: day(band.lo) },
  ]
  if (widget.closedColumn) conds.push({ tab: widget.tab, column: widget.closedColumn, operator: 'is_empty', value: '', value2: '' })
  return conds
}

// =====================================================================
// Target pace
// =====================================================================
export const PACE_PERIODS = [
  { value: 'month', label: 'This month' },
  { value: 'week', label: 'This week (Mon–Sun)' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'fy', label: 'This financial year (from April)' },
]

export const DEFAULT_PACE = {
  dateColumn: '',
  aggregation: 'count',
  column: null,
  target: '',
  period: 'month',
  skipSundays: true,
  format: 'comma',
}

/** The period's first and last day, around `now`. */
export function pacePeriod(period, now = new Date()) {
  const y = now.getFullYear()
  const m = now.getMonth()
  if (period === 'week') {
    const start = new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7))
    return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6) }
  }
  if (period === 'quarter') {
    const q = Math.floor(m / 3) * 3
    return { start: new Date(y, q, 1), end: new Date(y, q + 3, 0) }
  }
  if (period === 'fy') {
    const fyYear = m >= 3 ? y : y - 1
    return { start: new Date(fyYear, 3, 1), end: new Date(fyYear + 1, 2, 31) }
  }
  return { start: new Date(y, m, 1), end: new Date(y, m + 1, 0) }
}

/** Everything the pace card draws. */
export function paceData(widget, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!widget?.dateColumn) return { ready: false }
  const { start, end } = pacePeriod(widget.period || 'month', now)
  const today = startOfDay(now)
  const works = (d) => !(widget.skipSundays && d.getDay() === 0)
  const days = []
  for (let d = new Date(start); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) days.push(d)
  const workDays = days.filter(works)
  const elapsedWork = workDays.filter((d) => d <= today).length
  const totalWork = workDays.length
  const remainingWork = Math.max(0, totalWork - elapsedWork)

  // The rows inside the period, by day.
  const byDay = new Map()
  const inPeriod = []
  for (const row of rows || []) {
    const d = toDate(row?.[widget.dateColumn], dateOrder)
    if (!d) continue
    const sd = startOfDay(d)
    if (sd < start || sd > end || sd > today) continue
    inPeriod.push(row)
    const k = sd.getTime()
    if (!byDay.has(k)) byDay.set(k, [])
    byDay.get(k).push(row)
  }
  const agg = widget.aggregation || 'count'
  const additive = ADDITIVE.has(agg)
  const actual = aggregate(inPeriod, widget.column, agg) || 0

  // The running figure, day by day up to today.
  const cumulative = []
  let running = 0
  let soFar = []
  for (const d of days) {
    if (d > today) break
    const todays = byDay.get(d.getTime()) || []
    if (additive) running += aggregate(todays, widget.column, agg) || 0
    else {
      soFar = soFar.concat(todays)
      running = aggregate(soFar, widget.column, agg) || 0
    }
    cumulative.push({ day: d, value: running })
  }

  const target = Number(widget.target) > 0 ? Number(widget.target) : null
  const fraction = totalWork ? elapsedWork / totalWork : 0
  const expected = target !== null ? target * fraction : null
  const projected = additive && elapsedWork > 0 ? (actual / elapsedWork) * totalWork : null
  const needPerDay = target !== null && remainingWork > 0 ? Math.max(0, (target - actual) / remainingWork) : null
  const paceRatio = expected ? actual / expected : null
  const status =
    target === null ? 'none' : actual >= target ? 'done' : paceRatio === null ? 'none' : paceRatio >= 1 ? 'ahead' : paceRatio >= 0.9 ? 'close' : 'behind'

  return {
    ready: true,
    start,
    end,
    actual,
    target,
    expected,
    projected,
    needPerDay,
    elapsedWork,
    totalWork,
    remainingWork,
    fraction,
    status,
    additive,
    cumulative,
    days,
  }
}

export const PACE_STATUS = {
  done: { label: 'Target reached', tone: 'good' },
  ahead: { label: 'Ahead of pace', tone: 'good' },
  close: { label: 'Just behind pace', tone: 'warn' },
  behind: { label: 'Behind pace', tone: 'bad' },
  none: { label: '', tone: 'flat' },
}

// =====================================================================
// Tile board
// =====================================================================
export const TILE_SORTS = [
  { value: 'value_desc', label: 'Biggest first' },
  { value: 'value_asc', label: 'Smallest first' },
  { value: 'name_asc', label: 'A → Z' },
]

export const DEFAULT_TILES = {
  groupBy: '',
  aggregation: 'count',
  column: null,
  sparkColumn: '',
  sparkGrain: 'week',
  maxTiles: 12,
  sort: 'value_desc',
  format: 'comma',
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function median(values) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!v.length) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

/** Everything the board draws: a tile per group, toned by where it ranks. */
export function tilesData(widget, rows, { dateOrder = 'DMY' } = {}) {
  if (!widget?.groupBy) return { ready: false }
  const groups = new Map()
  for (const row of rows || []) {
    const key = groupKey(row, widget.groupBy, widget, dateOrder)
    if (key === null || key === undefined || key === '') continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const agg = widget.aggregation || 'count'
  const additive = ADDITIVE.has(agg)
  let tiles = [...groups.entries()].map(([name, list]) => ({ name, rows: list, value: aggregate(list, widget.column, agg) }))
  const total = additive ? tiles.reduce((s, t) => s + (Number(t.value) || 0), 0) : null
  const mid = median(tiles.map((t) => Number(t.value)))
  const sort = widget.sort || 'value_desc'
  tiles.sort((a, b) =>
    sort === 'name_asc' ? collator.compare(a.name, b.name) : sort === 'value_asc' ? a.value - b.value || collator.compare(a.name, b.name) : b.value - a.value || collator.compare(a.name, b.name)
  )
  // Ranked and toned by VALUE among all groups, before the list is cut
  // down: equal figures share a rank and a colour -- five branches on 24
  // are five equals, not a winner and a loser picked by the alphabet.
  const values = tiles.map((t) => Number(t.value)).filter(Number.isFinite).sort((a, b) => b - a)
  const distinct = [...new Set(values)]
  const rankOf = (v) => distinct.indexOf(Number(v)) + 1
  const quantile = (q) => {
    const asc = [...values].reverse()
    if (!asc.length) return null
    const at = (asc.length - 1) * q
    const lo = Math.floor(at)
    return asc[lo] + (asc[Math.ceil(at)] - asc[lo]) * (at - lo)
  }
  const q1 = quantile(0.25)
  const q3 = quantile(0.75)
  const toneOf = (v) => (distinct.length < 2 || values.length < 3 ? 'flat' : v > q3 ? 'top' : v < q1 ? 'bottom' : 'mid')
  const max = Math.max(0, Number(widget.maxTiles) || DEFAULT_TILES.maxTiles)
  const hidden = max && tiles.length > max ? tiles.length - max : 0
  if (hidden) tiles = tiles.slice(0, max)
  return {
    ready: true,
    total,
    median: mid,
    hidden,
    tiles: tiles.map((t) => {
      return {
        name: t.name,
        value: t.value,
        rank: rankOf(t.value),
        share: total ? ((Number(t.value) || 0) / total) * 100 : null,
        vsMedian: mid ? ((t.value - mid) / Math.abs(mid)) * 100 : null,
        tone: toneOf(Number(t.value)),
        series: widget.sparkColumn
          ? kpiSeries({ aggregation: agg, column: widget.column }, t.rows, { dateColumn: widget.sparkColumn, grain: widget.sparkGrain || 'week', dateOrder, max: 16 })
          : [],
      }
    }),
  }
}
