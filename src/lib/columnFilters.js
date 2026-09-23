import { endOfDay, isBlank, startOfDay, toDate, toNumber } from './dataUtils.js'
import { guessType } from './columnProfile.js'
import { MONTH_NAMES, dateValueIsSet, dateWindow } from './datePresets.js'

// ---------------------------------------------------------------------
// Per-column filters, the way a spreadsheet does them
// ---------------------------------------------------------------------
// A funnel on every column header, opening a searchable list of the values
// actually present, with everything ticked until you untick something.
//
// The behaviour people expect from Excel and Sheets, and the part that is
// easy to get wrong: the options a column offers are the values that survive
// the OTHER columns' filters, not the values in the raw table. Filter Model
// to "SPLENDOR +" and the SKU column should offer Splendor SKUs only --
// otherwise you are choosing between options that would return nothing.

export const BLANK_TOKEN = '\u0000blank'

/** The display text a cell contributes to its column's option list. */
export function cellKey(value) {
  return isBlank(value) ? BLANK_TOKEN : String(value).trim()
}

export function cellLabel(key) {
  return key === BLANK_TOKEN ? '(blank)' : key
}

/** Is this column filtered at all? */
export function columnIsFiltered(filter) {
  if (!filter) return false
  if (Array.isArray(filter.exclude) && filter.exclude.length > 0) return true
  if (dateValueIsSet(filter.date)) return true
  return Boolean(String(filter.text || '').trim())
}

// ---------------------------------------------------------------------
// Date columns
// ---------------------------------------------------------------------
// A date column offered as a list of its distinct values is the worst of
// both worlds: four hundred "12/05/2024"-shaped lines that sort as text, and
// no way to ask the only thing anybody asks of a date -- "this month", "the
// last week", "between the 1st and the 15th".
//
// So a column that IS dates gets a second kind of filter beside the value
// list, stored on the same object as `filter.date` and shaped exactly like a
// date control's value ({ preset, from, to }, see datePresets.js). That is
// deliberate: a named period is stored by NAME and worked out when the
// filter runs, so "Last 7 days" keeps meaning the last seven days rather
// than the seven days it was picked on -- and there is one definition of
// every period in the app, not a second one to drift.
//
// It ANDs with the value list, the same way `text` does: the tree of years
// and months is still there for picking a single day out of the range.

/** How many filled cells to look at when deciding a column holds dates. */
const DATE_SAMPLE = 300

/**
 * Does this column hold dates?
 *
 * Decided from the values, not the header: a column called "Booking" can be
 * a date and one called "Date of birth" can be free text with "n/a" in it.
 * Uses the same test the column profile does -- a recognisable date SHAPE in
 * at least four of every five filled cells -- so the two never disagree about
 * what a column is. Blanks are ignored, and a sample is enough: this runs
 * each time the menu opens, over tables of tens of thousands of rows.
 */
export function isDateColumn(rows, column, dateOrder = 'DMY') {
  const sample = []
  for (const row of rows || []) {
    const value = row?.[column]
    if (isBlank(value)) continue
    sample.push(value)
    if (sample.length >= DATE_SAMPLE) break
  }
  return sample.length > 0 && guessType(sample, dateOrder) === 'date'
}

/**
 * Is this cell inside the window?
 *
 * A window with neither end is "no window" and lets everything through --
 * including blanks. Once either end is set a cell has to BE a date to pass:
 * a blank, or a "Pending" typed into a date column, is not between the 1st
 * and the 15th.
 */
export function inDateWindow(value, window, dateOrder = 'DMY') {
  if (!window || (!window.from && !window.to)) return true
  const d = toDate(isBlank(value) ? '' : String(value).trim(), dateOrder)
  if (!d) return false
  // Whole days at both ends, as the date control's own filter reads them: a
  // typed end date arrives as midnight, and a row stamped 14:20 on that day
  // is still ON that day.
  if (window.from && d < startOfDay(window.from)) return false
  if (window.to && d > endOfDay(window.to)) return false
  return true
}

/**
 * The window each date-filtered column means RIGHT NOW.
 *
 * Worked out once per pass rather than once per row: resolving a named
 * period is a handful of Date operations, and doing it for every row of a
 * long table, for every filtered column, is how a filter that felt instant
 * on a hundred rows takes a second on twenty thousand.
 */
function windowsFor(filters, opts) {
  const out = {}
  for (const column of Object.keys(filters || {})) {
    const date = filters[column]?.date
    if (dateValueIsSet(date)) out[column] = dateWindow(date, { now: opts?.now, fyStart: opts?.fyStart })
  }
  return out
}

/** Every column currently doing something. */
export function activeFilterColumns(filters) {
  return Object.keys(filters || {}).filter((column) => columnIsFiltered(filters[column]))
}

