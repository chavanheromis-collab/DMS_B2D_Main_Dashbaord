import { isBlank, shownValue, toDate, toNumber, startOfDay, endOfDay, fromDateInput } from './dataUtils.js'
import { filterFitsTab, matchesConditions } from './filterEngine.js'
import { isGroupToken, matchesGroupToken } from './groupToken.js'

// ---------------------------------------------------------------------
// Per-widget controls
// ---------------------------------------------------------------------
// Controls that live ON one widget and narrow only that widget, leaving the
// rest of the canvas alone. Distinct from the page-level filter bar, which
// spans every widget reading a tab.
//
// The distinction earns its keep constantly: a table of "all quotations"
// wants its own status dropdown and an amount slider without disturbing the
// KPIs sitting beside it, and a chart wants a "top 10" limiter that would be
// meaningless applied page-wide.
//
// This started life as in-TABLE controls. It now serves every widget
// types, because the rendering moved up into the canvas wrapper -- the
// widgets themselves never learned that controls exist.

export const CONTROL_KINDS = [
  { value: 'select', label: 'Dropdown', hint: 'One value from the column.', needsColumn: true },
  { value: 'multi', label: 'Chips (multi-choice)', hint: 'Any number of values.', needsColumn: true },
  { value: 'search', label: 'Search box', hint: 'Free text across one column, or across every column.', needsColumn: true },
  { value: 'button', label: 'Condition button', hint: 'A saved set of conditions, toggled on and off.' },
  { value: 'range', label: 'Slider — number range', hint: 'Two handles. Bounds read from the data.', needsColumn: true },
  { value: 'threshold', label: 'Slider — single threshold', hint: 'One handle: at least / at most.', needsColumn: true },
  { value: 'stepper', label: 'Slider — stepped', hint: 'Snaps to your own steps, with tick labels.', needsColumn: true },
  { value: 'dateslider', label: 'Slider — last N days', hint: 'Drag back through time on a date column.', needsColumn: true },
  { value: 'date', label: 'Date range', hint: 'Two date boxes.', needsColumn: true },
  { value: 'topn', label: 'Slider — top N rows', hint: 'Keeps the first N rows after everything else.' },
]

/**
 * A search box's column when it looks everywhere: every column the row
 * has, the blended ones and the calculated ones included. A value no sheet
 * header can be, so it never collides with a real column.
 */
export const ANY_COLUMN = '*'

/** "Any column", or the column's own name -- for labels and lists. */
export function searchColumnLabel(column) {
  return column === ANY_COLUMN ? 'Any column' : column || ''
}

/** The columns a search box offers: anywhere first, then the tab's own. */
export function searchColumnOptions(cols = []) {
  return [{ value: ANY_COLUMN, label: 'Any column (search everything)' }, ...(cols || [])]
}

/**
 * Does a row match a search?
 *
 * Over ONE column it is what it always was: the text, anywhere in that
 * cell. Over ANY column the text is taken a word at a time and every word
 * has to turn up somewhere in the row -- "ravi pune" finds Ravi's row in
 * Pune even though the two words sit in different columns, which a single
 * phrase never could. Internal bookkeeping fields (`__row` and the like)
 * are not searched: nobody typed them, and a match on one is inexplicable.
 */
export function rowMatchesSearch(row, column, query) {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) return true
  if (column !== ANY_COLUMN) return String(row?.[column] ?? '').toLowerCase().includes(q)
  const cells = []
  for (const [key, value] of Object.entries(row || {})) {
    if (key.startsWith('__') || value === null || value === undefined || typeof value === 'object') continue
    cells.push(String(value).toLowerCase())
  }
  // Joined with a character no cell holds, so a word cannot match across
  // the seam between two cells.
  const haystack = cells.join('\u0001')
  return q.split(/\s+/).every((word) => haystack.includes(word))
}

export function controlMeta(kind) {
  return CONTROL_KINDS.find((k) => k.value === kind) || CONTROL_KINDS[0]
}

export function controlNeedsColumn(kind) {
  return controlMeta(kind).needsColumn === true
}

/** Is this control currently narrowing anything? */
export function controlIsActive(control, value) {
  if (value === undefined || value === null) return false
  switch (control.kind) {
    case 'button':
      return value === true
    case 'multi':
      return Array.isArray(value) && value.length > 0
    case 'range':
    case 'date':
      return Boolean(value.from !== undefined && value.from !== '') || Boolean(value.to !== undefined && value.to !== '')
    case 'threshold':
    case 'dateslider':
    case 'topn':
      return value !== '' && Number.isFinite(Number(value))
    case 'search':
      return String(value).trim() !== ''
    case 'select':
    default:
      return value !== '' && value !== '__ALL__'
  }
}

