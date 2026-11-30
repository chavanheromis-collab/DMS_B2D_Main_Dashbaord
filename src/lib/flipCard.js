// ---------------------------------------------------------------------
// Flip Card -- two faces of one thing
// ---------------------------------------------------------------------
// Some facts are read together and some are read NEXT. What a customer
// owes is the first glance; which receipts came in, on what date and for
// which model is the second. One card with both is a crowd, two cards is
// twice the page, so this is one card with a back.
//
// Nothing here knows about customers or receipts. A face is a list of
// LINES, and a line is one of four things:
//
//   number   -- a calculation over a column (of this tab, or another one)
//   value    -- what a column says: a name, a date, how many days ago
//   calc     -- lines added, taken away, multiplied, divided
//   percent  -- one line as a share of another, drawn with a bar
//
// One card for the whole page, or one per value of a column (a customer, a
// branch, a booking). A line on ANOTHER tab names the column there that
// holds the same value -- and each tab is totalled on its own before the
// two meet, so three receipts against one booking never count the booking
// three times, which joining the rows first would do.
//
// A STATUS is the first rule a card passes, read off its own lines.
//
// What cannot be worked out is `null` and says why. A wrong zero on a card
// about money is worse than a dash.
//
// Pure: rows in, cards out.

import { aggNeedsColumn, uid } from './config.js'
import { aggregate, formatNumber, isBlank, looksLikeDateColumn, normalizeKey, startOfDay, toDate, toNumber } from './dataUtils.js'
import { matchesConditions } from './filterEngine.js'
import { isFormulaCondition } from './conditionFormula.js'
import { isFilterCondition } from './namedFilters.js'

export const FACES = ['front', 'back']

export const LINE_KINDS = [
  { value: 'number', label: 'Number from a column' },
  { value: 'value', label: 'Text or date from a column' },
  { value: 'calc', label: 'Calculate from other lines' },
  { value: 'percent', label: 'Percent of another line' },
]

export const VALUE_PICKS = [
  { value: 'first', label: 'First filled value' },
  { value: 'last', label: 'Last filled value' },
  { value: 'earliest', label: 'Earliest date' },
  { value: 'latest', label: 'Latest date' },
  { value: 'list', label: 'All the different values' },
]

export const VALUE_SHOWS = [
  { value: 'text', label: 'As written' },
  { value: 'date', label: 'As a date (25 Nov 2026)' },
  { value: 'age', label: 'Days since that date' },
]

export const LINE_TONES = [
  { value: 'none', label: 'No colour' },
  { value: 'high_good', label: 'More is good (green above 0, red below)' },
  { value: 'high_bad', label: 'More is bad (red above 0, green at 0)' },
]

export const CALC_OPS = [
  { value: '+', label: '+ plus' },
  { value: '-', label: '− minus' },
  { value: '*', label: '× times' },
  { value: '/', label: '÷ divided by' },
]

export const STATUS_OPS = [
  { value: 'gt', label: 'is more than', needs: true },
  { value: 'gte', label: 'is at least', needs: true },
  { value: 'lt', label: 'is less than', needs: true },
  { value: 'lte', label: 'is at most', needs: true },
  { value: 'eq', label: 'is', needs: true },
  { value: 'ne', label: 'is not', needs: true },
  { value: 'contains', label: 'contains', needs: true },
  { value: 'blank', label: 'is empty', needs: false },
  { value: 'filled', label: 'is filled', needs: false },
  { value: 'else', label: 'anything else', needs: false },
]

// Named, not hex: a status's colour MEANS something, so a page theme that
// repaints every colour on the page must not repaint "overdue" to teal.
export const STATUS_TONES = [
  { value: 'green', label: 'Green', color: '#059669' },
  { value: 'amber', label: 'Amber', color: '#B45309' },
  { value: 'red', label: 'Red', color: '#E11D48' },
  { value: 'blue', label: 'Blue', color: '#2563EB' },
  { value: 'purple', label: 'Purple', color: '#7C3AED' },
  { value: 'grey', label: 'Grey', color: '#475569' },
]
export const toneColor = (tone) => (STATUS_TONES.find((t) => t.value === tone) || STATUS_TONES[5]).color

// A face is a stack of SECTIONS, the way a printed form is: boxes of
// details, a table of receipts, a numbered price list with its total, a row
// of documents to tick. Each is a different way of drawing the same lines.
export const SECTION_KINDS = [
  { value: 'list', label: 'Lines', hint: 'Name on the left, figure on the right' },
  { value: 'tiles', label: 'Tiles', hint: 'Small boxes, two across' },
  { value: 'fields', label: 'Form boxes', hint: 'Ruled boxes like a printed form' },
  { value: 'items', label: 'Price break-up', hint: 'Numbered amounts, added or taken away, with a total' },
  { value: 'ledger', label: 'Table of rows', hint: 'Every receipt or payment, one per row, with a total' },
  { value: 'checks', label: 'Checklist', hint: 'Documents in hand and documents missing' },
  { value: 'steps', label: 'Timeline', hint: 'Dates in order — booked, invoiced, delivered' },
  { value: 'text', label: 'Written text', hint: 'Terms, or a note you type' },
]
export const sectionLabel = (kind) => (SECTION_KINDS.find((k) => k.value === kind) || SECTION_KINDS[0]).label

export const LINE_ACTIONS = [
  { value: 'none', label: 'Nothing' },
  { value: 'copy', label: 'Copy it' },
  { value: 'call', label: 'Call this number' },
  { value: 'whatsapp', label: 'WhatsApp this number' },
]

