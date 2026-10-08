// ---------------------------------------------------------------------
// Twenty more decision visuals
// ---------------------------------------------------------------------
// Same shape as lib/moreVisuals.js -- a SPEC (the editor's fields, the
// defaults) and a DATA function (rows in, what to draw out) -- for twenty
// questions none of the others answers. Pure.
//
// Its imports stay below config.js: config lists these widgets (through
// lib/visualRegistry.js), so anything here that reached back to config --
// visualWidgets.js does, through kpiValue.js -- would be a loop, and the
// add bar would read this file's specs before they exist.

import { toDate } from './dataUtils.js'
import { toDateInput } from './datePresets.js'
import {
  DAY_MS,
  WEEKDAY_SHORT,
  addDays,
  additive,
  byDay,
  collator,
  daysBetween,
  filled,
  groupRowsBy,
  inRange,
  measure,
  median,
  quantile,
  sod,
  weekdayIdx,
} from './moreVisuals.js'

const M = { kind: 'measure' }
// The ageing ladder's bands and colours ("7, 15, 30" -> 0-7, 8-15, 16-30,
// 30+), the same reading of the same text, without its import.
const HEAT = ['#16a34a', '#65a30d', '#ca8a04', '#ea580c', '#dc2626', '#991b1b']
export function ageBands(spec) {
  const edges = [...new Set(String(spec || '7, 15, 30, 60').split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0))]
    .map(Math.round)
    .sort((a, b) => a - b)
  const bands = []
  let lo = 0
  for (const hi of edges) {
    bands.push({ lo, hi, label: `${lo}–${hi} d` })
    lo = hi + 1
  }
  bands.push({ lo, hi: null, label: `${Math.max(0, lo - 1)}+ d` })
  const last = bands.length - 1
  return bands.map((b, i) => ({ ...b, color: HEAT[last < 1 ? 0 : Math.round((i / last) * (HEAT.length - 1))] }))
}
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const mean = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null)
const sd = (v) => {
  const m = mean(v)
  return v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) : 0
}
const num = (v) => {
  const n = Number(String(v ?? '').replace(/[,₹\s%]/g, ''))
  return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null
}
/** Does a cell match "equals this value", or "is filled" when no value is given? */
const cellIs = (cell, value) =>
  String(value ?? '').trim() === '' ? filled(cell) : String(cell ?? '').trim().toLowerCase() === String(value).trim().toLowerCase()

