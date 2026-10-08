// ---------------------------------------------------------------------
// Twenty decision visuals
// ---------------------------------------------------------------------
// Each answers one question a dealership asks and no other widget here
// answers directly. They share one shape so they stay small:
//
//   a SPEC  -- the fields its editor shows and the defaults a new one gets
//              (the editor is built from it: see pages/admin/SchemaEditor)
//   a DATA  -- rows in, what to draw out, pure and tested
//
// The components only draw (components/widgets/MoreVisuals.jsx).

import { aggregate, groupKey, toDate } from './dataUtils.js'
import { toDateInput } from './datePresets.js'

export const DAY_MS = 86400000
export const ADDITIVE = new Set(['count', 'count_filled', 'count_empty', 'count_true', 'sum'])
export const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const daysBetween = (a, b) => Math.round((sod(b) - sod(a)) / DAY_MS)
export const filled = (v) => v !== null && v !== undefined && String(v).trim() !== ''
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const weekdayIdx = (d) => (d.getDay() + 6) % 7

/** The widget's figure over some rows. `p` is a prefix for a second measure ("y"). */
export function measure(widget, rows, p = '') {
  const agg = widget?.[p ? `${p}Aggregation` : 'aggregation'] || 'count'
  const col = widget?.[p ? `${p}Column` : 'column']
  const v = aggregate(rows || [], col, agg)
  return Number.isFinite(Number(v)) ? Number(v) : 0
}
export const additive = (widget, p = '') => ADDITIVE.has(widget?.[p ? `${p}Aggregation` : 'aggregation'] || 'count')

/** Rows grouped by a column's value, the way charts group them. */
export function groupRowsBy(rows, column, spec = {}, dateOrder = 'DMY') {
  const out = new Map()
  for (const row of rows || []) {
    const k = groupKey(row, column, spec, dateOrder)
    if (k === null || k === undefined || k === '') continue
    if (!out.has(k)) out.set(k, [])
    out.get(k).push(row)
  }
  return out
}

/** Rows by calendar day: Map(dayStartMs → rows). */
export function byDay(rows, column, dateOrder) {
  const out = new Map()
  for (const row of rows || []) {
    const d = toDate(row?.[column], dateOrder)
    if (!d) continue
    const k = sod(d).getTime()
    if (!out.has(k)) out.set(k, [])
    out.get(k).push(row)
  }
  return out
}

/** Rows whose date falls in [from, to] (whole days). */
export function inRange(rows, column, from, to, dateOrder) {
  const a = sod(from).getTime()
  const b = sod(to).getTime()
  return (rows || []).filter((row) => {
    const d = toDate(row?.[column], dateOrder)
    if (!d) return false
    const t = sod(d).getTime()
    return t >= a && t <= b
  })
}

export const quantile = (sorted, q) => {
  if (!sorted.length) return null
  const at = (sorted.length - 1) * q
  const lo = Math.floor(at)
  return sorted[lo] + (sorted[Math.ceil(at)] - sorted[lo]) * (at - lo)
}
export const median = (values) => quantile([...values].filter(Number.isFinite).sort((a, b) => a - b), 0.5)

/** "Filter the page to this group" -- the cross-filter a click sends. */
export function groupCrossFilter(widget, column, value, prefix = widget.type) {
  return {
    id: `${prefix}_${widget.id}`,
    kind: 'conditions',
    tab: widget.tab,
    match: 'all',
    value: String(value),
    conditions: [{ tab: widget.tab, column, operator: 'equals', value: String(value), value2: '' }],
    label: `${column}: ${value}`,
  }
}

// =====================================================================
// The specs: what each one's editor asks, and what a new one starts as
// =====================================================================
const M = { kind: 'measure' }
const LOOKBACK = (key, label, def, hint) => ({ key, kind: 'number', label, hint, def })