export const CARD_VIEWS = [
  { value: 'grid', label: 'Many cards side by side' },
  { value: 'browse', label: 'One at a time — search and next' },
]

export const FACE_LOOKS = [
  { value: 'plain', label: 'Clean' },
  { value: 'paper', label: 'Paper form' },
  { value: 'soft', label: 'Soft tint' },
  { value: 'bold', label: 'Bold colour' },
  { value: 'dark', label: 'Dark' },
]

export const FACE_LAYOUTS = [
  { value: 'list', label: 'List — one per row' },
  { value: 'tiles', label: 'Tiles — two across' },
]

export const FLIP_TRIGGERS = [
  { value: 'click', label: 'Click or tap the card' },
  { value: 'hover', label: 'Point at the card' },
  { value: 'button', label: 'Only the flip button' },
]

export const FLIP_DIRECTIONS = [
  { value: 'horizontal', label: 'Sideways' },
  { value: 'vertical', label: 'Top to bottom' },
]

export const FLIP_SPEEDS = [
  { value: 'fast', label: 'Fast', ms: 320 },
  { value: 'normal', label: 'Normal', ms: 560 },
  { value: 'slow', label: 'Slow', ms: 900 },
]
export const flipMs = (speed) => (FLIP_SPEEDS.find((s) => s.value === speed) || FLIP_SPEEDS[1]).ms

export const DEFAULT_LINE = {
  label: 'Rows',
  icon: '',
  kind: 'number',
  tab: '',
  matchColumn: '',
  aggregation: 'count',
  column: '',
  format: 'comma',
  match: 'all',
  conditions: [],
  pick: 'first',
  show: 'text',
  terms: [],
  partId: '',
  wholeId: '',
  tone: 'none',
  big: false,
  sign: '+',
  checkValue: '',
  action: 'none',
}

export const DEFAULT_SECTION = {
  title: '',
  kind: 'list',
  lines: [],
  columns: 2,
  hideEmpty: false,
  // Price break-up and table: what their total is called.
  totalLabel: 'Total',
  format: 'inr',
  // Table of rows only.
  tab: '',
  matchColumn: '',
  match: 'all',
  conditions: [],
  cols: [],
  sumColumn: '',
  sortColumn: '',
  sortDir: 'asc',
  limit: 30,
  // Written text only.
  text: '',
}

export const DEFAULT_FLIP = {
  mode: 'one',
  view: 'grid',
  groupBy: '',
  nameColumn: '',
  showStamp: false,
  allowOpen: true,
  front: { title: 'Summary', icon: '', look: 'soft', layout: 'list', lines: [] },
  back: { title: 'Details', icon: '', look: 'plain', layout: 'list', lines: [] },
  statuses: [],
  showSearch: true,
  showStatusFilter: true,
  allowDrill: true,
  trigger: 'click',
  direction: 'horizontal',
  speed: 'normal',
  startFace: 'front',
  autoSeconds: 0,
  cardWidth: 270,
  cardHeight: 260,
  pageSize: 24,
  sortLine: '',
  sortDir: 'desc',
}

export const newLine = (patch = {}) => ({ ...DEFAULT_LINE, id: uid('fl'), ...patch })
export const newStatus = (patch = {}) => ({
  id: uid('fs'),
  label: 'Status',
  tone: 'grey',
  lineId: '',
  op: 'gt',
  value: '0',
  ...patch,
})

export const faceOf = (widget, side) => ({ ...DEFAULT_FLIP[side], ...(widget?.[side] || {}) })

export const newSection = (patch = {}) => ({ ...DEFAULT_SECTION, id: uid('sec'), ...patch })
export const newColumn = (patch = {}) => ({ id: uid('fc'), label: '', column: '', show: 'text', ...patch })

/**
 * A face's sections. A face saved before there were any is one section of
 * the lines it has, so it goes on drawing exactly what it did.
 */
export function sectionsOf(widget, side) {
  const face = faceOf(widget, side)
  if (Array.isArray(face.sections) && face.sections.length) {
    return face.sections.map((sec) => ({ ...DEFAULT_SECTION, ...sec }))
  }
  return [{ ...DEFAULT_SECTION, id: `${side}_main`, kind: face.layout === 'tiles' ? 'tiles' : 'list', lines: face.lines || [] }]
}

/**
 * A section's own total, as a line like any other -- so "Balance" can be
 * the price list's total less the receipts', and a status can ask about it.
 */
export const totalId = (section) => `${section.id}_total`
export function totalLine(section) {
  const base = { ...DEFAULT_LINE, id: totalId(section), label: section.totalLabel || 'Total', format: section.format || 'inr', auto: true }
  if (section.kind === 'items' && section.lines.length) {
    return { ...base, kind: 'calc', terms: section.lines.map((l) => ({ op: l.sign === '-' ? '-' : '+', lineId: l.id })) }
  }
  if (section.kind === 'ledger' && section.sumColumn) {
    const { tab, matchColumn, match, conditions } = section
    return { ...base, tab, matchColumn, match, conditions, aggregation: 'sum', column: section.sumColumn }
  }
  return null
}

/** Every line on both faces, the totals included, under the name a picker shows. */
export const allLines = (widget) =>
  FACES.flatMap((side) =>
    sectionsOf(widget, side).flatMap((sec) => {
      const total = totalLine(sec)
      const lines = sec.kind === 'ledger' || sec.kind === 'text' ? [] : sec.lines
      return total ? [...lines, { ...total, label: sec.title ? `${sec.title}: ${total.label}` : total.label }] : lines
    })
  )
