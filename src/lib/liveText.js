// ---------------------------------------------------------------------
// Live text -- numbers inside a title, a control's label, a button's name
// ---------------------------------------------------------------------
// A name that says what is in it: "Pending (42)", "Sales · ₹12.5 L this
// month", "Overdue — 7", "Branches (12)". Written into the text itself, in
// braces, in the same formula language as calculated columns:
//
//     Pending ({COUNTIF([Status] = "Pending")})
//     Sales {SUM([Amount]) | lakh}
//     {PERCENT(ISFILLED([Delivery Date])) | 0}% delivered
//     Leads ({COUNT()} of {UNFILTERED(COUNT())})
//
// A `| format` after the formula says how a number is written (comma,
// lakh, crore, compact, percent, 0.0, date…). `{{` and `}}` are a brace.
//
// Measured over the rows the thing is showing: a widget's title over the
// widget's rows, a page control over its tab, a button over its tab --
// so the numbers follow the filters on the page.
//
// FAST BY CONSTRUCTION. Text without a brace is returned untouched and costs
// one `includes`. Each template is parsed once, ever; each answer is kept
// against the exact rows array it was worked out from (the page keeps those
// stable until data or filters change), so a re-render costs a lookup.
//
// Pure.

import { formatNumber, isBlank, toDate, toNumber } from './dataUtils.js'
import { evaluateFormula, parseFormula, truthy } from './formula.js'
import { matchesConditions } from './filterEngine.js'

// ---------------------------------------------------------------------
// The functions that measure a set of rows
// ---------------------------------------------------------------------
// Each argument is an ordinary row formula -- `SUM([Qty] * [Price])`,
// `COUNTIF([Status] = "Open" AND DAYSSINCE([Date]) > 7)` -- worked out for
// every row. And it may itself hold one of these, measured over the same
// rows first: `COUNTIF([Amount] > AVG([Amount]))`.
export const LIVE_FUNCTIONS = {
  COUNT: { arity: [0, 1], group: 'Count', hint: 'COUNT() — rows · COUNT([Column]) — rows where it is filled' },
  COUNTIF: { arity: [1, 1], group: 'Count', hint: 'COUNTIF([Status] = "Pending") — rows where the test holds' },
  COUNTBLANK: { arity: [1, 1], group: 'Count', hint: 'COUNTBLANK([Column]) — rows where it is empty' },
  DISTINCT: { arity: [1, 1], group: 'Count', hint: 'DISTINCT([Branch]) — how many different values' },
  PERCENT: { arity: [1, 1], group: 'Count', hint: 'PERCENT([Status] = "Done") — share of rows, 0-100' },
  MATCHING: { arity: [0, 0], group: 'Count', hint: 'MATCHING() — on a button: the rows it would select' },

  SUM: { arity: [1, 1], group: 'Measure', hint: 'SUM([Amount])' },
  SUMIF: { arity: [2, 2], group: 'Measure', hint: 'SUMIF([Amount], [Status] = "Paid")' },
  AVG: { arity: [1, 1], group: 'Measure', hint: 'AVG([Amount])' },
  AVGIF: { arity: [2, 2], group: 'Measure', hint: 'AVGIF([Amount], [Branch] = "Pune")' },
  MEDIAN: { arity: [1, 1], group: 'Measure', hint: 'MEDIAN([Amount])' },
  MINOF: { arity: [1, 1], group: 'Measure', hint: 'MINOF([Amount]) — the smallest' },
  MAXOF: { arity: [1, 1], group: 'Measure', hint: 'MAXOF([Amount]) — the largest' },
  // The calculated-column names for the same things, so a formula learned
  // there works here too.
  TOTAL: { arity: [1, 1], group: 'Measure', hint: 'TOTAL([Amount]) — the same as SUM' },
  AVERAGE: { arity: [1, 1], group: 'Measure', hint: 'AVERAGE([Amount]) — the same as AVG' },
  COUNTROWS: { arity: [0, 0], group: 'Count', hint: 'COUNTROWS() — the same as COUNT()' },

  TOPVALUE: { arity: [1, 1], group: 'Values', hint: 'TOPVALUE([Model]) — the most common value' },
  FIRSTVALUE: { arity: [1, 1], group: 'Values', hint: 'FIRSTVALUE([Name]) — from the first row' },
  LASTVALUE: { arity: [1, 1], group: 'Values', hint: 'LASTVALUE([Name]) — from the last row' },
  LATEST: { arity: [1, 1], group: 'Values', hint: 'LATEST([Date]) — the most recent date' },
  EARLIEST: { arity: [1, 1], group: 'Values', hint: 'EARLIEST([Date]) — the oldest date' },

  UNFILTERED: { arity: [1, 1], group: 'Which rows', hint: 'UNFILTERED(COUNT()) — before the page’s filters' },
  TAB: { arity: [2, 2], group: 'Which rows', hint: 'TAB("Customers", COUNT()) — another tab on this page' },
  VALUE: { arity: [0, 0], group: 'Which rows', hint: 'VALUE() — on a control: what is picked in it' },
}