export const EXTRA_VISUALS = {
  stagetime: {
    label: 'Lead Time by Group',
    icon: '⏲️',
    hint: 'Days from one date to the next — booking to delivery, enquiry to booking — for each branch, DSE or model',
    fields: [
      { key: 'startColumn', kind: 'date', label: 'From (date)' },
      { key: 'endColumn', kind: 'date', label: 'To (date)', which: 1 },
      { key: 'groupBy', kind: 'group', label: 'Per' },
      { key: 'targetDays', kind: 'number', label: 'Should take at most (days)' },
    ],
    height: 340,
  },
  statusage: {
    label: 'Status × Age',
    icon: '🧮',
    hint: 'How old the rows in each status are — "Pending: 12 over a month"',
    fields: [
      { key: 'statusColumn', kind: 'column', label: 'Status column', pick: 'status' },
      { key: 'dateColumn', kind: 'date', label: 'Age from (date)' },
      { key: 'bands', kind: 'text', label: 'Age bands (days)', def: '7, 15, 30, 60' },
    ],
    height: 300,
  },
  forecast: {
    label: 'Trend Forecast',
    icon: '🔮',
    hint: 'Where the daily trend is heading — the next days from the trend so far, with a likely range',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      M,
      { key: 'lookback', kind: 'number', label: 'Learn from the last (days)', def: 60 },
      { key: 'horizon', kind: 'number', label: 'Forecast (days)', def: 14 },
    ],
    height: 320,
  },
  seasonal: {
    label: 'Month-of-Year Pattern',
    icon: '🌦️',
    hint: 'Which months of the year run hot and cold — every year averaged, 100 being a normal month',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M],
    height: 280,
  },
  yoy: {
    label: 'This Year vs Last',
    icon: '📊',
    hint: 'Month by month against the same month last year, and the year so far against last year’s',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      M,
      { key: 'financialYear', kind: 'toggle', label: 'Financial year (April to March)', def: true },
    ],
    height: 300,
  },
  bridge: {
    label: 'Change Explained',
    icon: '🌉',
    hint: 'Up 120 on the last period — which branches, models or DSEs made the difference, step by step',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      { key: 'groupBy', kind: 'group', label: 'Explained by' },
      M,
      { key: 'days', kind: 'number', label: 'Days in each period', def: 30 },
    ],
    height: 320,
  },
  venn: {
    label: 'Overlap',
    icon: '◎',
    hint: 'How many have both, one or neither — finance and exchange, test ride and booking',
    fields: [
      { key: 'aColumn', kind: 'column', label: 'First: column' },
      { key: 'aValue', kind: 'text', label: 'First: equals', hint: 'Blank: the cell is filled' },
      { key: 'aLabel', kind: 'text', label: 'First: called' },
      { key: 'bColumn', kind: 'column', label: 'Second: column' },
      { key: 'bValue', kind: 'text', label: 'Second: equals', hint: 'Blank: the cell is filled' },
      { key: 'bLabel', kind: 'text', label: 'Second: called' },
    ],
    height: 280,
  },
  control: {
    label: 'Control Chart',
    icon: '📉',
    hint: 'The daily figure against its own normal band — the days that were really unusual, not just different',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M, { key: 'days', kind: 'number', label: 'Days', def: 60 }],
    height: 320,
  },
  anomalies: {
    label: 'Unusual Today',
    icon: '🚨',
    hint: 'Which branch, DSE or model is far off its own normal — today or this week',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'Watch each' },
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      M,
      { key: 'window', kind: 'select', label: 'Compare', def: 'week', options: [
        { value: 'day', label: 'Today against a usual day' },
        { value: 'week', label: 'The last 7 days against a usual week' },
      ] },
      { key: 'baselineDays', kind: 'number', label: 'Usual = the previous (days)', def: 56 },
      { key: 'threshold', kind: 'number', label: 'Flag beyond (%)', def: 30 },
    ],
    height: 320,
  },
  percentiles: {
    label: 'Number Spread',
    icon: '📏',
    hint: 'The low, typical and high of a number — discounts, delivery days, ticket size — at a glance',
    fields: [
      { key: 'column', kind: 'column', label: 'Number column', pick: 'amount' },
      { key: 'unit', kind: 'text', label: 'Unit', hint: 'e.g. days, ₹, km' },
    ],
    height: 240,
  },
  due: {
    label: 'Due & Overdue',
    icon: '📌',
    hint: 'Follow-ups, renewals, deliveries — what is overdue, due today, tomorrow and this week',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Due date' },
      { key: 'closedColumn', kind: 'column', label: 'Done when filled', optional: true },
      { key: 'labelColumn', kind: 'column', label: 'Show each as', optional: true },
      { key: 'days', kind: 'number', label: 'Look ahead (days)', def: 7 },
    ],
    height: 340,
  },
  anniversary: {
    label: 'Coming Anniversaries',
    icon: '🎂',
    hint: 'Purchase anniversaries, birthdays, policy dates coming up — the reason to call, before the day',
    fields: [
      { key: 'dateColumn', kind: 'date', label: 'Date (any year)' },
      { key: 'labelColumn', kind: 'column', label: 'Show each as', optional: true },
      { key: 'days', kind: 'number', label: 'Look ahead (days)', def: 30 },
    ],
    height: 340,
  },
  journey: {
    label: 'Journey Funnel',
    icon: '🛣️',
    hint: 'Enquiry → test ride → booking → delivery, from date columns: how many reach each step, and how long it takes',
    fields: [{ key: 'steps', kind: 'columns', label: 'Steps, in order', hint: 'A column per step — reached when it is filled' }],
    height: 320,
  },
  podium: {
    label: 'Podium',
    icon: '🥇',
    hint: 'The top three on a podium, the next few beneath — for a board people walk past',
    fields: [{ key: 'groupBy', kind: 'group', label: 'Rank' }, M, { key: 'more', kind: 'number', label: 'Also list', def: 5 }],
    height: 320,
  },
  punchcard: {
    label: 'Day × Hour Punchcard',
    icon: '🕰️',
    hint: 'Which weekday and hour are busiest — the slot to staff, the slot to call',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date & time column' }, M],
    height: 300,
  },
  momentum: {
    label: 'Momentum',
    icon: '🚀',
    hint: 'The last 7 days against the 28-day pace — speeding up, steady or slowing down',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M],
    height: 240,
  },
  marimekko: {
    label: 'Mosaic',
    icon: '🧱',
    hint: 'A mix within a mix — each branch as wide as its share, each column split by model',
    fields: [
      { key: 'groupBy', kind: 'group', label: 'Columns (width)' },
      { key: 'splitColumn', kind: 'column', label: 'Split each by' },
      M,
      { key: 'maxGroups', kind: 'number', label: 'Most columns', def: 8 },
    ],
    height: 340,
  },
  monthcal: {
    label: 'Month Calendar',
    icon: '📅',
    hint: 'A real month calendar with each day’s figure — and a goal ticked off day by day',
    fields: [{ key: 'dateColumn', kind: 'date', label: 'Date column' }, M, { key: 'goal', kind: 'number', label: 'Daily goal' }],
    height: 330,
  },
  newcomers: {
    label: 'Newcomers',
    icon: '🌱',
    hint: 'New customers against returning ones, period by period — is the base growing?',
    fields: [
      { key: 'keyColumn', kind: 'column', label: 'Who it is', pick: 'key' },
      { key: 'dateColumn', kind: 'date', label: 'Date column' },
      { key: 'grain', kind: 'select', label: 'Each bar is', def: 'week', options: [
        { value: 'week', label: 'A week' },
        { value: 'month', label: 'A month' },
      ] },
      { key: 'periods', kind: 'number', label: 'How many', def: 12 },
    ],
    height: 300,
  },
  chase: {
    label: 'Chase Board',
    icon: '🏁',
    hint: 'How many each needs to pass the one above — the next goal for everyone, not just the leader',
    fields: [{ key: 'groupBy', kind: 'group', label: 'Rank' }, M, { key: 'maxRows', kind: 'number', label: 'Most rows', def: 10 }],
    height: 340,
  },
}