export const allSections = (widget) => FACES.flatMap((side) => sectionsOf(widget, side))

const clamp = (v, lo, hi, d) => {
  const n = Number(v)
  return v === '' || v === null || !Number.isFinite(n) ? d : Math.max(lo, Math.min(hi, n))
}
export const flipSize = (w) => ({
  width: clamp(w?.cardWidth, 180, 600, DEFAULT_FLIP.cardWidth),
  height: clamp(w?.cardHeight, 140, 800, DEFAULT_FLIP.cardHeight),
  page: Math.round(clamp(w?.pageSize, 1, 200, DEFAULT_FLIP.pageSize)),
})

/** Seconds between flips. 0 is never; anything else is slow enough to read. */
export const autoSecondsOf = (w) => {
  const n = Number(w?.autoSeconds)
  return Number.isFinite(n) && n > 0 ? Math.max(3, Math.min(120, n)) : 0
}

// ---------------------------------------------------------------------
// The rows each line reads
// ---------------------------------------------------------------------
/** Is this column anywhere on the tab? Hidden and renamed columns are not. */
function hasColumn(rows, column) {
  if (!rows.length) return true
  for (let i = 0; i < Math.min(rows.length, 50); i += 1) if (column in rows[i]) return true
  return false
}

const usable = (c) => c && (c.column || isFormulaCondition(c) || isFilterCondition(c))

/** One line's rows -- narrowed once, then filed by card. `{ rowsFor }` or `{ problem }`. */
function lineSource(line, widget, { rows, rowsByTab, dateOrder }) {
  const elsewhere = Boolean(line.tab && line.tab !== widget.tab)
  const source = elsewhere ? rowsByTab?.[line.tab] : rows
  if (!source) return { problem: `“${line.tab}” could not be read` }

  const needsColumn = line.kind === 'value' || aggNeedsColumn(line.aggregation || 'count')
  if (needsColumn && !line.column) return { problem: 'Pick a column' }
  if (needsColumn && !hasColumn(source, line.column)) return { problem: `There is no “${line.column}” column to read` }

  const each = widget.mode === 'each'
  const keyColumn = elsewhere ? line.matchColumn : widget.groupBy
  if (each && !keyColumn) return { problem: 'Pick the column that links this tab to the card' }
  if (each && !hasColumn(source, keyColumn)) return { problem: `There is no “${keyColumn}” column to read` }

  const conds = (line.conditions || []).filter(usable)
  const kept = conds.length
    ? source.filter((r) => matchesConditions(r, conds, line.match || 'all', dateOrder))
    : source
  if (!each) return { rowsFor: () => kept }

  const index = new Map()
  for (const row of kept) {
    const key = normalizeKey(row[keyColumn])
    if (key === null) continue
    const list = index.get(key)
    if (list) list.push(row)
    else index.set(key, [row])
  }
  return { rowsFor: (key) => index.get(key) || [] }
}

// ---------------------------------------------------------------------
// What each line comes to
// ---------------------------------------------------------------------
/** 0.1 + 0.2 is not a customer who still owes something. */
const tidy = (n) => (Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : null)

// One formatter, kept: making one per date is most of the cost of a page of
// cards.
const DATE_TEXT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

/** A figure, written out only if somebody looks at it. */
const figure = (raw, format, agg) => ({
  raw,
  get text() {
    return formatNumber(raw, format, agg)
  },
})

function readValue(line, rows, dateOrder, now) {
  const filled = rows.map((r) => r[line.column]).filter((v) => !isBlank(v))
  if (!filled.length) return { raw: null, text: '—' }

  if (line.pick === 'list') {
    const seen = [...new Set(filled.map((v) => String(v).trim()))]
    const all = seen.join(', ')
    return { raw: all, text: seen.slice(0, 3).join(', ') + (seen.length > 3 ? ` +${seen.length - 3} more` : ''), title: all }
  }

  let chosen = line.pick === 'last' ? filled[filled.length - 1] : filled[0]
  if (line.pick === 'earliest' || line.pick === 'latest') {
    let best = null
    for (const v of filled) {
      const d = toDate(v, dateOrder)
      if (d && (best === null || (line.pick === 'latest' ? d > best : d < best))) {
        best = d
        chosen = v
      }
    }
    if (best === null) return { raw: null, text: '—' }
  }

  const written = String(chosen).trim()
  if (line.show !== 'date' && line.show !== 'age') return { raw: written, text: written }
  const d = toDate(chosen, dateOrder)
  if (!d) return { raw: written, text: written }
  if (line.show === 'date') {
    // ISO for sorting; the day as people say it for reading.
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return { raw: iso, text: DATE_TEXT.format(d) }
  }
  const n = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
  const days = Math.abs(n) === 1 ? 'day' : 'days'
  return { raw: n, text: n === 0 ? 'Today' : n > 0 ? `${n} ${days} ago` : `in ${-n} ${days}` }
}

export function toneOf(line, raw) {
  if (typeof raw !== 'number') return ''
  if (line.tone === 'high_bad') return raw > 0 ? 'bad' : 'good'
  if (line.tone === 'high_good') return raw > 0 ? 'good' : raw < 0 ? 'bad' : ''
  return ''
}