export const MORE_VISUALS = {
  today: {
    label: 'Today Board',
    icon: '📆',
    hint: 'Today against yesterday and the same day last week, with the last two weeks as a line',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M],
    height: 220,
  },
  weekday: {
    label: 'Weekday Rhythm',
    icon: '🗓️',
    hint: 'Which days of the week are busiest — averaged per day, so a month with five Mondays does not win',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M, LOOKBACK('weeks', 'Weeks to look back', 8, '0 = everything')],
    height: 260,
  },
  clock24: {
    label: '24-Hour Clock',
    icon: '🕘',
    hint: 'At what time of day things happen — enquiries, calls, walk-ins — on a clock face',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date & time column', hint: 'Needs a time in the cell, e.g. 05/10/2026 14:35' }, M],
    height: 320,
  },
  streak: {
    label: 'Streak Tracker',
    icon: '🔥',
    hint: 'Days in a row the daily goal was hit — current streak, best streak, the last 30 days as dots',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      M,
      { key: 'goal', kind: 'number', label: 'Daily goal', def: 10 },
      { key: 'skipSundays', kind: 'toggle', label: 'Sundays do not break a streak', def: true },
    ],
    height: 240,
  },
  mixshift: {
    label: 'Mix Shift',
    icon: '🔀',
    hint: 'How the mix moved — each group’s share now against the period before, in points',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      { key: 'groupBy', kind: 'group', label: 'Mix of' },
      M,
      LOOKBACK('days', 'Days in each period', 30),
    ],
    height: 300,
  },
  milestones: {
    label: 'Milestone Ladder',
    icon: '🪜',
    hint: 'A campaign climbing its milestones — reached, next, and how far to go',
    fields: [M, { key: 'milestones', kind: 'text', label: 'Milestones', def: '500, 1000, 2000, 3000', hint: 'Comma-separated' }],
    height: 280,
  },
  sla: {
    label: 'Response Time',
    icon: '⏱️',
    hint: 'Time from one moment to the next — enquiry to first call — against a promise, with what is still open',
    fields: [
      { key: 'startColumn', kind: 'date', label: 'Starts at (date & time)' },
      { key: 'endColumn', kind: 'date', label: 'Done at (date & time)', which: 1 },
      { key: 'slaHours', kind: 'number', label: 'Promise (hours)', def: 24 },
    ],
    height: 300,
  },
  diverging: {
    label: 'Above / Below Average',
    icon: '↔️',
    hint: 'Each group’s distance from the average, the median or a target — above to the right, below to the left',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'One bar per' },
      M,
      { key: 'baseline', kind: 'select', label: 'Measured from', def: 'average', options: [
        { value: 'average', label: 'The average' },
        { value: 'median', label: 'The median' },
        { value: 'target', label: 'A target' },
      ] },
      { key: 'target', kind: 'number', label: 'Target', showIf: { baseline: 'target' } },
      { key: 'maxRows', kind: 'number', label: 'Most bars', def: 15 },
    ],
    height: 360,
  },
  rankshift: {
    label: 'Rank Shift',
    icon: '🏅',
    hint: 'Who climbed and who slipped — rank now against rank in the period before',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      { key: 'groupBy', kind: 'group', label: 'Rank' },
      M,
      LOOKBACK('days', 'Days in each period', 30),
      { key: 'maxRows', kind: 'number', label: 'Most rows', def: 10 },
    ],
    height: 360,
  },
  quadrant: {
    label: 'Quadrant Matrix',
    icon: '➕',
    hint: 'Two measures per group, split at the middle — stars, workhorses, question marks, laggards',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'One dot per' },
      { kind: 'measure', label: 'Across (X)' },
      { kind: 'measure', prefix: 'y', label: 'Up (Y)' },
      { key: 'quadrantLabels', kind: 'text', label: 'Quadrant names', def: 'Stars, High Y only, High X only, Laggards', hint: 'Top-right, top-left, bottom-right, bottom-left' },
    ],
    height: 380,
  },
  concentration: {
    label: 'Concentration',
    icon: '🎯',
    hint: 'How much rides on the top few — top 1, 3 and 5, and how many make 80%',
    fields: [{ key: 'groupBy', kind: 'group', label: 'Share across' }, M],
    height: 300,
  },
  freshness: {
    label: 'Data Freshness',
    icon: '🩺',
    hint: 'When each branch or person last added a row — and who has gone quiet',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'Per' },
      { key: 'dateColumn', kind: 'date', label: 'Entry date column' },
      { key: 'warnDays', kind: 'number', label: 'Amber after (days)', def: 2 },
      { key: 'alarmDays', kind: 'number', label: 'Red after (days)', def: 7 },
    ],
    height: 340,
  },
  grouptargets: {
    label: 'Group Targets',
    icon: '🎯',
    hint: 'Each branch or DSE against its own target — from a target column or one number for all',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'One row per' },
      M,
      { key: 'targetColumn', kind: 'column', label: 'Target column', optional: true, hint: 'Each group’s target, repeated on its rows' },
      { key: 'targetMode', kind: 'select', label: 'Read the target column as', def: 'first', options: [
        { value: 'first', label: 'The value on its rows' },
        { value: 'sum', label: 'The total of its rows' },
      ] },
      { key: 'target', kind: 'number', label: 'Or one target for every group' },
    ],
    height: 360,
  },
  mtd: {
    label: 'MTD vs Last Month',
    icon: '📈',
    hint: 'This month’s running total against last month’s, day by day — where we were on this date',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M],
    height: 300,
  },
  repeat: {
    label: 'Repeat Customers',
    icon: '🔁',
    hint: 'First-timers against people who came back — by phone, name or any key',
    fields: [
      { key: 'keyColumn', kind: 'column', label: 'Who it is (key)', pick: 'key' },
      { key: 'labelColumn', kind: 'column', label: 'Show them as', optional: true },
    ],
    height: 300,
  },
  duplicates: {
    label: 'Duplicate Finder',
    icon: '👯',
    hint: 'The same VIN, phone or order entered more than once — data to clean up',
    fields: [
      { key: 'keyColumn', kind: 'column', label: 'Should be unique', pick: 'key' },
      { key: 'labelColumn', kind: 'column', label: 'Show them as', optional: true },
    ],
    height: 300,
  },
  tornado: {
    label: 'Tornado',
    icon: '🌪️',
    hint: 'Two sides compared across categories — Petrol vs CNG by model, this branch vs that by month',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'Categories' },
      { key: 'splitColumn', kind: 'column', label: 'Split by' },
      { key: 'leftValue', kind: 'text', label: 'Left side', hint: 'Blank: the commonest value' },
      { key: 'rightValue', kind: 'text', label: 'Right side', hint: 'Blank: the next commonest' },
      M,
      { key: 'maxRows', kind: 'number', label: 'Most rows', def: 12 },
    ],
    height: 380,
  },
  record: {
    label: 'Record Watch',
    icon: '🏆',
    hint: 'Today, this week or this month against the best ever — and where it ranks',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      M,
      { key: 'grain', kind: 'select', label: 'Compare', def: 'day', options: [
        { value: 'day', label: 'Days' },
        { value: 'week', label: 'Weeks' },
        { value: 'month', label: 'Months' },
      ] },
    ],
    height: 220,
  },
  lights: {
    label: 'Traffic Lights',
    icon: '🚦',
    hint: 'A red, amber or green light per group, from thresholds you set',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'One light per' },
      M,
      { key: 'highIsGood', kind: 'toggle', label: 'Higher is better', def: true },
      { key: 'good', kind: 'number', label: 'Green from', hint: 'At or past this' },
      { key: 'warn', kind: 'number', label: 'Amber from', hint: 'At or past this, short of green' },
    ],
    height: 300,
  },
  weekgrid: {
    label: 'Week Grid',
    icon: '▦',
    hint: 'The last weeks as rows and the weekdays as columns — a pattern a line cannot show',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M, LOOKBACK('weeks', 'Weeks', 12)],
    height: 340,
  },
}