/**
 * Does one row pass one column's filter?
 *
 * `opts` carries what a date test needs and nothing else does: `dateOrder`
 * to read the cell, and either `windows` (worked out once by the caller) or
 * `now` / `fyStart` to work the period out here.
 *
 * Filters store what is EXCLUDED rather than what is included. That is the
 * difference between "everything except Lost" and "only the values that
 * existed when I set this up": with an include list, a value added to the
 * sheet tomorrow would be silently hidden. With an exclude list it shows up,
 * which is what someone who ticked "select all" meant.
 */
export function rowPassesColumn(row, column, filter, opts = {}) {
  if (!columnIsFiltered(filter)) return true

  const key = cellKey(row[column])

  if (filter.exclude?.length && filter.exclude.includes(key)) return false

  if (dateValueIsSet(filter.date)) {
    const window = opts.windows?.[column] || dateWindow(filter.date, { now: opts.now, fyStart: opts.fyStart })
    if (!inDateWindow(row[column], window, opts.dateOrder)) return false
  }

  const text = String(filter.text || '').trim().toLowerCase()
  if (text) {
    const cell = key === BLANK_TOKEN ? '' : key.toLowerCase()

    // A leading comparison operator turns the box into a numeric test --
    // ">100", "<=5". Typing that into a text box is a strong signal, and
    // matching it as literal text would never find anything.
    const m = text.match(/^(>=|<=|>|<|=)\s*(-?[\d.,]+)$/)
    if (m) {
      const n = toNumber(row[column])
      const target = toNumber(m[2])
      if (n === null || target === null) return false
      if (m[1] === '>') return n > target
      if (m[1] === '>=') return n >= target
      if (m[1] === '<') return n < target
      if (m[1] === '<=') return n <= target
      return n === target
    }

    if (!cell.includes(text)) return false
  }

  return true
}

/** Applies every column filter. */
export function applyColumnFilters(rows, filters, opts = {}) {
  const columns = activeFilterColumns(filters)
  if (columns.length === 0) return rows || []
  const ctx = { ...opts, windows: windowsFor(filters, opts) }
  return (rows || []).filter((row) => columns.every((column) => rowPassesColumn(row, column, filters[column], ctx)))
}

/**
 * The options one column's menu should offer, with a count each.
 *
 * Computed from rows that pass every OTHER column's filter -- see the note at
 * the top of this file. `selected` reflects the column's own exclude list, so
 * reopening a menu shows what you last chose.
 */
export function columnOptions(rows, column, filters, cap = 1000, opts = {}) {
  const others = activeFilterColumns(filters).filter((c) => c !== column)
  const ctx = { ...opts, windows: windowsFor(filters, opts) }
  const scoped = (rows || []).filter((row) => others.every((c) => rowPassesColumn(row, c, filters[c], ctx)))

  const counts = new Map()
  for (const row of scoped) {
    const key = cellKey(row[column])
    counts.set(key, (counts.get(key) || 0) + 1)
  }

  const exclude = new Set(filters?.[column]?.exclude || [])
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, label: cellLabel(key), count, selected: !exclude.has(key) }))
    .sort((a, b) => {
      // Blanks last: they are almost never what someone is looking for.
      if (a.key === BLANK_TOKEN) return 1
      if (b.key === BLANK_TOKEN) return -1
      return collator.compare(a.label, b.label)
    })
    .slice(0, cap)
}

/**
 * Would this exclude list leave the column with nothing at all?
 *
 * Checked against EVERY option, not just the ones a search happens to be
 * showing. Judging it from the visible subset was wrong: unticking the last
 * search result would look like "you've excluded everything" and wipe
 * unrelated exclusions the search was hiding.
 */
function excludesEverything(exclude, allOptions) {
  return allOptions.length > 0 && allOptions.every((o) => exclude.has(o.key))
}

/**
 * The exclude list after toggling one value.
 *
 * `allOptions` is the column's full option list; `options` may be a subset
 * when a search is active. Excluding every last value would show an empty
 * table with no obvious way back, so that is treated as "no filter" instead
 * of as a dead end.
 */
export function toggleOption(filter, key, options, allOptions = options) {
  const exclude = new Set(filter?.exclude || [])
  if (exclude.has(key)) exclude.delete(key)
  else exclude.add(key)

  if (excludesEverything(exclude, allOptions)) return { ...filter, exclude: [] }
  return { ...filter, exclude: Array.from(exclude) }
}

/**
 * Tick or untick everything currently listed.
 *
 * Only `options` is touched, so "deselect shown" during a search adds just
 * those to the exclude list and leaves any other exclusions alone.
 *
 * Unlike a single click, this one is allowed to end with EVERYTHING
 * excluded. The dead-end rule exists because unticking the last value one
 * by one is usually a slip, and an empty table with no obvious way back is a
 * bad place to leave somebody. Pressing "select all" when everything is
 * already selected is not a slip -- it is the second half of a toggle -- and
 * there are two ways back in plain sight: the same box, and "Clear filter"
 * underneath it. Snapping straight back to all-selected made the box look
 * broken, which is what it was reported as.
 */