/** Every line of one card, by id. */
function cardValues(lines, byId, sources, key, { dateOrder, now }) {
  const out = {}
  const busy = new Set()
  const bad = (problem) => ({ raw: null, text: '—', problem })

  /** A line as a number, for the lines built from it. */
  const numberOf = (id) => {
    const line = byId.get(id)
    if (!line) return { problem: 'Pick the line to use — it is missing or was removed' }
    if (busy.has(id)) return { problem: 'This refers back to itself' }
    const v = value(line)
    if (v.problem) return { problem: v.problem }
    return { n: v.raw === null ? null : toNumber(v.raw) }
  }

  function work(line) {
    const kind = line.kind || 'number'
    if (kind === 'calc') {
      const terms = line.terms || []
      if (!terms.length) return bad('Add the lines to calculate from')
      let total = 0
      for (let i = 0; i < terms.length; i += 1) {
        const t = terms[i]
        const got = t.fixed ? { n: toNumber(t.number) } : numberOf(t.lineId)
        if (got.problem) return bad(got.problem)
        if (got.n === null || got.n === undefined) return { raw: null, text: '—' }
        if (i === 0) total = t.op === '-' ? -got.n : got.n
        else if (t.op === '-') total -= got.n
        else if (t.op === '*') total *= got.n
        else if (t.op === '/') total = got.n === 0 ? NaN : total / got.n
        else total += got.n
      }
      const raw = tidy(total)
      return figure(raw, line.format)
    }
    if (kind === 'percent') {
      const part = numberOf(line.partId)
      const whole = numberOf(line.wholeId)
      if (part.problem || whole.problem) return bad(part.problem || whole.problem)
      if (part.n === null || !whole.n) return { raw: null, text: '—' }
      const raw = tidy((part.n / whole.n) * 100)
      return { raw, text: formatNumber(raw, 'percent1'), fraction: Math.max(0, Math.min(1, raw / 100)) }
    }
    const source = sources.get(line.id)
    if (source.problem) return bad(source.problem)
    const rows = source.rowsFor(key)
    if (kind === 'value') return readValue(line, rows, dateOrder, now)
    const agg = line.aggregation || 'count'
    const raw = tidy(aggregate(rows, line.column, agg))
    return figure(raw, line.format, agg)
  }

  function value(line) {
    if (out[line.id]) return out[line.id]
    busy.add(line.id)
    const v = work(line)
    busy.delete(line.id)
    v.tone = toneOf(line, v.raw)
    out[line.id] = v
    return v
  }

  // Worked out when asked for. A page shows two dozen of five thousand
  // cards; a status and an order ask for a line or two of the rest.
  const values = {}
  for (const line of lines) {
    Object.defineProperty(values, line.id, { enumerable: true, get: () => value(line) })
  }
  return values
}

// ---------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------
export function passesStatus(rule, raw) {
  const blank = raw === null || raw === undefined || isBlank(raw)
  if (rule.op === 'else') return true
  if (rule.op === 'blank') return blank
  if (rule.op === 'filled') return !blank
  if (blank) return rule.op === 'ne' && !isBlank(rule.value)
  // A rule whose box is still empty has not asked anything yet.
  if (isBlank(rule.value)) return false
  if (rule.op === 'contains') return String(raw).toLowerCase().includes(String(rule.value).trim().toLowerCase())

  // Only what IS a number compares as one: "Plan 2" is not "Group 2".
  const asNumber = (v) => (typeof v === 'number' || String(normalizeKey(v)).startsWith('n:') ? toNumber(v) : null)
  const a = asNumber(raw)
  const b = asNumber(rule.value)
  const numeric = a !== null && b !== null
  const same = numeric
    ? Math.abs(a - b) < 1e-6
    : String(raw).trim().toLowerCase() === String(rule.value).trim().toLowerCase()
  if (rule.op === 'eq') return same
  if (rule.op === 'ne') return !same
  if (!numeric) return false
  if (rule.op === 'gt') return a > b && !same
  if (rule.op === 'lt') return a < b && !same
  if (rule.op === 'gte') return a > b || same
  if (rule.op === 'lte') return a < b || same
  return false
}

/**
 * The first rule this card passes.
 *
 * A rule whose line could not be read stops the search: skipping it would
 * let "anything else" answer, and a customer whose receipts failed to load
 * would be badged as having paid part.
 */
export function statusOf(statuses, values) {
  for (const rule of statuses || []) {
    if (rule.op === 'else') return rule
    const v = values[rule.lineId]
    if (!v) continue
    if (v.problem) return null
    if (passesStatus(rule, v.raw)) return rule
  }
  return null
}