export const MORE_VISUAL_TYPES = Object.keys(MORE_VISUALS)

/** A new one, from the columns it can see. */
export function moreVisualDefaults(type, cols = [], { name = '', isDate = () => false, groupColumn = () => '', spec: given = null } = {}) {
  const spec = given || MORE_VISUALS[type]
  if (!spec) return {}
  const dates = cols.filter(isDate)
  // Who or what a row is about: a phone or a VIN first, then an ID or number
  // column -- and never a date, however its name reads ("Enquiry Date").
  const keyish =
    cols.find((c) => !isDate(c) && /(phone|mobile|contact|vin|chassis)/i.test(c)) ||
    cols.find((c) => !isDate(c) && /(customer|order|enquiry|lead|booking).*(id|no|number)|(^|[^a-z])(id|no)$/i.test(c))
  const out = { aggregation: 'count', column: null, format: 'comma', title: `${name} — ${spec.label}`.replace(/^ — /, '') }
  for (const f of spec.fields) {
    if (f.kind === 'measure') {
      out[f.prefix ? `${f.prefix}Aggregation` : 'aggregation'] = 'count'
      out[f.prefix ? `${f.prefix}Column` : 'column'] = null
    } else if (f.kind === 'date') out[f.key] = dates[f.which || 0] || dates[0] || ''
    else if (f.kind === 'group') out[f.key] = groupColumn(cols)
    else if (f.kind === 'columns') out[f.key] = dates.slice(0, 4)
    else if (f.kind === 'column') {
      // A column chosen by what it is for, from its name.
      const by = { status: /(status|stage|state)/i, amount: /(amount|price|value|discount|days|qty|quantity|total)/i }[f.pick]
      out[f.key] = f.optional
        ? ''
        : f.pick === 'key'
          ? keyish || cols[0] || ''
          : (by && cols.find((c) => !isDate(c) && by.test(c))) || cols.find((c) => !isDate(c) && !Object.values(out).includes(c)) || ''
    }
    else if (f.def !== undefined) out[f.key] = f.def
  }
  return out
}

// =====================================================================
// The data
// =====================================================================