/** Any control on this widget currently doing something? */
export function anyControlActive(controls, values) {
  return (controls || []).some((c) => controlIsActive(c, values?.[c.id]))
}

/**
 * The smallest and largest number a column actually holds, or nulls when it
 * holds none.
 *
 * Separate from `numericBounds` because the two are asked different
 * questions. A slider must end up with a track it is possible to drag
 * whatever the data says, so its bounds invent 0-100 out of an empty
 * column; a LABEL saying what the page holds must not invent anything, and
 * "0 - 100" over a column with no numbers in it is simply false.
 */
export function numericSpan(rows, column) {
  let min = null
  let max = null
  for (const row of rows || []) {
    const n = toNumber(row?.[column])
    if (n === null) continue
    if (min === null || n < min) min = n
    if (max === null || n > max) max = n
  }
  return { min, max }
}

/**
 * The same question about a date column: earliest and latest, or nulls.
 *
 * `dateOrder` is passed through rather than assumed, so 05/06/2024 is read
 * the way the rest of the page reads it -- a span computed in the other
 * order would put the earliest date after the latest one and say so on
 * screen.
 */
export function dateSpan(rows, column, dateOrder = 'DMY') {
  let min = null
  let max = null
  for (const row of rows || []) {
    const d = toDate(row?.[column], dateOrder)
    if (!d) continue
    if (min === null || d < min) min = d
    if (max === null || d > max) max = d
  }
  return { min, max }
}

/**
 * The numeric bounds for a slider, taken from the column's REAL values
 * unless the admin pinned them.
 *
 * Reading bounds from the data is what keeps a slider honest as the sheet
 * grows -- a hard-coded max of 100,000 silently becomes a filter the day
 * someone books a bigger order.
 */
export function numericBounds(rows, column, control = {}) {
  const pinnedMin = toNumber(control.min)
  const pinnedMax = toNumber(control.max)
  if (pinnedMin !== null && pinnedMax !== null && pinnedMax > pinnedMin) {
    return { min: pinnedMin, max: pinnedMax }
  }

  const { min: lo, max: hi } = numericSpan(rows, column)
  if (lo === null) return { min: 0, max: 100 }

  const min = pinnedMin !== null ? pinnedMin : Math.floor(lo)
  let max = pinnedMax !== null ? pinnedMax : Math.ceil(hi)
  // A column where every row holds the same number would give a zero-width
  // track that cannot be dragged.
  if (max <= min) max = min + 1
  return { min, max }
}

/**
 * Those bounds, widened if need be to contain the value the control is
 * holding right now.
 *
 * The moment a slider's ends started following the page, it inherited the
 * failure the dropdowns solved long ago -- `controlOptions` keeps a
 * SELECTED value on the list however far the page has narrowed, because a
 * value that is still filtering has to stay reachable. A track has the same
 * problem in its own shape: set the amount slider to fifty lakh, then pick
 * a branch whose biggest order is two, and the track no longer contains its
 * own handle. The filter is still applied, the page is still narrowed by
 * it, and there is no longer any way to drag it back.
 *
 * So the track always reaches the value. Same rule, same reason: whatever
 * narrowed a control must never take away the way back out of it.
 *
 * A two-handled slider holds `{ from, to }` and a threshold holds a bare
 * number; both are read here so neither kind has to know about the other.
 */
export function boundsHolding(bounds, value) {
  const held = value && typeof value === 'object' ? [value.from, value.to] : [value]

  let { min, max } = bounds
  for (const raw of held) {
    const n = toNumber(raw)
    if (n === null) continue
    if (n < min) min = n
    if (n > max) max = n
  }
  return min === bounds.min && max === bounds.max ? bounds : { min, max }
}

/** A sensible step so a slider has ~100 stops rather than 4 or 4 million. */
export function stepFor(min, max, control = {}) {
  const pinned = toNumber(control.step)
  if (pinned !== null && pinned > 0) return pinned
  const span = Math.abs(max - min)
  if (span <= 10) return 0.1
  return Math.max(1, Math.round(span / 100))
}