// ---------------------------------------------------------------------
// The cards
// ---------------------------------------------------------------------
export function flipCards(widget, { rows = [], rowsByTab = {}, dateOrder = 'DMY', now = new Date() } = {}) {
  const lines = allLines(widget).map((l) => ({ ...DEFAULT_LINE, ...l }))
  const each = widget.mode === 'each'
  const tables = allSections(widget).filter((sec) => sec.kind === 'ledger' || (sec.kind === 'text' && sec.text))
  const need = !lines.length && !tables.length
    ? 'Add a line to the front or the back'
    : each && !widget.groupBy
      ? 'Pick the column that makes one card each'
      : each && !hasColumn(rows, widget.groupBy)
        ? `There is no “${widget.groupBy}” column to make cards from`
        : ''
  if (need) return { cards: [], counts: {}, unnamed: 0, need }

  const byId = new Map(lines.map((l) => [l.id, l]))
  const sources = new Map()
  for (const l of lines) {
    if (l.kind === 'calc' || l.kind === 'percent') continue
    sources.set(l.id, lineSource(l, widget, { rows, rowsByTab, dateOrder }))
  }

  // The cards themselves come from this tab's own rows, in their order.
  let unnamed = 0
  const groups = []
  if (!each) {
    groups.push({ key: 'all', value: '', name: '' })
  } else {
    const seen = new Map()
    for (const row of rows) {
      const key = normalizeKey(row[widget.groupBy])
      if (key === null) {
        unnamed += 1
        continue
      }
      let g = seen.get(key)
      if (!g) {
        g = { key, value: String(row[widget.groupBy]).trim(), name: '' }
        seen.set(key, g)
        groups.push(g)
      }
      if (!g.name && widget.nameColumn && !isBlank(row[widget.nameColumn])) g.name = String(row[widget.nameColumn]).trim()
    }
  }

  const counts = {}
  const cards = groups.map((g) => {
    const values = cardValues(lines, byId, sources, g.key, { dateOrder, now })
    const status = statusOf(widget.statuses, values)
    if (status) counts[status.id] = (counts[status.id] || 0) + 1
    return { ...g, name: g.name || g.value, values, status }
  })

  const ledgers = {}
  for (const sec of tables) {
    if (sec.kind !== 'ledger') continue
    ledgers[sec.id] = lineSource({ ...sec, kind: 'number', aggregation: 'count' }, widget, { rows, rowsByTab, dateOrder })
  }
  return { cards, counts, unnamed, ledgers, need: '' }
}

/** One card's rows in a table section, ready to draw -- worked out only for a card on screen. */
export function ledgerTable(section, source, key, dateOrder = 'DMY') {
  if (!source) return { rows: [], hidden: 0, problem: 'Nothing to read' }
  if (source.problem) return { rows: [], hidden: 0, problem: source.problem }
  let rows = source.rowsFor(key)
  const total = rows.length
  if (section.sortColumn) {
    const dir = section.sortDir === 'desc' ? -1 : 1
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
    const keyed = rows.map((row, i) => {
      const v = row[section.sortColumn]
      const d = looksLikeDateColumn(section.sortColumn) ? toDate(v, dateOrder) : null
      return { row, i, v, d }
    })
    keyed.sort((a, b) => {
      if (isBlank(a.v) || isBlank(b.v)) return isBlank(a.v) - isBlank(b.v) || a.i - b.i
      const c = a.d && b.d ? a.d - b.d : collator.compare(String(a.v), String(b.v))
      return dir * c || a.i - b.i
    })
    rows = keyed.map((k) => k.row)
  }
  const limit = Math.max(1, Math.min(500, Number(section.limit) || 30))
  const cols = (section.cols || []).filter((c) => c.column)
  return {
    total,
    hidden: Math.max(0, total - limit),
    rows: rows.slice(0, limit).map((row) =>
      cols.map((c) => {
        const v = row[c.column]
        if (isBlank(v)) return '—'
        if (c.show === 'text' || !c.show) return String(v).trim()
        if (c.show === 'date') {
          const d = toDate(v, dateOrder)
          return d ? DATE_TEXT.format(d) : String(v).trim()
        }
        const n = toNumber(v)
        return n === null ? String(v).trim() : formatNumber(n, c.show)
      })
    ),
  }
}

const NOT_YET = new Set(['no', 'n', 'false', '0', 'pending', '-', '—', 'na', 'n/a', 'nil', 'none', 'not received', 'incomplete'])

/** Is this document in hand? Filled in with anything that does not say otherwise. */
export function isTicked(line, value) {
  const raw = value?.raw
  if (value?.problem || raw === null || raw === undefined || isBlank(raw)) return false
  const text = String(raw).trim().toLowerCase()
  if (!isBlank(line.checkValue)) return text === String(line.checkValue).trim().toLowerCase()
  return typeof raw === 'number' ? raw > 0 : !NOT_YET.has(text)
}

/** Nothing in it -- for a section told to leave such lines out. */
export const isEmptyValue = (value) =>
  !value?.problem && (value?.raw === null || value?.raw === undefined || value.raw === 0 || isBlank(value.raw))