/** 1. Today against yesterday and a week ago. */
export function todayData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const days = byDay(rows, w.dateColumn, dateOrder)
  const at = (n) => measure(w, days.get(addDays(sod(now), -n).getTime()) || [])
  const today = at(0)
  const yesterday = at(1)
  const lastWeek = at(7)
  return {
    ready: true,
    today,
    yesterday,
    lastWeek,
    series: Array.from({ length: 14 }, (_, i) => at(13 - i)),
    vsYesterday: yesterday ? ((today - yesterday) / Math.abs(yesterday)) * 100 : null,
    vsLastWeek: lastWeek ? ((today - lastWeek) / Math.abs(lastWeek)) * 100 : null,
    weekdayName: now.toLocaleDateString(undefined, { weekday: 'long' }),
  }
}

/** 2. Which weekday is busiest -- averaged per occurrence of that day. */
export function weekdayData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const weeks = Number(w.weeks) > 0 ? Number(w.weeks) : 0
  const end = sod(now)
  let start = weeks ? addDays(end, -(weeks * 7) + 1) : null
  const buckets = Array.from({ length: 7 }, () => [])
  for (const row of rows || []) {
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d || sod(d) > end || (start && sod(d) < start)) continue
    if (!weeks && (!start || sod(d) < start)) start = sod(d)
    buckets[weekdayIdx(d)].push(row)
  }
  if (!start) return { ready: true, values: Array(7).fill(0), best: null, worst: null, empty: true }
  const occurrences = Array(7).fill(0)
  for (let d = start; d <= end; d = addDays(d, 1)) occurrences[weekdayIdx(d)] += 1
  const values = buckets.map((b, i) => (additive(w) ? (occurrences[i] ? measure(w, b) / occurrences[i] : 0) : measure(w, b)))
  const max = Math.max(...values)
  const min = Math.min(...values)
  return { ready: true, values, best: values.indexOf(max), worst: values.indexOf(min), perDay: additive(w), empty: max === 0 }
}

/** 3. The hours of the day. */
export function clockData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const hours = Array.from({ length: 24 }, () => [])
  let timed = 0
  let untimed = 0
  for (const row of rows || []) {
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d) continue
    if (!/\d{1,2}:\d{2}/.test(String(row?.[w.dateColumn] ?? '')) && !(row?.[w.dateColumn] instanceof Date)) {
      untimed += 1
      continue
    }
    timed += 1
    hours[d.getHours()].push(row)
  }
  const values = hours.map((h) => measure(w, h))
  const peak = values.indexOf(Math.max(...values))
  const total = values.reduce((s, v) => s + v, 0)
  const work = values.slice(10, 19).reduce((s, v) => s + v, 0)
  return { ready: true, values, peak: total ? peak : null, timed, untimed, inHours: total ? (work / total) * 100 : null }
}

/** 4. Days in a row the daily goal was met. */
export function streakData(w, rows, { now = new Date(), dateOrder = 'DMY', lookback = 120 } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const goal = Number(w.goal) > 0 ? Number(w.goal) : 1
  const days = byDay(rows, w.dateColumn, dateOrder)
  const list = []
  for (let i = lookback - 1; i >= 0; i--) {
    const d = addDays(sod(now), -i)
    const value = measure(w, days.get(d.getTime()) || [])
    const rest = w.skipSundays !== false && d.getDay() === 0
    list.push({ day: d, value, state: value >= goal ? 'hit' : rest ? 'rest' : i === 0 ? 'pending' : 'miss' })
  }
  // The current run, back from today -- today not yet reached does not end it.
  let current = 0
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i].state
    if (s === 'hit') current += 1
    else if (s === 'rest' || s === 'pending') continue
    else break
  }
  let best = 0
  let run = 0
  for (const x of list) {
    if (x.state === 'hit') best = Math.max(best, ++run)
    else if (x.state === 'miss') run = 0
  }
  const recent = list.slice(-30)
  return { ready: true, goal, current, best, recent, hitRate: (recent.filter((x) => x.state === 'hit').length / Math.max(1, recent.filter((x) => x.state !== 'rest').length)) * 100 }
}

/** 5. Shares now against shares in the period before. */
export function mixShiftData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn || !w?.groupBy) return { ready: false }
  const n = Number(w.days) > 0 ? Number(w.days) : 30
  const end = sod(now)
  const cur = groupRowsBy(inRange(rows, w.dateColumn, addDays(end, -n + 1), end, dateOrder), w.groupBy, w, dateOrder)
  const prev = groupRowsBy(inRange(rows, w.dateColumn, addDays(end, -2 * n + 1), addDays(end, -n), dateOrder), w.groupBy, w, dateOrder)
  const names = new Set([...cur.keys(), ...prev.keys()])
  const vals = [...names].map((name) => ({ name, now: measure(w, cur.get(name) || []), before: measure(w, prev.get(name) || []) }))
  const totalNow = vals.reduce((s, v) => s + v.now, 0)
  const totalBefore = vals.reduce((s, v) => s + v.before, 0)
  vals.sort((a, b) => b.now - a.now || b.before - a.before)
  let shown = vals.slice(0, 6)
  const rest = vals.slice(6)
  if (rest.length) shown.push({ name: `Other (${rest.length})`, now: rest.reduce((s, v) => s + v.now, 0), before: rest.reduce((s, v) => s + v.before, 0), other: true })
  shown = shown.map((v) => {
    const shareNow = totalNow ? (v.now / totalNow) * 100 : 0
    const shareBefore = totalBefore ? (v.before / totalBefore) * 100 : 0
    return { ...v, shareNow, shareBefore, points: shareNow - shareBefore }
  })
  return { ready: true, days: n, groups: shown, totalNow, totalBefore }
}