// =====================================================================
// 1. Lead time by group
// =====================================================================
export function stageTimeData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.startColumn || !w?.endColumn || !w?.groupBy) return { ready: false }
  const all = []
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()]
    .map(([name, r]) => {
      const d = []
      for (const row of r) {
        const a = toDate(row?.[w.startColumn], dateOrder)
        const b = toDate(row?.[w.endColumn], dateOrder)
        if (a && b && b >= a) d.push((b - a) / DAY_MS)
      }
      all.push(...d)
      const sorted = [...d].sort((x, y) => x - y)
      return { name, count: d.length, median: quantile(sorted, 0.5), p90: quantile(sorted, 0.9), avg: mean(d) }
    })
    .filter((g) => g.count > 0)
    .sort((a, b) => b.median - a.median)
  const target = Number(w.targetDays) > 0 ? Number(w.targetDays) : null
  return {
    ready: true,
    list,
    overall: quantile([...all].sort((x, y) => x - y), 0.5),
    target,
    over: target === null ? null : all.filter((x) => x > target).length,
    total: all.length,
    max: Math.max(1, target || 0, ...list.map((g) => g.p90 ?? g.median)),
  }
}

// =====================================================================
// 2. Status × age
// =====================================================================
export function statusAgeData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.statusColumn || !w?.dateColumn) return { ready: false }
  const bands = ageBands(w.bands)
  const statuses = new Map()
  for (const row of rows || []) {
    const st = String(row?.[w.statusColumn] ?? '').trim() || '(blank)'
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d) continue
    const age = Math.max(0, daysBetween(d, now))
    const i = bands.findIndex((b) => age >= b.lo && (b.hi === null || age <= b.hi))
    if (!statuses.has(st)) statuses.set(st, Array(bands.length).fill(0))
    statuses.get(st)[i] += 1
  }
  const matrix = [...statuses.entries()]
    .map(([status, counts]) => ({ status, counts, total: counts.reduce((s, n) => s + n, 0) }))
    .sort((a, b) => b.total - a.total)
  return { ready: true, bands, matrix, max: Math.max(1, ...matrix.flatMap((m) => m.counts)) }
}

/** The page conditions for one cell of the status × age grid. */
export function statusAgeConditions(w, status, band, now = new Date()) {
  const day = (n) => toDateInput(addDays(sod(now), -n))
  return [
    { tab: w.tab, column: w.statusColumn, operator: status === '(blank)' ? 'is_empty' : 'equals', value: status === '(blank)' ? '' : status, value2: '' },
    { tab: w.tab, column: w.dateColumn, operator: 'date_between', value: band.hi === null ? '' : day(band.hi), value2: day(band.lo) },
  ]
}

// =====================================================================
// 3. Trend forecast
// =====================================================================
export function forecastData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const look = Math.min(365, Number(w.lookback) > 6 ? Number(w.lookback) : 60)
  const horizon = Math.min(90, Number(w.horizon) > 0 ? Number(w.horizon) : 14)
  const days = byDay(rows, w.dateColumn, dateOrder)
  // Learn from complete days only: today is still being written.
  const history = Array.from({ length: look }, (_, i) => {
    const d = addDays(sod(now), -look + i)
    return { day: d, value: measure(w, days.get(d.getTime()) || []) }
  })
  const n = history.length
  const xs = history.map((_, i) => i)
  const ys = history.map((h) => h.value)
  const mx = mean(xs)
  const my = mean(ys)
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0)
  const slope = sxx ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / sxx : 0
  const intercept = my - slope * mx
  const fit = (i) => intercept + slope * i
  const residual = sd(ys.map((y, i) => y - fit(i)))
  const ahead = Array.from({ length: horizon }, (_, k) => {
    const i = n + k
    const v = Math.max(0, fit(i))
    return { day: addDays(sod(now), k), value: v, low: Math.max(0, v - 1.96 * residual), high: v + 1.96 * residual }
  })
  return {
    ready: true,
    history,
    ahead,
    perWeek: slope * 7,
    nextTotal: ahead.reduce((s, a) => s + a.value, 0),
    direction: Math.abs(slope * 7) < Math.max(0.5, my * 0.05) ? 'flat' : slope > 0 ? 'up' : 'down',
    average: my,
  }
}