/** The tick values for a stepped slider. */
export function stepperTicks(control) {
  const raw = String(control.steps || '')
    .split(',')
    .map((s) => toNumber(s))
    .filter((n) => n !== null)
  return raw.length >= 2 ? Array.from(new Set(raw)).sort((a, b) => a - b) : [0, 25, 50, 75, 100]
}

// ---------------------------------------------------------------------
// Applying controls
// ---------------------------------------------------------------------
function applyOne(rows, control, value, dateOrder) {
  const column = control.column
  // Whatever the control's own list offered -- see `shownValue`.
  const shown = (row) => shownValue(row, control, dateOrder)

  switch (control.kind) {
    case 'button':
      return rows.filter((row) => matchesConditions(row, control.conditions, control.match || 'all', dateOrder))

    case 'multi': {
      const wanted = new Set(value.map((v) => String(v).trim()))
      // Bucketed, the control lists "2026" rather than four hundred dates,
      // so what it compares against is the bucket, not the cell.
      return rows.filter((row) => wanted.has(shown(row)) || value.some((v) => matchesGroupToken(row, control, v) === true))
    }

    case 'search':
      return rows.filter((row) => rowMatchesSearch(row, column, value))

    case 'range':
    case 'stepper': {
      const from = toNumber(value.from)
      const to = toNumber(value.to)
      return rows.filter((row) => {
        const n = toNumber(row[column])
        if (n === null) return false
        if (from !== null && n < from) return false
        if (to !== null && n > to) return false
        return true
      })
    }

    case 'threshold': {
      const n = toNumber(value)
      if (n === null) return rows
      const atMost = control.direction === 'lte'
      return rows.filter((row) => {
        const v = toNumber(row[column])
        if (v === null) return false
        return atMost ? v <= n : v >= n
      })
    }

    case 'date': {
      const from = fromDateInput(value.from)
      const to = fromDateInput(value.to)
      return rows.filter((row) => {
        const d = toDate(row[column], dateOrder)
        if (!d) return false
        if (from && d < startOfDay(from)) return false
        if (to && d > endOfDay(to)) return false
        return true
      })
    }

    case 'dateslider': {
      const days = toNumber(value)
      if (days === null) return rows
      const now = new Date()
      const cutoff = startOfDay(new Date(now.getTime() - days * 86400000))
      return rows.filter((row) => {
        const d = toDate(row[column], dateOrder)
        if (!d) return false
        return d >= cutoff && d <= endOfDay(now)
      })
    }

    case 'topn':
      // Handled after everything else -- see applyWidgetControls.
      return rows

    case 'select':
    default:
      // A heading picked: every value under it. See lib/groupToken.js.
      if (isGroupToken(value)) return rows.filter((row) => matchesGroupToken(row, control, value) === true)
      return rows.filter((row) => shown(row) === String(value).trim())
  }
}

/**
 * Runs a widget's own controls over its rows.
 *
 * `topn` is deliberately applied LAST, whatever order the admin put the
 * controls in: "top 10" has to mean the top 10 of what survived the other
 * controls, not the top 10 of the raw tab which the others then whittle down
 * to three.
 */
export function applyWidgetControls(rows, controls, values, dateOrder = 'DMY') {
  let out = rows || []
  let topN = null

  for (const control of controls || []) {
    const value = values?.[control.id]
    if (!controlIsActive(control, value)) continue
    if (control.kind === 'topn') {
      topN = Number(value)
      continue
    }
    if (controlNeedsColumn(control.kind) && !control.column) continue
    out = applyOne(out, control, value, dateOrder)
  }

  if (topN !== null && topN > 0 && out.length > topN) out = out.slice(0, topN)
  return out
}

/**
 * The rows one of a widget's own controls should build its choices from.
 *
 * Every control on a widget was drawing its list from the SAME rows, so two
 * of them never narrowed each other: pick a category and the model list
 * still offered every model in the tab, most of which would come back
 * empty. The page's control bar has narrowed this way for a long time
 * (`optionRows` in lib/pageControls.js) -- this is the same rule, brought
 * to the controls that sit on a widget.
 *
 * Its OWN value is left out, and that is the whole subtlety: narrowing a
 * control by itself would leave it offering only what is already picked,
 * so nobody could ever change their mind.
 *
 * `independent` opts out. A control marked so keeps offering everything --
 * which is what you want for the one that is meant to be picked FIRST, and
 * for anything measuring the whole tab rather than the current view.
 */
export function widgetOptionRows(control, { rows, controls, values, dateOrder = 'DMY' } = {}) {
  if (!control || control.independent) return rows || []
  const others = (controls || []).filter((c) => c && c.id !== control.id)
  return applyWidgetControls(rows, others, values, dateOrder)
}