/** Where pressing a value goes. Only ever a phone number, never a link from a sheet. */
export function actionHref(action, raw) {
  if (action !== 'call' && action !== 'whatsapp') return ''
  // Two numbers in one cell: the first.
  const first = String(raw ?? '').split(/[,/;]/)[0]
  let digits = first.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length < 8 || digits.length > 15) return ''
  if (action === 'call') return `tel:${first.trim().startsWith('+') ? '+' : ''}${digits}`
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`
}

/** The cards a reader asked for: one status, some words, an order. */
export function arrangeCards(cards, { status = '', query = '', sortLine = '', sortDir = 'desc' } = {}) {
  const q = String(query).trim().toLowerCase()
  let list = cards
  if (status) list = list.filter((c) => c.status?.id === status)
  if (q) {
    const has = (s) => String(s ?? '').toLowerCase().includes(q)
    // "1,39,856" as it is written finds 139856 as it is kept.
    const digits = /^[₹$€£\s]*[\d,.]*\d[\d,.]*$/.test(q) ? q.replace(/[^\d.]/g, '') : ''
    const inValue = (v) =>
      typeof v.raw === 'number' ? (digits ? String(v.raw).includes(digits) : typeof v.fraction !== 'number' && has(v.raw)) : has(v.title || v.text) || has(v.raw)
    list = list.filter((c) => has(c.name) || has(c.value) || Object.values(c.values).some(inValue))
  }
  if (!sortLine) return list
  const dir = sortDir === 'asc' ? 1 : -1
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  return [...list].sort((a, b) => {
    if (sortLine === '__name') return dir * collator.compare(a.name, b.name)
    const x = a.values[sortLine]?.raw ?? null
    const y = b.values[sortLine]?.raw ?? null
    // Nothing to compare goes last, whichever way round it is.
    if (x === null || y === null) return (x === null) - (y === null)
    return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y)))
  })
}

/** "Show me only this one", over every tab the card reads. */
export function cardCrossFilter(widget, card) {
  const links = new Map([[widget.tab, widget.groupBy]])
  for (const l of [...allLines(widget), ...allSections(widget)]) {
    if (l.tab && l.matchColumn && !links.has(l.tab)) links.set(l.tab, l.matchColumn)
  }
  return {
    id: `flipcard_${widget.id}`,
    // By KEY, the way the cards themselves match: "0192428" typed as text
    // on one tab is 192428 on the next, and an "equals" would miss it.
    kind: 'keys',
    tab: widget.tab,
    value: card.value,
    keys: [card.key],
    keyColumns: [...links].map(([tab, column]) => ({ tab, column })),
    keyNames: [widget.groupBy],
    label: `${widget.groupBy}: ${card.name}`,
  }
}

// ---------------------------------------------------------------------
// Quick setup -- a finished card from a few dropdowns
// ---------------------------------------------------------------------
const firstMatch = (cols, ...patterns) => {
  for (const re of patterns) {
    const hit = cols.find((c) => re.test(String(c)))
    if (hit) return hit
  }
  return ''
}

const WHO = 'client|customer|party|account|member|student|patient|vendor|supplier|employee'

/** Read from the names alone, and only ever a suggestion in a dropdown. */
export function guessSetup(cols = []) {
  const money = cols.filter((c) => !/count|date|status|mode|\bno\b|receipts$/i.test(String(c)))
  return {
    groupBy: firstMatch(
      cols,
      new RegExp(`(${WHO})\\s*(no|id|code|#)\\b`, 'i'),
      /(booking|order|invoice|bill)\s*(no|id|#)(\b|$)/i
    ),
    nameColumn: firstMatch(cols, new RegExp(`(${WHO})\\s*name`, 'i'), /^name$/i),
    totalColumn: firstMatch(
      money,
      /total\s*payable|grand\s*total|net\s*payable/i,
      /(invoice|bill)\s*(amt|amount|value|total)/i,
      /on.?road/i,
      /^(total|amount|value|price)$/i
    ),
    paidColumn: firstMatch(money, /(total|amount|amt)\s*received/i, /\b(received|collected|paid)\b/i, /^amount$/i),
    paidDate: firstMatch(cols, /last\s*(receipt|payment)/i, /(receipt|payment|paid)\s*date/i),
  }
}

/** The same identifier on the other tab: by name, or by the likeliest key there. */
export const guessMatch = (groupBy, cols = []) => (cols.includes(groupBy) ? groupBy : guessSetup(cols).groupBy)

/**
 * Total, received, pending and the share collected on the front; what is
 * behind them on the back; and a status that follows from the pending.
 */
export function quickSetup({
  tab = '',
  mode = 'one',
  groupBy = '',
  nameColumn = '',
  totalColumn = '',
  paidTab = '',
  paidColumn = '',
  paidMatch = '',
  paidDate = '',
  detailColumns = [],
  format = 'inr',
  isDate = () => false,
} = {}) {
  const away = Boolean(paidTab && paidTab !== tab)
  const there = away ? { tab: paidTab, matchColumn: paidMatch } : {}
  const total = newLine({ label: 'Total', aggregation: 'sum', column: totalColumn, format })
  const paid = newLine({ label: 'Received', aggregation: 'sum', column: paidColumn, format, ...there })
  const due = newLine({
    label: 'Pending',
    kind: 'calc',
    format,
    tone: 'high_bad',
    big: true,
    terms: [
      { op: '+', lineId: total.id },
      { op: '-', lineId: paid.id },
    ],
  })
  const share = newLine({ label: 'Collected', kind: 'percent', partId: paid.id, wholeId: total.id })

  const back = []
  if (away) back.push(newLine({ label: 'Receipts', ...there }))
  if (paidDate) {
    back.push(newLine({ label: 'Last receipt', kind: 'value', column: paidDate, pick: 'latest', show: 'date', ...there }))
  }
  for (const column of detailColumns) {
    back.push(
      newLine({
        label: column,
        kind: 'value',
        column,
        ...(isDate(column) ? { pick: 'latest', show: 'date' } : { pick: 'list' }),
      })
    )
  }
  if (!back.length) back.push(newLine({ label: 'Entries' }))

  return {
    mode,
    groupBy,
    nameColumn,
    front: { ...DEFAULT_FLIP.front, title: 'Payment', icon: '💰', lines: [due, total, paid, share] },
    back: { ...DEFAULT_FLIP.back, title: 'Details', icon: '🧾', lines: back },
    statuses: [
      newStatus({ label: 'Extra received', tone: 'blue', lineId: due.id, op: 'lt', value: '0' }),
      newStatus({ label: 'Paid', tone: 'green', lineId: due.id, op: 'eq', value: '0' }),
      newStatus({ label: 'Not paid', tone: 'red', lineId: paid.id, op: 'lte', value: '0' }),
      newStatus({ label: 'Part paid', tone: 'amber', op: 'else', value: '' }),
    ],
    sortLine: mode === 'each' ? due.id : '',
    sortDir: 'desc',
  }
}