/** 6. The milestones, reached and next. */
export function milestonesData(w, rows) {
  const steps = [...new Set(String(w?.milestones || '').split(/[,\s]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0))].sort((a, b) => a - b)
  if (!steps.length) return { ready: false }
  const value = measure(w, rows)
  const next = steps.find((s) => s > value) ?? null
  const prevStep = [...steps].reverse().find((s) => s <= value) ?? 0
  return {
    ready: true,
    value,
    steps: steps.map((s) => ({ at: s, reached: value >= s })),
    next,
    toNext: next === null ? 0 : next - value,
    progress: next === null ? 100 : ((value - prevStep) / (next - prevStep)) * 100,
    overall: (value / steps[steps.length - 1]) * 100,
  }
}

/** 7. Time from start to done, against a promise. */
export const SLA_BUCKETS = [
  { label: '< 1 h', max: 1 },
  { label: '1–4 h', max: 4 },
  { label: '4–24 h', max: 24 },
  { label: '1–3 d', max: 72 },
  { label: '3 d +', max: Infinity },
]
export function slaData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.startColumn || !w?.endColumn) return { ready: false }
  const promise = Number(w.slaHours) > 0 ? Number(w.slaHours) : 24
  const done = []
  let open = 0
  let openLate = 0
  for (const row of rows || []) {
    const a = toDate(row?.[w.startColumn], dateOrder)
    if (!a) continue
    const b = toDate(row?.[w.endColumn], dateOrder)
    if (!b) {
      open += 1
      if ((now - a) / 3600000 > promise) openLate += 1
      continue
    }
    const h = (b - a) / 3600000
    if (h >= 0) done.push(h)
  }
  const sorted = [...done].sort((x, y) => x - y)
  const within = done.filter((h) => h <= promise).length
  return {
    ready: true,
    promise,
    done: done.length,
    within,
    withinPct: done.length ? (within / done.length) * 100 : null,
    median: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    open,
    openLate,
    buckets: SLA_BUCKETS.map((b, i) => ({ ...b, count: done.filter((h) => h < b.max && h >= (SLA_BUCKETS[i - 1]?.max ?? -Infinity)).length })),
  }
}