/** Every live function, grouped, for the helper. */
export function liveFunctionHelp() {
  const groups = new Map()
  for (const [name, meta] of Object.entries(LIVE_FUNCTIONS)) {
    if (!groups.has(meta.group)) groups.set(meta.group, [])
    groups.get(meta.group).push({ name, hint: meta.hint })
  }
  return Array.from(groups, ([group, items]) => ({ group, items }))
}

// ---------------------------------------------------------------------
// Formats
// ---------------------------------------------------------------------
// The number formats every widget already offers, plus the short words a
// person types without looking them up.
const FORMAT_ALIASES = {
  lakh: 'inr_lakh',
  lakhs: 'inr_lakh',
  l: 'inr_lakh',
  crore: 'inr_crore',
  crores: 'inr_crore',
  cr: 'inr_crore',
  rupees: 'inr',
  '₹': 'inr',
  k: 'compact',
  short: 'compact',
  '%': 'percent',
  pct: 'percent',
  '0': 'plain0',
  '0.0': 'decimal1',
  '0.00': 'decimal2',
  number: 'comma',
}

export const LIVE_FORMATS = ['comma', 'lakh', 'crore', 'inr', 'compact', 'percent', '0', '0.0', '0.00', 'date', 'upper', 'lower']

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dateText = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`

/** One value, written for a person. */
export function formatLive(value, format = '', dateOrder = 'DMY') {
  const f = String(format || '').trim().toLowerCase()
  if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) return '—'
  if (Array.isArray(value)) return value.map((v) => formatLive(v, f, dateOrder)).join(', ')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '—' : dateText(value)

  if (f === 'upper') return String(value).toUpperCase()
  if (f === 'lower') return String(value).toLowerCase()
  if (f === 'date') {
    const d = toDate(value, dateOrder)
    return d ? dateText(d) : String(value)
  }

  const n = typeof value === 'number' ? value : null
  if (n === null) return String(value)
  const resolved = FORMAT_ALIASES[f] || f
  if (resolved === 'plain0') return Math.round(n).toLocaleString('en-IN')
  if (resolved) return formatNumber(n, resolved)
  // No format asked for: whole numbers grouped the Indian way, fractions to
  // two places -- what a count or an average should look like in a title.
  return Number.isInteger(n)
    ? n.toLocaleString('en-IN')
    : n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

// ---------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------
/** Is there anything live in this text at all? One `includes`. */
export function hasLiveText(text) {
  return typeof text === 'string' && text.includes('{')
}

const compiled = new Map()
const COMPILED_MAX = 500

/**
 * Text, split into its plain runs and its formulas, each formula parsed.
 * Once per distinct text, ever.
 */
export function compileLiveText(text) {
  const source = String(text ?? '')
  const hit = compiled.get(source)
  if (hit) return hit

  const parts = []
  let plain = ''
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    // A doubled brace is a brace.
    if ((ch === '{' || ch === '}') && source[i + 1] === ch) {
      plain += ch
      i += 2
      continue
    }
    if (ch !== '{') {
      plain += ch
      i += 1
      continue
    }
    // The matching close, skipping anything inside "text" or [a column] --
    // a brace in either belongs to it.
    let j = i + 1
    let quote = null
    let bracket = false
    for (; j < source.length; j++) {
      const c = source[j]
      if (quote) {
        if (c === quote) quote = null
      } else if (bracket) {
        if (c === ']') bracket = false
      } else if (c === '"' || c === "'") quote = c
      else if (c === '[') bracket = true
      else if (c === '}') break
    }
    if (j >= source.length) {
      // An open brace with no close: plain text, and a note for the editor.
      parts.push({ text: plain }, { raw: source.slice(i), error: 'A “{” is never closed' })
      plain = ''
      i = source.length
      break
    }
    if (plain) parts.push({ text: plain })
    plain = ''
    parts.push(compileBlock(source.slice(i + 1, j)))
    i = j + 1
  }
  if (plain) parts.push({ text: plain })

  const out = { parts, live: parts.some((p) => !('text' in p)) }
  if (compiled.size >= COMPILED_MAX) compiled.clear()
  compiled.set(source, out)
  return out
}

/** One `{formula | format}`. */
function compileBlock(inner) {
  // The format is after the LAST bar that sits outside text and columns.
  let cut = -1
  let quote = null
  let bracket = false
  for (let k = 0; k < inner.length; k++) {
    const c = inner[k]
    if (quote) {
      if (c === quote) quote = null
    } else if (bracket) {
      if (c === ']') bracket = false
    } else if (c === '"' || c === "'") quote = c
    else if (c === '[') bracket = true
    else if (c === '|') cut = k
  }
  const formula = (cut === -1 ? inner : inner.slice(0, cut)).trim()
  const format = cut === -1 ? '' : inner.slice(cut + 1).trim()
  const raw = `{${inner}}`
  if (!formula) return { raw, error: 'An empty {}' }
  const parsed = parseFormula(formula, LIVE_FUNCTIONS)
  if (parsed.error) return { raw, error: parsed.error }
  return { raw, ast: parsed.ast, format, columns: columnsOf(parsed.ast) }
}

function columnsOf(ast, into = new Set()) {
  if (!ast || typeof ast !== 'object') return into
  // TAB("other", …) reads another tab's columns, which this one cannot check.
  if (ast.kind === 'call' && ast.name === 'TAB') return into
  if (ast.kind === 'column') into.add(ast.name)
  for (const key of ['arg', 'left', 'right']) if (ast[key]) columnsOf(ast[key], into)
  for (const arg of [...(ast.args || []), ...(ast.items || [])]) columnsOf(arg, into)
  return into
}

// ---------------------------------------------------------------------
// Working it out
// ---------------------------------------------------------------------
const hasLive = (node) => {
  if (!node || typeof node !== 'object') return false
  if (node.kind === 'call' && LIVE_FUNCTIONS[node.name]) return true
  for (const key of ['arg', 'left', 'right']) if (hasLive(node[key])) return true
  return [...(node.args || []), ...(node.items || [])].some(hasLive)
}

const literal = (value) => ({ kind: 'literal', value })

/** Each row's value for a row formula. */
function perRow(node, rows, ctx) {
  // The common case -- SUM([Amount]), DISTINCT([Branch]) -- read straight
  // off the row, without the formula evaluator in between.
  if (node?.kind === 'column') {
    const name = node.name
    return (rows || []).map((row) => (row?.[name] === undefined ? null : row[name]))
  }
  const ast = resolve(node, rows, ctx)
  const opts = { dateOrder: ctx.dateOrder, today: ctx.today }
  return (rows || []).map((row) => evaluateFormula(ast, row, opts))
}

/** The node, with every live function in it already replaced by its answer. */
function resolve(node, rows, ctx) {
  if (!node || typeof node !== 'object' || !hasLive(node)) return node
  if (node.kind === 'call' && LIVE_FUNCTIONS[node.name]) return literal(measure(node, rows, ctx))
  const out = { ...node }
  for (const key of ['arg', 'left', 'right']) if (node[key]) out[key] = resolve(node[key], rows, ctx)
  if (node.args) out.args = node.args.map((a) => resolve(a, rows, ctx))
  if (node.items) out.items = node.items.map((a) => resolve(a, rows, ctx))
  return out
}

const numbers = (values) => values.map((v) => (typeof v === 'number' ? v : toNumber(v))).filter((n) => n !== null && Number.isFinite(n))
const filled = (v) => !(v === null || v === undefined || (typeof v === 'string' && isBlank(v)))

/** One live function, over a set of rows. */
function measure(node, rows, ctx) {
  const list = rows || []
  const [a, b] = node.args
  switch (node.name) {
    case 'COUNT':
    case 'COUNTROWS':
      return a ? perRow(a, list, ctx).filter(filled).length : list.length
    case 'COUNTIF':
      return perRow(a, list, ctx).filter(truthy).length
    case 'COUNTBLANK':
      return perRow(a, list, ctx).filter((v) => !filled(v)).length
    case 'DISTINCT':
      return new Set(perRow(a, list, ctx).filter(filled).map((v) => String(v).trim().toLowerCase())).size
    case 'PERCENT':
      return list.length ? (perRow(a, list, ctx).filter(truthy).length / list.length) * 100 : null
    case 'MATCHING':
      return (ctx.matching || list).length

    case 'SUM':
    case 'TOTAL':
      return numbers(perRow(a, list, ctx)).reduce((s, n) => s + n, 0)
    case 'SUMIF': {
      const values = perRow(a, list, ctx)
      const tests = perRow(b, list, ctx)
      return numbers(values.filter((_, i) => truthy(tests[i]))).reduce((s, n) => s + n, 0)
    }
    case 'AVG':
    case 'AVERAGE': {
      const ns = numbers(perRow(a, list, ctx))
      return ns.length ? ns.reduce((s, n) => s + n, 0) / ns.length : null
    }
    case 'AVGIF': {
      const values = perRow(a, list, ctx)
      const tests = perRow(b, list, ctx)
      const ns = numbers(values.filter((_, i) => truthy(tests[i])))
      return ns.length ? ns.reduce((s, n) => s + n, 0) / ns.length : null
    }
    case 'MEDIAN': {
      const ns = numbers(perRow(a, list, ctx)).sort((x, y) => x - y)
      if (!ns.length) return null
      const mid = Math.floor(ns.length / 2)
      return ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2
    }
    case 'MINOF':
    case 'MAXOF': {
      const ns = numbers(perRow(a, list, ctx))
      if (!ns.length) return null
      return ns.reduce((m, n) => (node.name === 'MINOF' ? Math.min(m, n) : Math.max(m, n)))
    }

    case 'TOPVALUE': {
      const counts = new Map()
      for (const v of perRow(a, list, ctx)) {
        if (!filled(v)) continue
        const key = String(v).trim()
        counts.set(key, (counts.get(key) || 0) + 1)
      }
      let best = null
      for (const [key, n] of counts) if (!best || n > best[1]) best = [key, n]
      return best ? best[0] : null
    }
    case 'FIRSTVALUE':
    case 'LASTVALUE': {
      const values = perRow(a, list, ctx).filter(filled)
      return values.length ? values[node.name === 'FIRSTVALUE' ? 0 : values.length - 1] : null
    }
    case 'LATEST':
    case 'EARLIEST': {
      let best = null
      for (const v of perRow(a, list, ctx)) {
        const d = v instanceof Date ? v : toDate(v, ctx.dateOrder)
        if (!d) continue
        if (!best || (node.name === 'LATEST' ? d > best : d < best)) best = d
      }
      return best
    }

    case 'UNFILTERED':
      return evaluateOver(a, ctx.allRows || list, ctx)
    case 'TAB': {
      const name = String(evaluateOver(a, [], ctx) ?? '').trim().toLowerCase()
      const tabs = ctx.rowsByTab || {}
      const key =
        Object.keys(tabs).find((k) => k.toLowerCase() === name) ||
        // A tab named by its own name, without the sheet in front of it.
        Object.keys(tabs).find((k) => k.toLowerCase().split(/\s*[·:]+\s*/).pop() === name)
      return key ? evaluateOver(b, tabs[key], { ...ctx, allRows: tabs[key], matching: null }) : null
    }
    case 'VALUE': {
      const v = ctx.value
      if (v === undefined || v === null || v === '' || v === '__ALL__') return null
      if (Array.isArray(v)) return v.length ? v.join(', ') : null
      if (typeof v === 'object') {
        const from = v.from ?? ''
        const to = v.to ?? ''
        return from || to ? `${from || '…'} – ${to || '…'}` : null
      }
      return v === true ? 'On' : String(v)
    }
    default:
      return null
  }
}

/** A whole formula, over a set of rows, to one value. */
function evaluateOver(ast, rows, ctx) {
  const resolved = resolve(ast, rows, ctx)
  return evaluateFormula(resolved, {}, { dateOrder: ctx.dateOrder, today: ctx.today })
}

// Answers kept against the rows they came from, so a re-render is a lookup.
const answers = new WeakMap()
const NO_ROWS = []

function remembered(rows, allRows, rowsByTab) {
  let a = answers.get(rows)
  if (!a) answers.set(rows, (a = new WeakMap()))
  let b = a.get(allRows)
  if (!b) a.set(allRows, (b = new WeakMap()))
  let c = b.get(rowsByTab)
  if (!c) b.set(rowsByTab, (c = new Map()))
  return c
}

/**
 * The text, with every `{…}` worked out.
 *
 *   rows       what the thing is showing (a widget's rows, a tab's)
 *   allRows    the same before the page's filters -- for UNFILTERED()
 *   rowsByTab  every tab on the page by its name -- for TAB()
 *   matching   a button's rows -- for MATCHING()
 *   value      a control's current value -- for VALUE()
 *
 * A formula that cannot be worked out reads "—": a viewer is never shown a
 * formula, and the editor says what is wrong with it (see checkLiveText).
 */
export function renderLiveText(text, ctx = {}) {
  if (!hasLiveText(text)) return text
  const { parts, live } = compileLiveText(text)
  if (!live) return parts.map((p) => p.text ?? p.raw ?? '').join('')

  const rows = Array.isArray(ctx.rows) ? ctx.rows : NO_ROWS
  const full = {
    dateOrder: ctx.dateOrder || 'DMY',
    today: ctx.today,
    allRows: Array.isArray(ctx.allRows) ? ctx.allRows : rows,
    rowsByTab: ctx.rowsByTab || null,
    matching: Array.isArray(ctx.matching) ? ctx.matching : null,
    value: ctx.value,
  }

  // Only what depends on nothing but the rows is kept: a control's value
  // and a button's own rows change without the rows changing.
  const cacheable = full.matching === null && full.value === undefined
  const day = new Date().toDateString()
  const key = `${day}\u0001${full.dateOrder}\u0001${text}`
  const store = cacheable ? remembered(rows, full.allRows, full.rowsByTab || answers) : null
  if (store?.has(key)) return store.get(key)

  const out = parts
    .map((p) => {
      if ('text' in p) return p.text
      if (p.error) return '—'
      return formatLive(evaluateOver(p.ast, rows, full), p.format, full.dateOrder)
    })
    .join('')
  store?.set(key, out)
  return out
}

/**
 * What is wrong with this text, for the editor -- every broken formula and
 * every column it names that the rows do not have. Empty when it is fine.
 */
export function checkLiveText(text, columns = null) {
  if (!hasLiveText(text)) return []
  const problems = []
  const known = Array.isArray(columns) && columns.length ? new Set(columns) : null
  for (const p of compileLiveText(text).parts) {
    if ('text' in p) continue
    if (p.error) {
      problems.push(`${p.raw}: ${p.error}`)
      continue
    }
    if (known) {
      for (const c of p.columns) if (!known.has(c)) problems.push(`${p.raw}: there is no column “${c}”`)
    }
    const f = p.format.toLowerCase()
    if (f && !LIVE_FORMATS.includes(f) && !FORMAT_ALIASES[f] && !isNumberFormat(f)) {
      problems.push(`${p.raw}: “${p.format}” is not a format`)
    }
  }
  return problems
}

const NUMBER_FORMAT_NAMES = [
  'plain', 'comma', 'inr', 'percent', 'compact', 'inr_compact', 'inr_lakh', 'inr_crore',
  'usd', 'usd_compact', 'eur', 'gbp', 'decimal1', 'decimal2', 'percent1', 'signed',
]
const isNumberFormat = (f) => NUMBER_FORMAT_NAMES.includes(f)

/** A widget with its title worked out, or the same widget if it has none. */
export function withLiveTitle(widget, ctx) {
  if (!widget || !hasLiveText(widget.title)) return widget
  const title = renderLiveText(widget.title, ctx)
  return title === widget.title ? widget : { ...widget, title, titleTemplate: widget.title }
}

const ASKS_MATCHING = /MATCHING\s*\(/i
const ASKS_VALUE = /VALUE\s*\(/i

/**
 * Controls and buttons with their labels worked out.
 *
 * The SAME array back when no label is live -- nearly every page -- so
 * nothing downstream sees a change.
 *
 *   rowsFor(control)     the rows it is measured over (its tab, filtered)
 *   allRowsFor(control)  the same before the filters
 *   valueFor(control)    what is picked in it, for VALUE()
 */
export function withLiveLabels(controls, ctx = {}) {
  const list = controls || []
  if (!list.some((c) => hasLiveText(c?.label))) return controls
  return list.map((c) => {
    if (!hasLiveText(c?.label)) return c
    const rows = ctx.rowsFor?.(c) || []
    const label = renderLiveText(c.label, {
      rows,
      allRows: ctx.allRowsFor?.(c) || rows,
      rowsByTab: ctx.rowsByTab,
      dateOrder: ctx.dateOrder,
      // Asked for only when the label uses them, so every other label keeps
      // its answer cached against the rows.
      matching: c.kind === 'button' && ASKS_MATCHING.test(c.label) ? buttonRows(c, rows, ctx.dateOrder) : undefined,
      value: ASKS_VALUE.test(c.label) ? (ctx.valueFor?.(c) ?? null) : undefined,
    })
    return label === c.label ? c : { ...c, label, labelTemplate: c.label }
  })
}

/** The rows a button's own conditions select, among these. */
/** The tab a control is about: its own, or -- a button -- its first condition's. */
export function liveTabOf(control) {
  return control?.tab || (control?.conditions || []).find((c) => c?.tab)?.tab || ''
}

function buttonRows(button, rows, dateOrder = 'DMY') {
  const tab = liveTabOf(button)
  const conds = (button.conditions || []).filter((c) => c && (!c.tab || !tab || c.tab === tab))
  if (conds.length === 0) return rows
  return rows.filter((row) => matchesConditions(row, conds, button.match || 'all', dateOrder))
}