// ---------------------------------------------------------------------
// Full docket -- the printed form, from the columns there are
// ---------------------------------------------------------------------
const pickCols = (cols, taken, ...patterns) => {
  const out = []
  for (const re of patterns) {
    const hit = cols.find((c) => re.test(String(c)) && !taken.has(c))
    if (!hit) continue
    taken.add(hit)
    out.push(hit)
  }
  return out
}

const LESS = /discount|subsid|offer|rebate|cash ?back|less\b/i

/**
 * What goes in each box, read from the headings alone. Deductions are the
 * part worth care: a sheet often holds a discount, its GST version AND the
 * total of both, and taking all three off is taking it off twice. So one
 * total wins over its parts, and the form shows the list to be corrected.
 */
export function guessDocket(cols = []) {
  const taken = new Set()
  const g = guessSetup(cols)
  const groupBy = firstMatch(cols, /(booking|order|job|invoice|bill)\s*(no|id|#)\b/i) || g.groupBy || cols[0] || ''
  if (groupBy) taken.add(groupBy)
  if (g.nameColumn) taken.add(g.nameColumn)

  const totalOff = cols.find((c) => /total.*discount|discount.*total/i.test(c))
  const deductions = totalOff
    ? [totalOff]
    : cols.filter((c) => LESS.test(c) && !/ledger|posted|excl|type|code|name|date/i.test(c)).slice(0, 4)
  const charges = pickCols(
    cols.filter((c) => !LESS.test(c) && !/date|no\.?$|company|name|status|count/i.test(c)),
    new Set(),
    /vehicle\s*(rate|price|amount)|ex.?showroom|basic\s*(rate|price)|unit\s*price/i,
    /(rto|registration).*(charged|amt|amount|tax)|registration/i,
    /insurance.*(charged|amt|amount|premium)/i,
    /(hpa|hyp).*charge/i,
    /accessor|\bvas\b/i,
    /handling|\bpdi\b/i,
    /passport/i,
    /warranty/i
  )
  // "Charged" is what was billed; "(Booking)" is what was expected.
  const billed = charges.map((c) => {
    const word = /\(booking\)|estimat/i.test(c) && /rto|insurance/i.exec(c)
    return (word && cols.find((x) => new RegExp(`^${word[0]}.*charged`, 'i').test(x))) || c
  })
  for (const c of [...billed, ...deductions]) taken.add(c)

  return {
    groupBy,
    nameColumn: g.nameColumn,
    charges: [...new Set(billed)],
    deductions,
    top: pickCols(cols, taken, /sales\s*(man|person|executive)|advisor|executive|agent/i, /booking\s*date|order\s*date|^date$/i, /booking\s*status|^status$/i, /gate\s*pass.*no|\bdc\s*no/i, /gate\s*pass.*date|\bdc\s*date/i, /^model$|product|item\s*name/i, /^colou?r$/i, /sale\s*type|category/i),
    person: pickCols(cols, taken, /mobile|phone|contact/i, /address\s*1|^address$/i, /address\s*2/i, /^city$|town/i, /^pin$|pin\s*code|zip/i, /birth|\bdob\b/i, /financier|hypoth|finance/i, /nominee/i, /email/i),
    thing: pickCols(cols, taken, /chassis|\bvin\b|serial/i, /engine\s*no/i, /battery.*1|battery\s*no/i, /battery.*2/i, /registration\s*no|reg\.?\s*no|rto\s*no/i),
    papers: pickCols(cols, taken, /^invoice\s*no/i, /^invoice\s*date/i, /dms\s*invoice/i, /insurance\s*company|insurer/i, /policy\s*no/i),
    // In the order things happen, whatever order the sheet keeps them in.
    steps: pickCols(cols, new Set(), /^enquiry.*date/i, /^(booking|order)\s*date/i, /^allot.*date/i, /^invoice\s*date/i, /^insurance.*date/i, /^(dc|gate\s*pass)\s*date/i, /^deliver.*date/i),
    checks: cols.filter((c) => /aadh?ar|\bpan\b|\bphotos?\b|\bkyc\b|signs?\b|fin.*\bdo\b|exchange.*do/i.test(c)).slice(0, 10),
  }
}

/** The columns of a receipts table, as a table. */
export function guessLedger(cols = [], isDate = looksLikeDateColumn) {
  const sum = guessSetup(cols).paidColumn
  const want = [
    firstMatch(cols, /receipt\s*no|voucher\s*no|payment\s*no/i, /(receipt|payment)\s*id/i),
    firstMatch(cols, /(receipt|payment|voucher)\s*date/i, /^date$/i),
    sum,
    firstMatch(cols, /pay\s*mode|payment\s*mode|^mode$/i),
    firstMatch(cols, /cheque|reference|\butr\b/i),
  ].filter(Boolean)
  const list = want.length ? [...new Set(want)] : cols.slice(0, 4)
  return {
    cols: list.map((column) => newColumn({ label: column, column, show: column === sum ? 'inr' : isDate(column) ? 'date' : 'text' })),
    sumColumn: sum,
    sortColumn: list.find((c) => isDate(c)) || '',
  }
}

/** The whole form: details on one side, receipts and price on the other. */
export function docketSetup({
  tab = '',
  cols = [],
  groupBy = '',
  nameColumn = '',
  charges = [],
  deductions = [],
  ledgerTab = '',
  ledgerMatch = '',
  ledgerCols = [],
  format = 'inr',
  isDate = looksLikeDateColumn,
} = {}) {
  const g = guessDocket(cols)
  const box = (column) =>
    newLine({
      label: column,
      kind: 'value',
      column,
      ...(isDate(column) ? { pick: 'latest', show: 'date' } : { pick: 'list' }),
      ...(/mobile|phone|contact/i.test(column) ? { action: 'call' } : {}),
      ...(/chassis|\bvin\b|engine|policy|battery/i.test(column) ? { action: 'copy' } : {}),
    })
  const boxes = (title, list, columns = 2) => (list.length ? [newSection({ title, kind: 'fields', columns, lines: list.map(box) })] : [])

  const items = newSection({
    title: 'Price break-up',
    kind: 'items',
    totalLabel: 'Net payable',
    format,
    hideEmpty: true,
    lines: [
      ...charges.map((column) => newLine({ label: column, aggregation: 'sum', column, format })),
      ...deductions.map((column) => newLine({ label: column, aggregation: 'sum', column, format, sign: '-' })),
    ],
  })
  const there = ledgerTab && ledgerTab !== tab ? { tab: ledgerTab, matchColumn: ledgerMatch } : {}
  const ledger = newSection({
    title: 'Receipts',
    kind: 'ledger',
    totalLabel: 'Total received',
    format,
    ...there,
    ...guessLedger(ledgerCols, isDate),
  })
  const hasItems = items.lines.length > 0
  const hasLedger = Boolean(there.tab && ledger.sumColumn)

  const balance = []
  let due = null
  if (hasItems && hasLedger) {
    due = newLine({
      label: 'Balance to collect',
      kind: 'calc',
      format,
      tone: 'high_bad',
      big: true,
      terms: [
        { op: '+', lineId: totalId(items) },
        { op: '-', lineId: totalId(ledger) },
      ],
    })
    balance.push(
      newSection({
        kind: 'list',
        lines: [due, newLine({ label: 'Collected', kind: 'percent', partId: totalId(ledger), wholeId: totalId(items) })],
      })
    )
  }

  const front = [
    ...boxes('', g.top, 2),
    ...boxes('Customer', g.person, 2),
    ...boxes('Vehicle', g.thing, 2),
    ...boxes('Invoice & insurance', g.papers, 2),
    ...(g.steps.length > 1 ? [newSection({ title: 'Progress', kind: 'steps', lines: g.steps.map((c) => newLine({ label: c.replace(/\s*date$/i, ''), kind: 'value', column: c, pick: 'latest', show: 'date' })) })] : []),
  ]
  if (!front.length) front.push(...boxes('', cols.filter((c) => c !== groupBy).slice(0, 10), 2))
  const back = [
    ...balance,
    ...(there.tab ? [ledger] : []),
    ...(hasItems ? [items] : []),
    ...(g.checks.length ? [newSection({ title: 'Documents', kind: 'checks', columns: 3, lines: g.checks.map((c) => newLine({ label: c, kind: 'value', column: c, pick: 'last' })) })] : []),
  ]
  if (!back.length) back.push(newSection({ kind: 'list', lines: [newLine({ label: 'Entries' })] }))

  return {
    mode: 'each',
    view: 'browse',
    groupBy,
    nameColumn,
    showStamp: Boolean(due),
    front: { ...DEFAULT_FLIP.front, title: 'Details', icon: '📋', look: 'paper', lines: [], sections: front },
    back: { ...DEFAULT_FLIP.back, title: 'Receipts & price', icon: '🧾', look: 'paper', lines: [], sections: back },
    statuses: due
      ? [
          newStatus({ label: 'Extra received', tone: 'blue', lineId: due.id, op: 'lt', value: '0' }),
          newStatus({ label: 'Paid', tone: 'green', lineId: due.id, op: 'eq', value: '0' }),
          newStatus({ label: 'Not paid', tone: 'red', lineId: totalId(ledger), op: 'lte', value: '0' }),
          newStatus({ label: 'Part paid', tone: 'amber', op: 'else', value: '' }),
        ]
      : [],
    sortLine: due ? due.id : '',
    sortDir: 'desc',
  }
}

/** A new one, that draws something true the moment it lands. */
export function flipDefaults(cols = [], isDate = () => false) {
  const g = guessSetup(cols)
  if (g.totalColumn && g.paidColumn && g.totalColumn !== g.paidColumn) {
    return { ...DEFAULT_FLIP, ...quickSetup({ ...g, mode: 'one' }) }
  }
  const date = cols.find(isDate)
  const other = cols.find((c) => !isDate(c))
  const front = [newLine({ big: true })]
  if (other) front.push(newLine({ label: `Different ${other}`, aggregation: 'count_distinct', column: other }))
  const back = date
    ? [
        newLine({ label: `First ${date}`, kind: 'value', column: date, pick: 'earliest', show: 'date' }),
        newLine({ label: `Latest ${date}`, kind: 'value', column: date, pick: 'latest', show: 'date' }),
      ]
    : [newLine(other ? { label: `${other} filled`, aggregation: 'count_filled', column: other } : {})]
  return {
    ...DEFAULT_FLIP,
    front: { ...DEFAULT_FLIP.front, lines: front },
    back: { ...DEFAULT_FLIP.back, lines: back },
  }
}