// =====================================================================
// 4. Month-of-year pattern
// =====================================================================
export function seasonalData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const byYm = new Map()
  for (const row of rows || []) {
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d) continue
    const k = `${d.getFullYear()}-${d.getMonth()}`
    if (!byYm.has(k)) byYm.set(k, [])
    byYm.get(k).push(row)
  }
  const perMonth = Array.from({ length: 12 }, () => [])
  const years = new Set()
  for (const [k, r] of byYm) {
    const [y, m] = k.split('-').map(Number)
    years.add(y)
    perMonth[m].push(measure(w, r))
  }
  const avg = perMonth.map((v) => mean(v))
  const known = avg.filter((v) => v !== null)
  const overall = mean(known) || 0
  const index = avg.map((v) => (v === null || !overall ? null : (v / overall) * 100))
  const best = index.indexOf(Math.max(...index.filter((v) => v !== null)))
  const worst = index.indexOf(Math.min(...index.filter((v) => v !== null)))
  return { ready: true, index, avg, years: years.size, months: known.length, best: known.length ? best : null, worst: known.length ? worst : null, MONTH }
}

// =====================================================================
// 5. This year vs last
// =====================================================================
export function yoyData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const fy = w.financialYear !== false
  const startMonth = fy ? 3 : 0
  const thisStartYear = fy ? (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) : now.getFullYear()
  const slot = (d) => {
    const y = fy ? (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1) : d.getFullYear()
    return { year: y, idx: (d.getMonth() - startMonth + 12) % 12 }
  }
  const cur = Array.from({ length: 12 }, () => [])
  const prev = Array.from({ length: 12 }, () => [])
  const nowSlot = slot(now)
  let ytdPrev = []
  for (const row of rows || []) {
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d || sod(d) > sod(now)) continue
    const s = slot(d)
    if (s.year === thisStartYear) cur[s.idx].push(row)
    else if (s.year === thisStartYear - 1) {
      prev[s.idx].push(row)
      // The same stretch of last year: up to this month, and this day in it.
      if (s.idx < nowSlot.idx || (s.idx === nowSlot.idx && d.getDate() <= now.getDate())) ytdPrev.push(row)
    }
  }
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = (startMonth + i) % 12
    const future = i > nowSlot.idx
    const a = future ? null : measure(w, cur[i])
    const b = measure(w, prev[i])
    return { label: MONTH[m], now: a, before: b, change: a !== null && b ? ((a - b) / Math.abs(b)) * 100 : null }
  })
  const ytd = measure(w, cur.slice(0, nowSlot.idx + 1).flat())
  const lytd = measure(w, ytdPrev)
  return {
    ready: true,
    months,
    ytd,
    lytd,
    change: lytd ? ((ytd - lytd) / Math.abs(lytd)) * 100 : null,
    label: fy ? `FY ${thisStartYear}-${String(thisStartYear + 1).slice(2)}` : String(thisStartYear),
    max: Math.max(1, ...months.flatMap((m) => [m.now || 0, m.before || 0])),
  }
}

// =====================================================================
// 6. Change explained
// =====================================================================
export function bridgeData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn || !w?.groupBy) return { ready: false }
  const n = Number(w.days) > 0 ? Number(w.days) : 30
  const end = sod(now)
  const cur = groupRowsBy(inRange(rows, w.dateColumn, addDays(end, -n + 1), end, dateOrder), w.groupBy, w, dateOrder)
  const prev = groupRowsBy(inRange(rows, w.dateColumn, addDays(end, -2 * n + 1), addDays(end, -n), dateOrder), w.groupBy, w, dateOrder)
  const names = new Set([...cur.keys(), ...prev.keys()])
  const deltas = [...names]
    .map((name) => ({ name, delta: measure(w, cur.get(name) || []) - measure(w, prev.get(name) || []) }))
    .filter((d) => d.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  const start = [...prev.values()].reduce((s, r) => s + measure(w, r), 0)
  const endTotal = [...cur.values()].reduce((s, r) => s + measure(w, r), 0)
  let steps = deltas.slice(0, 7)
  const rest = deltas.slice(7)
  if (rest.length) steps.push({ name: `${rest.length} others`, delta: rest.reduce((s, d) => s + d.delta, 0), other: true })
  steps = steps.sort((a, b) => b.delta - a.delta)
  let run = start
  const bars = steps.map((s) => {
    const from = run
    run += s.delta
    return { ...s, from, to: run }
  })
  return { ready: true, days: n, start, end: endTotal, bars, top: Math.max(start, endTotal, ...bars.map((b) => Math.max(b.from, b.to)), 1), additive: additive(w) }
}