/** Hours, said: "45 min", "6.5 h", "3.2 d". */
export function hoursText(h) {
  if (h === null || h === undefined || !Number.isFinite(h)) return '—'
  if (h < 1) return `${Math.round(h * 60)} min`
  if (h < 48) return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`
  return `${(h / 24).toFixed(1)} d`
}

/** 8. Each group's distance from a baseline. */
export function divergingData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const groups = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => ({ name, value: measure(w, r) }))
  if (!groups.length) return { ready: true, bars: [], base: 0 }
  const values = groups.map((g) => g.value)
  const base =
    w.baseline === 'median' ? median(values) : w.baseline === 'target' && Number.isFinite(Number(w.target)) && w.target !== '' ? Number(w.target) : values.reduce((s, v) => s + v, 0) / values.length
  const bars = groups.map((g) => ({ ...g, diff: g.value - base, pct: base ? ((g.value - base) / Math.abs(base)) * 100 : null })).sort((a, b) => b.diff - a.diff)
  const max = Number(w.maxRows) > 0 ? Number(w.maxRows) : 15
  const shown = bars.length > max ? [...bars.slice(0, Math.ceil(max / 2)), ...bars.slice(-Math.floor(max / 2))] : bars
  return { ready: true, base, bars: shown, hidden: bars.length - shown.length, spread: Math.max(...shown.map((b) => Math.abs(b.diff)), 1) }
}

/** Dense ranks, biggest first: equal figures share a rank. */
function ranksOf(map) {
  const distinct = [...new Set([...map.values()])].sort((a, b) => b - a)
  return new Map([...map.entries()].map(([k, v]) => [k, distinct.indexOf(v) + 1]))
}

/** 9. Rank now against rank in the period before. */
export function rankShiftData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn || !w?.groupBy) return { ready: false }
  const n = Number(w.days) > 0 ? Number(w.days) : 30
  const end = sod(now)
  const cur = groupRowsBy(inRange(rows, w.dateColumn, addDays(end, -n + 1), end, dateOrder), w.groupBy, w, dateOrder)
  const prev = groupRowsBy(inRange(rows, w.dateColumn, addDays(end, -2 * n + 1), addDays(end, -n), dateOrder), w.groupBy, w, dateOrder)
  const curVals = new Map([...cur.entries()].map(([k, r]) => [k, measure(w, r)]))
  const prevVals = new Map([...prev.entries()].map(([k, r]) => [k, measure(w, r)]))
  const rc = ranksOf(curVals)
  const rp = ranksOf(prevVals)
  const max = Number(w.maxRows) > 0 ? Number(w.maxRows) : 10
  const list = [...curVals.entries()]
    .map(([name, value]) => ({ name, value, rank: rc.get(name), before: rp.get(name) ?? null }))
    .map((x) => ({ ...x, moved: x.before === null ? null : x.before - x.rank }))
    .sort((a, b) => a.rank - b.rank || collator.compare(a.name, b.name))
  const dropped = [...prevVals.keys()].filter((k) => !curVals.has(k))
  return { ready: true, days: n, rows: list.slice(0, max), hidden: Math.max(0, list.length - max), dropped }
}

/** An axis over the values' own range, padded a tenth each side. */
function span(axis, values) {
  const v = values.filter(Number.isFinite)
  let lo = v.length ? Math.min(...v) : 0
  let hi = v.length ? Math.max(...v) : 1
  if (hi === lo) {
    lo -= Math.abs(lo) * 0.1 || 1
    hi += Math.abs(hi) * 0.1 || 1
  }
  const pad = (hi - lo) * 0.12
  return { [`min${axis.toUpperCase()}`]: lo - pad, [`max${axis.toUpperCase()}`]: hi + pad }
}

/** 10. Two measures per group, split at their medians. */
export function quadrantData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const dots = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => ({ name, x: measure(w, r), y: measure(w, r, 'y') }))
  const mx = median(dots.map((d) => d.x)) ?? 0
  const my = median(dots.map((d) => d.y)) ?? 0
  const names = String(w.quadrantLabels || 'Stars, High Y only, High X only, Laggards').split(',').map((s) => s.trim())
  const quad = (d) => (d.y >= my ? (d.x >= mx ? 0 : 1) : d.x >= mx ? 2 : 3)
  return {
    ready: true,
    dots: dots.map((d) => ({ ...d, quadrant: quad(d) })),
    mx,
    my,
    names: [0, 1, 2, 3].map((i) => names[i] || ''),
    // Each axis over the figures' own range, padded -- from zero, a set of
    // averages all near one lakh sat in a line along the top edge.
    ...span('x', dots.map((d) => d.x)),
    ...span('y', dots.map((d) => d.y)),
    counts: [0, 1, 2, 3].map((q) => dots.filter((d) => quad(d) === q).length),
  }
}

/** 11. How much rides on the top few. */
export function concentrationData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const vals = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => ({ name, value: measure(w, r) })).filter((v) => v.value > 0).sort((a, b) => b.value - a.value)
  const total = vals.reduce((s, v) => s + v.value, 0)
  if (!total) return { ready: true, groups: 0, empty: true }
  let run = 0
  const curve = vals.map((v) => {
    run += v.value
    return { name: v.name, value: v.value, share: (v.value / total) * 100, cumulative: (run / total) * 100 }
  })
  const top = (k) => curve[Math.min(k, curve.length) - 1]?.cumulative ?? 0
  return {
    ready: true,
    groups: curve.length,
    curve,
    top1: top(1),
    top3: top(3),
    top5: top(5),
    n80: curve.findIndex((c) => c.cumulative >= 80) + 1,
    leaders: curve.slice(0, 5),
  }
}

/** 12. When each group last added a row. */
export function freshnessData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy || !w?.dateColumn) return { ready: false }
  const warn = Number(w.warnDays) >= 0 && w.warnDays !== '' ? Number(w.warnDays) : 2
  const alarm = Number(w.alarmDays) > 0 ? Number(w.alarmDays) : 7
  const today = sod(now)
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => {
    let last = null
    for (const row of r) {
      const d = toDate(row?.[w.dateColumn], dateOrder)
      if (d && sod(d) <= today && (!last || d > last)) last = d
    }
    const days = last ? daysBetween(last, today) : null
    return { name, last, days, rows: r.length, state: days === null ? 'none' : days >= alarm ? 'red' : days >= warn ? 'amber' : 'green' }
  })
  list.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity) || collator.compare(a.name, b.name))
  return { ready: true, list, counts: { green: list.filter((x) => x.state === 'green').length, amber: list.filter((x) => x.state === 'amber').length, red: list.filter((x) => x.state === 'red' || x.state === 'none').length } }
}

/** 13. Each group against its own target. */
export function groupTargetsData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const uniform = w.target !== '' && w.target !== null && w.target !== undefined && Number(w.target) > 0 ? Number(w.target) : null
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => {
    let target = uniform
    if (w.targetColumn) {
      const nums = r.map((row) => Number(String(row?.[w.targetColumn] ?? '').replace(/[,₹\s]/g, ''))).filter((n) => Number.isFinite(n) && n > 0)
      if (nums.length) target = w.targetMode === 'sum' ? nums.reduce((s, n) => s + n, 0) : nums[0]
    }
    const actual = measure(w, r)
    return { name, actual, target, pct: target ? (actual / target) * 100 : null }
  })
  list.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.actual - a.actual)
  const withTarget = list.filter((x) => x.target)
  const totalTarget = withTarget.reduce((s, x) => s + x.target, 0)
  const totalActual = withTarget.reduce((s, x) => s + x.actual, 0)
  return { ready: true, list, achieved: list.filter((x) => x.pct !== null && x.pct >= 100).length, overall: totalTarget ? (totalActual / totalTarget) * 100 : null, missingTargets: list.length - withTarget.length }
}

/** 14. This month's running total against last month's. */
export function mtdData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const y = now.getFullYear()
  const m = now.getMonth()
  const today = now.getDate()
  const lenPrev = new Date(y, m, 0).getDate()
  const lenCur = new Date(y, m + 1, 0).getDate()
  const days = byDay(rows, w.dateColumn, dateOrder)
  const run = (year, month, upTo) => {
    const out = []
    let acc = 0
    let soFar = []
    for (let d = 1; d <= upTo; d++) {
      const r = days.get(new Date(year, month, d).getTime()) || []
      if (additive(w)) acc += measure(w, r)
      else {
        soFar = soFar.concat(r)
        acc = measure(w, soFar)
      }
      out.push(acc)
    }
    return out
  }
  const current = run(y, m, today)
  const previous = run(y, m - 1, lenPrev)
  const mtd = current[current.length - 1] ?? 0
  const lmtd = previous[Math.min(today, lenPrev) - 1] ?? 0
  return { ready: true, current, previous, lenCur, lenPrev, today, mtd, lmtd, lastMonthTotal: previous[previous.length - 1] ?? 0, change: lmtd ? ((mtd - lmtd) / Math.abs(lmtd)) * 100 : null }
}

const keyOf = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return ''
  const digits = s.replace(/\D/g, '')
  // A phone number written three ways is one person.
  return digits.length >= 10 && digits.length / s.replace(/\s/g, '').length > 0.7 ? digits.slice(-10) : s.toLowerCase()
}

function keyCounts(w, rows) {
  const map = new Map()
  for (const row of rows || []) {
    const k = keyOf(row?.[w.keyColumn])
    if (!k) continue
    if (!map.has(k)) map.set(k, { key: k, count: 0, label: '', sample: String(row?.[w.keyColumn] ?? '').trim() })
    const e = map.get(k)
    e.count += 1
    if (!e.label && w.labelColumn) e.label = String(row?.[w.labelColumn] ?? '').trim()
  }
  return [...map.values()]
}

/** 15. First-timers against people who came back. */
export function repeatData(w, rows) {
  if (!w?.keyColumn) return { ready: false }
  const keys = keyCounts(w, rows)
  const repeaters = keys.filter((k) => k.count > 1).sort((a, b) => b.count - a.count)
  const once = keys.length - repeaters.length
  return {
    ready: true,
    people: keys.length,
    once,
    repeat: repeaters.length,
    repeatRate: keys.length ? (repeaters.length / keys.length) * 100 : 0,
    repeatRows: repeaters.reduce((s, k) => s + k.count, 0),
    top: repeaters.slice(0, 8),
    byVisits: [1, 2, 3, 4].map((n) => ({ label: n === 4 ? '4+' : String(n), count: keys.filter((k) => (n === 4 ? k.count >= 4 : k.count === n)).length })),
  }
}

/** 16. The same key entered more than once. */
export function duplicatesData(w, rows) {
  if (!w?.keyColumn) return { ready: false }
  const keys = keyCounts(w, rows)
  const dupes = keys.filter((k) => k.count > 1).sort((a, b) => b.count - a.count)
  const blank = (rows || []).filter((r) => !filled(r?.[w.keyColumn])).length
  return { ready: true, total: (rows || []).length, unique: keys.length, dupes: dupes.length, extraRows: dupes.reduce((s, k) => s + k.count - 1, 0), blank, top: dupes.slice(0, 10) }
}

/** 17. Two sides across categories. */
export function tornadoData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy || !w?.splitColumn) return { ready: false }
  const sides = new Map()
  for (const row of rows || []) {
    const v = String(row?.[w.splitColumn] ?? '').trim()
    if (v) sides.set(v, (sides.get(v) || 0) + 1)
  }
  const common = [...sides.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v)
  const left = String(w.leftValue || '').trim() || common[0] || ''
  const right = String(w.rightValue || '').trim() || common.find((v) => v !== left) || ''
  const same = (row, side) => String(row?.[w.splitColumn] ?? '').trim().toLowerCase() === side.toLowerCase()
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => ({
    name,
    left: measure(w, r.filter((row) => same(row, left))),
    right: measure(w, r.filter((row) => same(row, right))),
  }))
  list.sort((a, b) => b.left + b.right - (a.left + a.right))
  const max = Number(w.maxRows) > 0 ? Number(w.maxRows) : 12
  const shown = list.slice(0, max)
  return {
    ready: true,
    left,
    right,
    rows: shown,
    hidden: list.length - shown.length,
    scale: Math.max(1, ...shown.map((r) => Math.max(r.left, r.right))),
    totals: { left: shown.reduce((s, r) => s + r.left, 0), right: shown.reduce((s, r) => s + r.right, 0) },
  }
}

/** 18. This period against the best ever. */
export function recordData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const grain = w.grain || 'day'
  const start = (d) =>
    grain === 'month' ? new Date(d.getFullYear(), d.getMonth(), 1) : grain === 'week' ? addDays(sod(d), -weekdayIdx(d)) : sod(d)
  const buckets = new Map()
  for (const row of rows || []) {
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d || sod(d) > sod(now)) continue
    const k = start(d).getTime()
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k).push(row)
  }
  const list = [...buckets.entries()].map(([k, r]) => ({ at: new Date(k), value: measure(w, r) }))
  const currentAt = start(now).getTime()
  const current = list.find((b) => b.at.getTime() === currentAt)?.value ?? 0
  const past = list.filter((b) => b.at.getTime() !== currentAt)
  const best = past.reduce((b, x) => (!b || x.value > b.value ? x : b), null)
  const all = [...past.map((b) => b.value), current].sort((a, b) => b - a)
  return {
    ready: true,
    grain,
    current,
    best,
    ofRecord: best && best.value ? (current / best.value) * 100 : null,
    isRecord: !!best && current > best.value,
    rank: all.indexOf(current) + 1,
    periods: all.length,
    average: past.length ? past.reduce((s, b) => s + b.value, 0) / past.length : null,
  }
}

/** 19. A light per group. */
export function lightsData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const high = w.highIsGood !== false
  const good = w.good === '' || w.good === null || w.good === undefined ? null : Number(w.good)
  const warn = w.warn === '' || w.warn === null || w.warn === undefined ? null : Number(w.warn)
  const colourOf = (v) => {
    if (good === null) return 'grey'
    const past = (t) => (high ? v >= t : v <= t)
    if (past(good)) return 'green'
    if (warn !== null && past(warn)) return 'amber'
    return 'red'
  }
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => {
    const value = measure(w, r)
    return { name, value, light: colourOf(value) }
  })
  const order = { red: 0, amber: 1, green: 2, grey: 3 }
  list.sort((a, b) => order[a.light] - order[b.light] || (high ? a.value - b.value : b.value - a.value) || collator.compare(a.name, b.name))
  return { ready: true, list, needsThresholds: good === null, counts: { red: list.filter((x) => x.light === 'red').length, amber: list.filter((x) => x.light === 'amber').length, green: list.filter((x) => x.light === 'green').length } }
}

/** 20. Weeks by weekday. */
export function weekGridData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const weeks = Number(w.weeks) > 0 ? Math.min(52, Number(w.weeks)) : 12
  const days = byDay(rows, w.dateColumn, dateOrder)
  const thisMonday = addDays(sod(now), -weekdayIdx(now))
  const grid = []
  for (let i = 0; i < weeks; i++) {
    const monday = addDays(thisMonday, -7 * i)
    const cells = WEEKDAY_SHORT.map((_, j) => {
      const d = addDays(monday, j)
      return { day: d, value: d > sod(now) ? null : measure(w, days.get(d.getTime()) || []) }
    })
    grid.push({ monday, cells, total: additive(w) ? cells.reduce((s, c) => s + (c.value || 0), 0) : null })
  }
  const max = Math.max(1, ...grid.flatMap((r) => r.cells.map((c) => c.value || 0)))
  return { ready: true, grid, max }
}

/** The yyyy-mm-dd for a day -- the page's date conditions read it. */
export const dayInput = (d) => toDateInput(d)