/**
 * The value a control starts at. Mostly `undefined` (meaning "not
 * narrowing"), but a control the admin marked as having a default opens with
 * it already applied.
 */
export function initialControlValues(controls) {
  const out = {}
  for (const control of controls || []) {
    if (isBlank(control.defaultValue)) continue
    if (control.kind === 'button') out[control.id] = control.defaultValue === true || control.defaultValue === 'true'
    else if (control.kind === 'multi') {
      out[control.id] = String(control.defaultValue)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    } else out[control.id] = control.defaultValue
  }
  return out
}

// ---------------------------------------------------------------------
// A widget that reads more than one tab
// ---------------------------------------------------------------------
// Every widget above reads ONE tab's rows, so its own controls narrow that
// one array and nothing else has to know controls exist. The Flow widget
// does not fit that shape -- a flow hops between tabs, and is handed the
// whole page's rows keyed by tab rather than a single array -- so its own
// controls never reached it at all: the bar drew and toggled, and nothing
// under it changed.
//
// This is the same narrowing, run once per tab instead of once:
//
//   A COLUMN CONTROL (dropdown, chips, a slider...) only ever means the
//   widget's OWN tab -- that is the tab its editor built the column picker
//   from -- so it narrows `primaryTab` alone, exactly as it always has.
//
//   A BUTTON'S conditions carry their own tab each, same as a page button's,
//   so they are asked of every tab they name. A NAMED FILTER among them
//   reaches further: it is asked of a row by column NAME, so it also
//   narrows any OTHER tab that has every column it reads -- the same reach
//   a page button gets, and for the same reason (see lib/namedFilters.js).
//   A plain condition does not spread this way; only a named filter's
//   columns are checked, because a column NAME matching on two different
//   tabs by coincidence is not something a control ever asked for.
//
// `headersByTab` is what makes the second part possible -- without it, a
// button's conditions narrow only the tabs they name outright.

/** One button's conditions as they apply to ONE tab. */
function conditionsForTab(conditions, tab, columns) {
  const out = []
  for (const c of conditions || []) {
    if (!c) continue
    if (!c.tab || c.tab === tab) {
      out.push(c)
      continue
    }
    if (filterFitsTab(c, columns)) out.push({ ...c, tab })
  }
  return out
}

/**
 * Runs a widget's own controls over a MAP of tabs, in place of the single
 * array `applyWidgetControls` takes.
 *
 *   rowsByTab      { [tab]: rows }, everything the widget can read
 *   headersByTab    { [tab]: columns }, for a named filter's reach
 *   primaryTab      the widget's own tab -- where a column control applies
 *
 * Returns a new map; tabs the controls say nothing about come back as the
 * exact array they were given, so a flow with no controls costs nothing
 * beyond the copy.
 */
export function applyWidgetControlsByTab(
  rowsByTab,
  controls,
  values,
  { dateOrder = 'DMY', primaryTab = '', headersByTab = {}, lookupTabs = [] } = {}
) {
  // Tabs only joined on for extra columns (a flow's blend targets -- see
  // flowLookupTabs in lib/flow.js). A button narrows one of these only with
  // a condition written ON it; never by a named condition that merely finds
  // the same column names there, nor by one that names no tab.
  const lookups = new Set(lookupTabs || [])
  const out = { ...(rowsByTab || {}) }
  const list = (controls || []).filter((c) => controlIsActive(c, values?.[c.id]))
  if (list.length === 0) return out

  const buttons = list.filter((c) => c.kind === 'button')
  const rest = list.filter((c) => c.kind !== 'button')

  if (rest.length && primaryTab && out[primaryTab]) {
    out[primaryTab] = applyWidgetControls(out[primaryTab], rest, values, dateOrder)
  }

  for (const control of buttons) {
    for (const tab of Object.keys(out)) {
      if (!out[tab]?.length) continue
      const conds = lookups.has(tab)
        ? (control.conditions || []).filter((c) => c && c.tab === tab)
        : conditionsForTab(control.conditions, tab, headersByTab?.[tab])
      // A button with nothing to say about this tab leaves it alone --
      // silence, not an empty table. The same rule a page button follows.
      if (conds.length === 0) continue
      out[tab] = out[tab].filter((row) => matchesConditions(row, conds, control.match || 'all', dateOrder))
    }
  }

  return out
}