// =====================================================================
// 7. Overlap
// =====================================================================
export function vennData(w, rows) {
  if (!w?.aColumn || !w?.bColumn) return { ready: false }
  let both = 0
  let onlyA = 0
  let onlyB = 0
  let neither = 0
  for (const row of rows || []) {
    const a = cellIs(row?.[w.aColumn], w.aValue)
    const b = cellIs(row?.[w.bColumn], w.bValue)
    if (a && b) both += 1
    else if (a) onlyA += 1
    else if (b) onlyB += 1
    else neither += 1
  }
  const total = both + onlyA + onlyB + neither
  const name = (col, val, label) => label || (String(val ?? '').trim() ? `${col}: ${val}` : col)
  return {
    ready: true,
    both,
    onlyA,
    onlyB,
    neither,
    total,
    aName: name(w.aColumn, w.aValue, w.aLabel),
    bName: name(w.bColumn, w.bValue, w.bLabel),
    ofA: onlyA + both ? (both / (onlyA + both)) * 100 : null,
    ofB: onlyB + both ? (both / (onlyB + both)) * 100 : null,
  }
}

/** The page conditions for one part of the overlap: both, only one, or neither. */
export function vennConditions(w, part) {
  const is = (col, val, yes) =>
    String(val ?? '').trim() === ''
      ? { tab: w.tab, column: col, operator: yes ? 'is_not_empty' : 'is_empty', value: '', value2: '' }
      : { tab: w.tab, column: col, operator: yes ? 'equals' : 'not_equals', value: String(val).trim(), value2: '' }
  const [a, b] = { both: [true, true], onlyA: [true, false], onlyB: [false, true], neither: [false, false] }[part] || [true, true]
  return [is(w.aColumn, w.aValue, a), is(w.bColumn, w.bValue, b)]
}

// =====================================================================
// 8. Control chart
// =====================================================================
export function controlData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const n = Math.min(365, Number(w.days) > 6 ? Number(w.days) : 60)
  const days = byDay(rows, w.dateColumn, dateOrder)
  const series = Array.from({ length: n }, (_, i) => {
    const d = addDays(sod(now), -n + 1 + i)
    return { day: d, value: measure(w, days.get(d.getTime()) || []) }
  })
  const values = series.map((s) => s.value)
  const m = mean(values) || 0
  const spread = sd(values)
  const ucl = m + 2 * spread
  const lcl = Math.max(0, m - 2 * spread)
  const flagged = series.map((x) => ({ ...x, out: spread > 0 && (x.value > ucl || x.value < lcl) ? (x.value > ucl ? 'high' : 'low') : null }))
  // Seven in a row on one side of the mean is a shift, not chance.
  let run = 0
  let side = 0
  let shift = null
  for (const x of flagged) {
    const sgn = x.value > m ? 1 : x.value < m ? -1 : 0
    run = sgn !== 0 && sgn === side ? run + 1 : sgn !== 0 ? 1 : 0
    side = sgn
    if (run >= 7) shift = sgn > 0 ? 'above' : 'below'
  }
  return { ready: true, series: flagged, mean: m, ucl, lcl, outs: flagged.filter((x) => x.out), shift, max: Math.max(ucl, ...values, 1) }
}

// =====================================================================
// 9. Unusual today
// =====================================================================
export function anomaliesData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy || !w?.dateColumn) return { ready: false }
  const span = w.window === 'day' ? 1 : 7
  const base = Math.max(span * 2, Number(w.baselineDays) > 0 ? Number(w.baselineDays) : 56)
  const flag = Number(w.threshold) > 0 ? Number(w.threshold) : 30
  const end = sod(now)
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()].map(([name, r]) => {
    const recent = measure(w, inRange(r, w.dateColumn, addDays(end, -span + 1), end, dateOrder))
    // The usual: the same length of window, averaged over the stretch before.
    const windows = Math.floor(base / span)
    const past = []
    for (let k = 1; k <= windows; k++) {
      const to = addDays(end, -span * k)
      past.push(measure(w, inRange(r, w.dateColumn, addDays(to, -span + 1), to, dateOrder)))
    }
    const usual = mean(past) || 0
    const change = usual ? ((recent - usual) / usual) * 100 : recent ? null : 0
    return { name, recent, usual, change, flagged: change === null ? recent > 0 : Math.abs(change) >= flag }
  })
  list.sort((a, b) => Number(b.flagged) - Number(a.flagged) || Math.abs(b.change ?? 999) - Math.abs(a.change ?? 999))
  return { ready: true, list, span, flag, flagged: list.filter((x) => x.flagged).length }
}