export function setAllOptions(filter, options, selected) {
  const exclude = new Set(filter?.exclude || [])
  for (const option of options) {
    if (selected) exclude.delete(option.key)
    else exclude.add(option.key)
  }
  return { ...filter, exclude: Array.from(exclude) }
}

// ---------------------------------------------------------------------
// The tree a date column's values are picked from
// ---------------------------------------------------------------------
// Years, then months, then days -- the way Excel does it, and for the same
// reason: nobody scans four hundred dates for "the 14th of March", but
// everybody can find March. Newest first, unlike Excel, because on a sales
// or follow-up tab the rows that matter are the recent ones.
//
// The tree is a VIEW over the same exclude list the flat list uses. A day
// holds every option that falls on it -- a timestamp column has a different
// cell for every second, and all of them are one day -- and ticking a node
// ticks all of its options. There is no second selection model to keep in
// step with the first.

/** 'all' | 'none' | 'some' -- whether the options under a node are ticked. */
export function nodeState(options) {
  if (!options || options.length === 0) return 'none'
  const on = options.filter((o) => o.selected).length
  if (on === options.length) return 'all'
  return on === 0 ? 'none' : 'some'
}

const sumCounts = (options) => options.reduce((total, o) => total + o.count, 0)

const pad = (n) => String(n).padStart(2, '0')

/**
 * `options` from `columnOptions`, grouped by the date each one falls on.
 *
 *   { years: [{ key, label, count, options, months: [{ key, label, count,
 *       options, days: [{ key, label, count, options }] }] }],
 *     other: { count, options } | null }
 *
 * `other` is everything that is not a date -- the blank cells and any "n/a"
 * typed into the column -- kept as its own node so it can still be ticked
 * off, which is the only way to hide undated rows.
 */
export function dateTree(options, dateOrder = 'DMY') {
  const years = new Map()
  const other = []

  for (const option of options || []) {
    const d = option.key === BLANK_TOKEN ? null : toDate(option.key, dateOrder)
    if (!d) {
      other.push(option)
      continue
    }
    const y = d.getFullYear()
    const m = d.getMonth()
    const day = d.getDate()

    if (!years.has(y)) years.set(y, new Map())
    const months = years.get(y)
    if (!months.has(m)) months.set(m, new Map())
    const days = months.get(m)
    if (!days.has(day)) days.set(day, [])
    days.get(day).push(option)
  }

  const newestFirst = (a, b) => b[0] - a[0]

  return {
    years: Array.from(years.entries())
      .sort(newestFirst)
      .map(([y, months]) => {
        const monthNodes = Array.from(months.entries())
          .sort(newestFirst)
          .map(([m, days]) => {
            const dayNodes = Array.from(days.entries())
              .sort(newestFirst)
              .map(([day, atDay]) => ({
                key: `${y}-${pad(m + 1)}-${pad(day)}`,
                label: new Date(y, m, day).toLocaleDateString(undefined, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                }),
                count: sumCounts(atDay),
                options: atDay,
              }))
            const inMonth = dayNodes.flatMap((n) => n.options)
            return { key: `${y}-${pad(m + 1)}`, label: MONTH_NAMES[m], count: sumCounts(inMonth), options: inMonth, days: dayNodes }
          })
        const inYear = monthNodes.flatMap((n) => n.options)
        return { key: String(y), label: String(y), count: sumCounts(inYear), options: inYear, months: monthNodes }
      }),
    other: other.length ? { count: sumCounts(other), options: other } : null,
  }
}

/**
 * Rows a date window covers, out of the options a menu is showing.
 *
 * Says how many rows the period will keep BEFORE anything else is applied,
 * which is the number somebody picking "Last month" wants to see -- and the
 * one that tells them the column has no rows in that period at all.
 */
export function countInWindow(options, window, dateOrder = 'DMY') {
  let total = 0
  for (const option of options || []) {
    if (inDateWindow(option.key === BLANK_TOKEN ? '' : option.key, window, dateOrder)) total += option.count
  }
  return total
}

/**
 * Compares two cells of a date column.
 *
 * The table sorted every column as text, which orders "03/06/2024" before
 * "12/05/2024" -- June ahead of May -- because it reads the day first. A
 * cell that is not a date goes last in either direction: an empty cell is
 * not the oldest date there is.
 */
export function compareDateCells(a, b, dir = 'asc', dateOrder = 'DMY') {
  const da = isBlank(a) ? null : toDate(String(a).trim(), dateOrder)
  const db = isBlank(b) ? null : toDate(String(b).trim(), dateOrder)
  if (!da && !db) return 0
  if (!da) return 1
  if (!db) return -1
  const diff = da.getTime() - db.getTime()
  return dir === 'asc' ? diff : -diff
}
