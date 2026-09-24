// ---------------------------------------------------------------------
// Telling somebody when a number crosses a line
// ---------------------------------------------------------------------
// A condition colours a cell red. Nobody is told: the red is there for
// whoever happens to open the page, and the person who needed to know
// "Pending is over 50" finds out at the end of the day, from the page, if
// at all.
//
// An ALERT is a number and a line:
//
//   THRESHOLD  -- "Pending > 50", "Stock < 10": the number itself.
//   CHANGE     -- "Sales down 20% vs yesterday": the number against the
//                 same number one period earlier.
//
// When it trips, the people it names get a message in the message centre --
// the same banner, pop-up and bell as a message from a colleague, so there
// is one place to look and one way to put it away.
//
// It fires ONCE PER CROSSING. Pending going from 49 to 51 is news; Pending
// sitting at 51 for the rest of the afternoon is not, and a banner every
// fifteen minutes saying so would be switched off by lunchtime. It re-arms
// when the number comes back under the line -- and, for anything measured
// over a period, when a new period starts, because "down 20% vs yesterday"
// today is a new fact even if it was also true yesterday.
//
// Checked on the SERVER (api/alerts.js), against the whole sheet: an alert
// is about the business's numbers, not about the rows whoever happened to
// have the page open was allowed to see.
//
// Pure: an alert and rows in, a verdict out. No Firestore, no React.

import { aggregate, formatNumber, toDate } from './dataUtils.js'
import { matchesConditions } from './filterEngine.js'

export const ALERT_MEASURES = [
  { value: 'count', label: 'Number of rows', needsColumn: false },
  { value: 'sum', label: 'Sum of', needsColumn: true },
  { value: 'avg', label: 'Average of', needsColumn: true },
  { value: 'min', label: 'Smallest', needsColumn: true },
  { value: 'max', label: 'Largest', needsColumn: true },
  { value: 'count_distinct', label: 'Distinct values in', needsColumn: true },
]

export const ALERT_OPS = [
  { value: '>', label: 'is above' },
  { value: '>=', label: 'is at least' },
  { value: '<', label: 'is below' },
  { value: '<=', label: 'is at most' },
  { value: '=', label: 'equals' },
  { value: '!=', label: 'is not' },
]

export const ALERT_DIRECTIONS = [
  { value: 'down', label: 'drops by' },
  { value: 'up', label: 'rises by' },
  { value: 'either', label: 'moves by' },
]

/**
 * Which rows the number is taken over. A change alert needs a period --
 * "vs yesterday" means nothing over all rows -- and compares it with the
 * one before, over the same number of days.
 */
export const ALERT_PERIODS = [
  { value: 'all', label: 'All rows', vs: '' },
  { value: 'today', label: 'Today so far', vs: 'yesterday' },
  { value: 'yesterday', label: 'Yesterday', vs: 'the day before' },
  { value: 'week', label: 'This week so far', vs: 'the same days last week' },
  { value: 'month', label: 'This month so far', vs: 'the same days last month' },
]

/** How often it is looked at, in minutes. */
export const CHECK_EVERY = [
  { value: 5, label: 'Every 5 minutes' },
  { value: 15, label: 'Every 15 minutes' },
  { value: 30, label: 'Every 30 minutes' },
  { value: 60, label: 'Every hour' },
  { value: 180, label: 'Every 3 hours' },
  { value: 1440, label: 'Once a day' },
]

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata'

export function newAlertId() {
  return `al_${Math.random().toString(36).slice(2, 10)}`
}

export function emptyAlert(spaceId = 'main') {
  return {
    id: newAlertId(),
    name: '',
    enabled: true,
    space: spaceId,
    ref: '',
    measure: 'count',
    column: '',
    conditions: [],
    match: 'all',
    kind: 'threshold',
    op: '>',
    threshold: 0,
    direction: 'down',
    pct: 20,
    period: 'all',
    dateColumn: '',
    dateOrder: 'DMY',
    everyMinutes: 15,
    audience: 'people',
    to: [],
    tone: 'seen',
    note: '',
  }
}