// =====================================================================
// 10. Number spread
// =====================================================================
export function percentilesData(w, rows) {
  if (!w?.column) return { ready: false }
  const v = (rows || []).map((r) => num(r?.[w.column])).filter((x) => x !== null).sort((a, b) => a - b)
  if (!v.length) return { ready: true, count: 0 }
  const q = (p) => quantile(v, p)
  return { ready: true, count: v.length, min: v[0], p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), max: v[v.length - 1], mean: mean(v) }
}

// =====================================================================
// 11. Due & overdue
// =====================================================================
export const DUE_BUCKETS = ['overdue', 'today', 'tomorrow', 'soon']
export function dueData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const ahead = Number(w.days) > 0 ? Number(w.days) : 7
  const today = sod(now)
  const counts = { overdue: 0, today: 0, tomorrow: 0, soon: 0 }
  const items = []
  for (const row of rows || []) {
    if (w.closedColumn && filled(row?.[w.closedColumn])) continue
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d) continue
    const days = daysBetween(today, d)
    const bucket = days < 0 ? 'overdue' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days <= ahead ? 'soon' : null
    if (!bucket) continue
    counts[bucket] += 1
    items.push({ days, day: sod(d), label: w.labelColumn ? String(row?.[w.labelColumn] ?? '').trim() : '', bucket })
  }
  items.sort((a, b) => a.days - b.days)
  return { ready: true, counts, ahead, items: items.slice(0, 40), oldestOverdue: items[0]?.days < 0 ? -items[0].days : 0 }
}

/** The page conditions for one due bucket. */
export function dueConditions(w, bucket, now = new Date()) {
  const day = (n) => toDateInput(addDays(sod(now), n))
  const ahead = Number(w.days) > 0 ? Number(w.days) : 7
  const range = { overdue: ['', day(-1)], today: [day(0), day(0)], tomorrow: [day(1), day(1)], soon: [day(2), day(ahead)] }[bucket]
  const conds = [{ tab: w.tab, column: w.dateColumn, operator: 'date_between', value: range[0], value2: range[1] }]
  if (w.closedColumn) conds.push({ tab: w.tab, column: w.closedColumn, operator: 'is_empty', value: '', value2: '' })
  return conds
}

// =====================================================================
// 12. Coming anniversaries
// =====================================================================
export function anniversaryData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const ahead = Number(w.days) > 0 ? Number(w.days) : 30
  const today = sod(now)
  const items = []
  for (const row of rows || []) {
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!d || sod(d) > today) continue
    let next = new Date(today.getFullYear(), d.getMonth(), d.getDate())
    // 29 February falls on the 28th in a year that has none.
    if (next.getMonth() !== d.getMonth()) next = new Date(today.getFullYear(), d.getMonth() + 1, 0)
    if (next < today) next = new Date(today.getFullYear() + 1, d.getMonth(), Math.min(d.getDate(), new Date(today.getFullYear() + 1, d.getMonth() + 1, 0).getDate()))
    const away = daysBetween(today, next)
    if (away > ahead) continue
    const years = next.getFullYear() - d.getFullYear()
    if (years < 1) continue
    items.push({ away, next, years, label: w.labelColumn ? String(row?.[w.labelColumn] ?? '').trim() : '' })
  }
  items.sort((a, b) => a.away - b.away || b.years - a.years)
  return {
    ready: true,
    items: items.slice(0, 50),
    total: items.length,
    today: items.filter((x) => x.away === 0).length,
    week: items.filter((x) => x.away <= 7).length,
    ahead,
  }
}

// =====================================================================
// 13. Journey funnel
// =====================================================================
export function journeyData(w, rows, { dateOrder = 'DMY' } = {}) {
  const steps = (w?.steps || []).filter(Boolean)
  if (steps.length < 2) return { ready: false }
  const list = rows || []
  const first = list.filter((r) => filled(r?.[steps[0]])).length
  let prevCount = null
  const out = steps.map((col, i) => {
    const reached = list.filter((r) => filled(r?.[col])).length
    let days = null
    if (i > 0) {
      const gaps = []
      for (const r of list) {
        const a = toDate(r?.[steps[i - 1]], dateOrder)
        const b = toDate(r?.[col], dateOrder)
        if (a && b && b >= a) gaps.push((b - a) / DAY_MS)
      }
      days = median(gaps)
    }
    const step = {
      name: col,
      reached,
      ofFirst: first ? (reached / first) * 100 : null,
      fromPrev: prevCount ? (reached / prevCount) * 100 : null,
      days,
    }
    prevCount = reached
    return step
  })
  const worst = out.slice(1).reduce((b, s, i) => (s.fromPrev !== null && (!b || s.fromPrev < b.fromPrev) ? { ...s, i: i + 1 } : b), null)
  return { ready: true, steps: out, first, worst }
}

// =====================================================================
// 14. Podium
// =====================================================================
export function podiumData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()]
    .map(([name, r]) => ({ name, value: measure(w, r) }))
    .sort((a, b) => b.value - a.value || collator.compare(a.name, b.name))
  const more = Number(w.more) >= 0 && w.more !== '' ? Number(w.more) : 5
  return { ready: true, top: list.slice(0, 3), rest: list.slice(3, 3 + more), hidden: Math.max(0, list.length - 3 - more) }
}

// =====================================================================
// 15. Day × hour punchcard
// =====================================================================
export function punchcardData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => []))
  let timed = 0
  for (const row of rows || []) {
    const raw = row?.[w.dateColumn]
    if (!/\d{1,2}:\d{2}/.test(String(raw ?? ''))) continue
    const at = toDate(raw, dateOrder)
    if (!at) continue
    timed += 1
    grid[weekdayIdx(at)][at.getHours()].push(row)
  }
  const values = grid.map((r) => r.map((cell) => measure(w, cell)))
  let peak = null
  values.forEach((r, i) => r.forEach((v, h) => {
    if (v > 0 && (!peak || v > peak.value)) peak = { day: WEEKDAY_SHORT[i], hour: h, value: v }
  }))
  const usedHours = values.flat().length ? [...Array(24).keys()].filter((h) => values.some((r) => r[h] > 0)) : []
  return {
    ready: true,
    values,
    timed,
    peak,
    max: Math.max(1, ...values.flat()),
    from: usedHours.length ? Math.max(0, Math.min(...usedHours) - 1) : 8,
    to: usedHours.length ? Math.min(23, Math.max(...usedHours) + 1) : 20,
  }
}

// =====================================================================
// 16. Momentum
// =====================================================================
export function momentumData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const days = byDay(rows, w.dateColumn, dateOrder)
  // Complete days: up to yesterday.
  const series = Array.from({ length: 35 }, (_, i) => measure(w, days.get(addDays(sod(now), -35 + i).getTime()) || []))
  const last7 = series.slice(-7)
  const last28 = series.slice(-28)
  const a7 = mean(last7) || 0
  const a28 = mean(last28) || 0
  const change = a28 ? ((a7 - a28) / a28) * 100 : null
  const ma7 = series.map((_, i) => (i < 6 ? null : mean(series.slice(i - 6, i + 1))))
  return {
    ready: true,
    a7,
    a28,
    change,
    state: change === null ? 'flat' : change >= 8 ? 'up' : change <= -8 ? 'down' : 'flat',
    series: series.slice(-28),
    ma7: ma7.slice(-28),
  }
}

// =====================================================================
// 17. Mosaic
// =====================================================================
export function marimekkoData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy || !w?.splitColumn) return { ready: false }
  const groups = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()]
    .map(([name, r]) => ({ name, rows: r, value: measure(w, r) }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value)
  const max = Number(w.maxGroups) > 0 ? Number(w.maxGroups) : 8
  const shown = groups.slice(0, max)
  const total = shown.reduce((s, g) => s + g.value, 0)
  // Segments: the commonest values of the split, the rest as Other.
  const segTotals = new Map()
  for (const g of shown) for (const [seg, r] of groupRowsBy(g.rows, w.splitColumn, {}, dateOrder)) segTotals.set(seg, (segTotals.get(seg) || 0) + measure(w, r))
  const segs = [...segTotals.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s)
  const keep = segs.slice(0, 5)
  const cols = shown.map((g) => {
    const parts = new Map(keep.map((s) => [s, 0]))
    let other = 0
    for (const [seg, r] of groupRowsBy(g.rows, w.splitColumn, {}, dateOrder)) {
      if (parts.has(seg)) parts.set(seg, measure(w, r))
      else other += measure(w, r)
    }
    const items = [...parts.entries()].map(([name, value]) => ({ name, value }))
    if (other) items.push({ name: 'Other', value: other })
    return { name: g.name, value: g.value, width: total ? (g.value / total) * 100 : 0, parts: items.map((p) => ({ ...p, share: g.value ? (p.value / g.value) * 100 : 0 })) }
  })
  return { ready: true, cols, segments: [...keep, ...(segs.length > 5 ? ['Other'] : [])], hidden: groups.length - shown.length }
}