const num = (v, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// --- days, as 'YYYY-MM-DD' ---------------------------------------------------
// Keys rather than Dates, because two clocks are involved: the server runs
// in UTC and the business does not. "Today" is worked out in the business's
// own time zone; a row's date is read as the calendar day the sheet wrote.
// Comparing calendar days as text needs neither to agree with the other.

const pad = (n) => String(n).padStart(2, '0')

/** A row's date as its calendar day, or null. */
export function dayOf(value, dateOrder = 'DMY') {
  const d = toDate(value, dateOrder)
  if (!d) return null
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Today's calendar day in a time zone. */
export function todayIn(timeZone = DEFAULT_TIME_ZONE, now = new Date()) {
  try {
    // en-CA formats as YYYY-MM-DD, which is exactly the key.
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  } catch {
    return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`
  }
}

const toUtc = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
const fromUtc = (ms) => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}
export const addDays = (key, n) => fromUtc(toUtc(key) + n * 86400000)

/**
 * The days a period covers, and the days it is compared with -- the same
 * NUMBER of days one period back, so this week's first three days are
 * measured against last week's first three rather than all seven.
 */
export function periodRange(period, today) {
  if (period === 'today') return { current: [today, today], previous: [addDays(today, -1), addDays(today, -1)] }
  if (period === 'yesterday') {
    const y = addDays(today, -1)
    return { current: [y, y], previous: [addDays(y, -1), addDays(y, -1)] }
  }
  if (period === 'week') {
    // Monday-start weeks: the working week.
    const weekday = (new Date(toUtc(today)).getUTCDay() + 6) % 7
    const start = addDays(today, -weekday)
    return { current: [start, today], previous: [addDays(start, -7), addDays(today, -7)] }
  }
  if (period === 'month') {
    const [y, m, d] = today.split('-').map(Number)
    const start = `${y}-${pad(m)}-01`
    const py = m === 1 ? y - 1 : y
    const pm = m === 1 ? 12 : m - 1
    const lastOfPrev = new Date(Date.UTC(py, pm, 0)).getUTCDate()
    return {
      current: [start, today],
      previous: [`${py}-${pad(pm)}-01`, `${py}-${pad(pm)}-${pad(Math.min(d, lastOfPrev))}`],
    }
  }
  return { current: null, previous: null }
}

const inRange = (rows, column, range, dateOrder) =>
  rows.filter((row) => {
    const day = dayOf(row?.[column], dateOrder)
    return day !== null && day >= range[0] && day <= range[1]
  })

/** The number an alert watches, over some rows. */
export function measureOf(alert, rows) {
  const measure = ALERT_MEASURES.find((m) => m.value === alert?.measure) || ALERT_MEASURES[0]
  if (measure.value === 'count') return rows.length
  return num(aggregate(rows, alert.column, measure.value), 0)
}

/** What is wrong with this alert, or ''. The same answer in the form and on the server. */
export function alertProblem(alert) {
  if (!String(alert?.name || '').trim()) return 'Give it a name'
  if (!alert?.ref) return 'Pick the tab it watches'
  const measure = ALERT_MEASURES.find((m) => m.value === alert.measure)
  if (!measure) return 'Pick what to measure'
  if (measure.needsColumn && !alert.column) return 'Pick the column to measure'
  if (alert.period && alert.period !== 'all' && !alert.dateColumn) return 'Pick the date column for the period'
  if (alert.kind === 'change') {
    if (!alert.period || alert.period === 'all') return 'A change needs a period to compare — today, this week…'
    if (!(num(alert.pct, 0) > 0)) return 'Say how big a change counts'
  } else if (!ALERT_OPS.some((o) => o.value === alert.op)) {
    return 'Pick above, below…'
  } else if (!Number.isFinite(Number(alert.threshold)) || String(alert.threshold ?? '').trim() === '') {
    return 'Give the line a number'
  }
  if (alert.audience !== 'all' && (alert.to || []).length === 0) return 'Pick who is told'
  return ''
}

function crosses(value, op, line) {
  switch (op) {
    case '>': return value > line
    case '>=': return value >= line
    case '<': return value < line
    case '<=': return value <= line
    case '=': return value === line
    case '!=': return value !== line
    default: return false
  }
}

/**
 * Checks one alert against a tab's rows.
 *
 * Returns { value, previous, changePct, tripped, periodKey, text } -- or
 * { problem } when the alert cannot be checked, which never trips.
 */
export function evaluateAlert(alert, rows, { now = new Date(), timeZone = DEFAULT_TIME_ZONE } = {}) {
  const problem = alertProblem(alert)
  if (problem) return { problem, tripped: false }

  const dateOrder = alert.dateOrder || 'DMY'
  const conditions = (alert.conditions || []).filter((c) => c && c.column)
  const base = conditions.length
    ? (rows || []).filter((row) => matchesConditions(row, conditions, alert.match || 'all', dateOrder))
    : rows || []

  const period = alert.period || 'all'
  const today = todayIn(timeZone, now)
  const { current, previous } = periodRange(period, today)
  const currentRows = current ? inRange(base, alert.dateColumn, current, dateOrder) : base
  const value = measureOf(alert, currentRows)
  // A new period re-arms the alert: "down 20% vs yesterday" today is news
  // even if it was also true yesterday.
  const periodKey = current ? `${period}:${current[0]}` : 'all'

  if (alert.kind === 'change') {
    const before = measureOf(alert, inRange(base, alert.dateColumn, previous, dateOrder))
    // Nothing to compare with is not a change of any size. Reporting
    // "infinitely up" on the first day of a new column is noise.
    const changePct = before === 0 ? null : ((value - before) / Math.abs(before)) * 100
    const size = num(alert.pct, 0)
    const tripped =
      changePct !== null &&
      (alert.direction === 'up'
        ? changePct >= size
        : alert.direction === 'either'
          ? Math.abs(changePct) >= size
          : changePct <= -size)
    const result = { value, previous: before, changePct, tripped, periodKey }
    return { ...result, text: alertText(alert, result) }
  }

  const line = num(alert.threshold, 0)
  const tripped = crosses(value, alert.op || '>', line)
  const result = { value, previous: null, changePct: null, tripped, periodKey }
  return { ...result, text: alertText(alert, result) }
}

const shown = (alert, n) => formatNumber(n, 'comma', alert?.measure === 'avg' ? 'avg' : undefined)

/** The message the people it names will read. */
export function alertText(alert, result) {
  const periodInfo = ALERT_PERIODS.find((p) => p.value === (alert.period || 'all'))
  const when = alert.period && alert.period !== 'all' ? ` (${periodInfo.label.toLowerCase()})` : ''
  const name = String(alert.name || 'Alert').trim()
  let line
  if (alert.kind === 'change') {
    const pct = result.changePct === null ? null : Math.round(Math.abs(result.changePct))
    const moved = result.changePct === null ? 'has nothing to compare with' : `${result.changePct < 0 ? 'down' : 'up'} ${pct}%`
    line = `${name}: ${shown(alert, result.value)}${when} — ${moved} vs ${periodInfo.vs} (${shown(alert, result.previous)})`
  } else {
    const op = ALERT_OPS.find((o) => o.value === alert.op)?.label || alert.op
    line = `${name}: ${shown(alert, result.value)}${when} — ${op} ${shown(alert, num(alert.threshold, 0))}`
  }
  const note = String(alert.note || '').trim()
  return (note ? `${line}\n${note}` : line).slice(0, 600)
}

/** Is it time to look again? */
export function isDue(alert, now = Date.now()) {
  if (alert?.enabled === false) return false
  const every = Math.max(5, num(alert?.everyMinutes, 15)) * 60000
  const last = Date.parse(alert?.state?.checkedAt || '')
  return !Number.isFinite(last) || now - last >= every - 30000
}

/**
 * The state after a check, and whether to tell anybody.
 *
 * Fires on the crossing, not on every check that finds it crossed; re-arms
 * when it comes back, or when a new period starts.
 */
export function nextState(prev, result, now = new Date()) {
  const at = now.toISOString()
  if (result.problem) return { fire: false, state: { ...(prev || {}), checkedAt: at, problem: result.problem } }
  const already = prev?.tripped === true && prev?.periodKey === result.periodKey
  const fire = result.tripped && !already
  return {
    fire,
    state: {
      tripped: result.tripped,
      periodKey: result.periodKey,
      value: result.value,
      previous: result.previous ?? null,
      changePct: result.changePct ?? null,
      checkedAt: at,
      firedAt: fire ? at : prev?.firedAt || null,
      problem: null,
    },
  }
}

/** The message document an alert sends. Shaped exactly like a person's. */
export function alertMessage(alert, result, now = new Date()) {
  const audience = alert.audience === 'all' ? 'all' : 'people'
  return {
    from: 'alerts',
    fromName: `🔔 ${String(alert.name || 'Alert').trim()}`,
    audience,
    to: audience === 'all' ? [] : [...new Set((alert.to || []).filter(Boolean))],
    // In the chat of the dashboard the alert belongs to -- each dashboard
    // has its own.
    space: alert.space || 'main',
    body: result.text,
    tone: ['seen', 'ask', 'urgent'].includes(alert.tone) ? alert.tone : 'seen',
    createdAt: now.toISOString(),
    readBy: [],
    dismissedBy: [],
    replies: [],
    alert: { id: alert.id, value: result.value, previous: result.previous ?? null },
  }
}

/** One line for the admin list: "Pending · Number of rows is above 50". */
export function describeAlert(alert, labelFor = (r) => r) {
  const measure = ALERT_MEASURES.find((m) => m.value === alert?.measure) || ALERT_MEASURES[0]
  const what = measure.needsColumn ? `${measure.label} ${alert.column || '…'}` : measure.label
  const period = ALERT_PERIODS.find((p) => p.value === (alert?.period || 'all'))
  const scope = alert?.period && alert.period !== 'all' ? ` ${period.label.toLowerCase()}` : ''
  const rule =
    alert?.kind === 'change'
      ? `${ALERT_DIRECTIONS.find((d) => d.value === alert.direction)?.label || 'moves by'} ${num(alert.pct, 0)}% vs ${period.vs}`
      : `${ALERT_OPS.find((o) => o.value === alert?.op)?.label || ''} ${alert?.threshold ?? ''}`
  return `${alert?.ref ? labelFor(alert.ref) : '—'} · ${what}${scope} ${rule}`.replace(/\s+/g, ' ').trim()
}