// =====================================================================
// 18. Month calendar
// =====================================================================
export function monthCalData(w, rows, { month = null, now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.dateColumn) return { ready: false }
  const ref = month || new Date(now.getFullYear(), now.getMonth(), 1)
  const y = ref.getFullYear()
  const m = ref.getMonth()
  const len = new Date(y, m + 1, 0).getDate()
  const days = byDay(rows, w.dateColumn, dateOrder)
  const goal = Number(w.goal) > 0 ? Number(w.goal) : null
  const cells = []
  for (let i = 0; i < weekdayIdx(new Date(y, m, 1)); i++) cells.push(null)
  for (let d = 1; d <= len; d++) {
    const day = new Date(y, m, d)
    const future = day > sod(now)
    const value = future ? null : measure(w, days.get(day.getTime()) || [])
    cells.push({ day, value, today: day.getTime() === sod(now).getTime(), hit: goal === null || value === null ? null : value >= goal })
  }
  const values = cells.filter((c) => c && c.value !== null).map((c) => c.value)
  return {
    ready: true,
    month: ref,
    cells,
    goal,
    total: additive(w) ? values.reduce((s, v) => s + v, 0) : measure(w, inRange(rows, w.dateColumn, new Date(y, m, 1), new Date(y, m, len), dateOrder)),
    hits: cells.filter((c) => c?.hit).length,
    max: Math.max(1, ...values),
  }
}

// =====================================================================
// 19. Newcomers
// =====================================================================
const keyOf = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return ''
  const digits = s.replace(/\D/g, '')
  return digits.length >= 10 && digits.length / s.replace(/\s/g, '').length > 0.7 ? digits.slice(-10) : s.toLowerCase()
}
export function newcomersData(w, rows, { now = new Date(), dateOrder = 'DMY' } = {}) {
  if (!w?.keyColumn || !w?.dateColumn) return { ready: false }
  const grain = w.grain === 'month' ? 'month' : 'week'
  const periods = Math.min(52, Number(w.periods) > 0 ? Number(w.periods) : 12)
  const start = (d) => (grain === 'month' ? new Date(d.getFullYear(), d.getMonth(), 1) : addDays(sod(d), -weekdayIdx(d)))
  const visits = []
  const first = new Map()
  for (const row of rows || []) {
    const k = keyOf(row?.[w.keyColumn])
    const d = toDate(row?.[w.dateColumn], dateOrder)
    if (!k || !d) continue
    visits.push({ k, d })
    if (!first.has(k) || d < first.get(k)) first.set(k, d)
  }
  const buckets = []
  let p = start(now)
  for (let i = 0; i < periods; i++) {
    buckets.unshift({ at: p, fresh: new Set(), back: new Set() })
    p = grain === 'month' ? new Date(p.getFullYear(), p.getMonth() - 1, 1) : addDays(p, -7)
  }
  const idx = new Map(buckets.map((b, i) => [b.at.getTime(), i]))
  for (const v of visits) {
    const i = idx.get(start(v.d).getTime())
    if (i === undefined) continue
    const firstSeen = start(first.get(v.k)).getTime() === start(v.d).getTime()
    if (firstSeen) buckets[i].fresh.add(v.k)
    else if (!buckets[i].fresh.has(v.k)) buckets[i].back.add(v.k)
  }
  const out = buckets.map((b) => ({ at: b.at, fresh: b.fresh.size, back: b.back.size }))
  const last = out[out.length - 1]
  return { ready: true, grain, periods: out, max: Math.max(1, ...out.map((b) => b.fresh + b.back)), lastFresh: last?.fresh ?? 0, avgFresh: mean(out.slice(0, -1).map((b) => b.fresh)) }
}

// =====================================================================
// 20. Chase board
// =====================================================================
export function chaseData(w, rows, { dateOrder = 'DMY' } = {}) {
  if (!w?.groupBy) return { ready: false }
  const list = [...groupRowsBy(rows, w.groupBy, w, dateOrder).entries()]
    .map(([name, r]) => ({ name, value: measure(w, r) }))
    .sort((a, b) => b.value - a.value || collator.compare(a.name, b.name))
  const max = Number(w.maxRows) > 0 ? Number(w.maxRows) : 10
  const out = list.map((x, i) => {
    const above = list.slice(0, i).reverse().find((y) => y.value > x.value)
    return { ...x, rank: list.findIndex((y) => y.value === x.value) + 1, above: above?.name ?? null, gap: above ? above.value - x.value : null }
  })
  return { ready: true, list: out.slice(0, max), lead: list.length > 1 && list[0].value > list[1].value ? list[0].value - list[1].value : null, hidden: Math.max(0, list.length - max) }
}
