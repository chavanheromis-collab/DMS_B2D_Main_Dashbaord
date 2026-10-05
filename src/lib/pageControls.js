import { uid } from './config.js'
import { isDatePreset } from './datePresets.js'
import { holdsState, isActionButton, isFilterButton } from './buttonActions.js'
import { bucketedValues, groupKey, groupSortKey, shownValue } from './dataUtils.js'
import { applyFilters, filterIsActive } from './filterEngine.js'
import { DEFAULT_REDUCER, byKey, sortsByColumn } from './groupSort.js'
import { optionStats, sortByStat } from './optionStats.js'
import { isGroupToken } from './groupToken.js'

// ---------------------------------------------------------------------
// Page controls — one list, every kind
// ---------------------------------------------------------------------
// Filters and buttons used to be two separate admin sections and two
// separate arrays, which forced an artificial split: a "Status" dropdown and
// a "Pending invoices" button do the same job for the person using the
// dashboard -- narrow what I'm looking at -- and being unable to sit them
// next to each other, or order them together, was a limitation of the model
// rather than a real distinction.
//
// They are now ONE ordered list. The engine still receives them split apart
// (see `splitControls`) because a filter and a button genuinely evaluate
// differently, but nothing above that layer has to care.

export const CONTROL_GROUPS = [
  {
    label: 'Pick a value',
    kinds: [
      { value: 'select', label: 'Dropdown', icon: '▾', needsColumn: true },
      { value: 'multi', label: 'Dropdown (multi-choice)', icon: '☰', needsColumn: true },
      { value: 'chips', label: 'Chips', icon: '◍', needsColumn: true },
    ],
  },
  {
    label: 'Type or search',
    kinds: [{ value: 'text', label: 'Text search box', icon: '⌕', needsColumn: true }],
  },
  {
    label: 'Sliders',
    kinds: [
      { value: 'slider', label: 'Number range (two handles)', icon: '⇔', needsColumn: true },
      { value: 'threshold', label: 'Single threshold (≥ / ≤)', icon: '→', needsColumn: true },
      { value: 'stepper', label: 'Stepped bands', icon: '⋯', needsColumn: true },
      { value: 'dateslider', label: 'Last N days', icon: '↺', needsColumn: true },
    ],
  },
  {
    label: 'Dates & numbers',
    kinds: [
      { value: 'date', label: 'Date range', icon: '📅', needsColumn: true },
      { value: 'number', label: 'Number range (min / max boxes)', icon: '#', needsColumn: true },
    ],
  },
  {
    label: 'Actions',
    kinds: [{ value: 'button', label: 'Condition button', icon: '⏻' }],
  },
]

/** Flat list of every control kind, for pickers and lookups. */
export const ALL_CONTROL_KINDS = CONTROL_GROUPS.flatMap((g) =>
  g.kinds.map((k) => ({ ...k, group: g.label }))
)

export function kindMeta(kind) {
  return ALL_CONTROL_KINDS.find((k) => k.value === kind) || ALL_CONTROL_KINDS[0]
}

export function kindNeedsColumn(kind) {
  return kindMeta(kind).needsColumn === true
}

export const isButton = (control) => control?.kind === 'button'

/**
 * The values a control offers.
 *
 * Both the bar and the filter panel ask this, so a control bucketed by year
 * cannot list months in one place and days in the other -- and neither has
 * to know what bucketing is.
 */
/**
 * Every column a control reads. One, unless the admin joined several.
 *
 * `column` stays the first of them, so nothing that only knows about a
 * single-column control -- the reach rules, the coverage report, a saved
 * page written last year -- has to learn a second shape.
 */
export function controlColumns(control) {
  // Each column once. A list saved with the first column in it twice --
  // ["Variant", "Variant", "Color"] -- read every value as "Disc-Disc-Red".
  const many = [...new Set((control?.columns || []).filter(Boolean))]
  const single = control?.column ? [control.column] : []
  if (!many.length) return single

  // Joining is a decision somebody makes, not one inferred from the fact
  // that a list has two things in it. `concat` is that decision -- so an
  // admin can pick the columns, look at the result, and turn it off again
  // without losing what they picked.
  //
  // A page saved before the switch existed said "join" by having a list at
  // all, so an absent flag means exactly what it used to -- including the
  // odd shapes, like a one-entry list naming a different column from
  // `column`. Only an explicit `false` collapses back to the single one.
  const on = control?.concat === undefined ? many.length > 0 : control.concat === true
  return on ? many : single
}

export const DEFAULT_JOIN = ' · '

/**
 * Which of a column's values a control offers.
 *
 * Every one of them is the right answer for a status with five, and the
 * wrong one for a column with ninety -- where what an admin wants on the
 * page is the four that matter and not a scrolling wall. `maxChips` caps
 * the count but cannot say WHICH four: it takes the first N of whatever
 * order the list happens to be in.
 */
export const VALUE_SOURCES = [
  {
    value: 'all',
    label: 'Every value in the column',
    hint: 'Whatever the sheet has, as it changes. New values appear on their own.',
  },
  {
    value: 'picked',
    label: 'Only the ones I pick',
    hint: 'A fixed list. A value added to the sheet later will not appear until you add it here.',
  },
]

/**
 * Which of the two this control is on.
 *
 * `all` unless somebody said otherwise, so every control that already
 * exists behaves exactly as it did -- and so does a control whose picked
 * list has been emptied, rather than quietly offering nothing.
 */
export function valueSourceOf(control) {
  return control?.valueSource === 'picked' ? 'picked' : 'all'
}

/** The values an admin has picked, as a list. */
export function pickedValues(control) {
  return (control?.pickedValues || [])
    // Dropped BEFORE stringifying: `String(null)` is the four letters
    // "null", which would then be offered as a value the column does not
    // have and quietly filter the page to nothing.
    .filter((v) => v !== null && v !== undefined && String(v) !== '')
    .map((v) => String(v))
}

/** That list with one value added or taken away. */
export function togglePicked(control, value) {
  const wanted = String(value ?? '').trim()
  if (!wanted) return pickedValues(control)
  const list = pickedValues(control)
  return list.includes(wanted) ? list.filter((v) => v !== wanted) : [...list, wanted]
}

/**
 * The options, narrowed to what the admin picked.
 *
 * Two rules, and both are about not surprising anybody:
 *
 *   A PICKED VALUE THE DATA NO LONGER HAS is dropped, exactly as any other
 *   absent value already is. A chip that filters the page to nothing is
 *   worse than a chip that is not there.
 *
 *   THE ORDER IS THE ADMIN'S, where they have not asked for a sort. Picking
 *   four values out of ninety is an arrangement, and it is the arrangement
 *   they will expect to see. An explicit sort still wins, because that is
 *   the more deliberate of the two statements.
 */
export function limitToPicked(options, control) {
  if (valueSourceOf(control) !== 'picked') return options
  const wanted = pickedValues(control)
  if (wanted.length === 0) return options
  const have = new Set(options)
  const kept = wanted.filter((v) => have.has(v))
  if (control?.optionSort) return options.filter((v) => kept.includes(v))
  return kept
}

export function controlOptions(control, rows, dateOrder = 'DMY', selected) {
  const columns = controlColumns(control)

  // A joined control lists the combinations that EXIST, not the product of
  // every value of every column -- three regions and forty names would
  // otherwise offer a hundred and twenty options, most of them empty.
  const options =
    columns.length > 1
      ? Array.from(new Set((rows || []).map((row) => shownValue(row, control, dateOrder))))
          .filter(Boolean)
          .sort(new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare)
      : bucketedValues(rows, columns[0], control, dateOrder)

  // Ordered, then narrowed to what the admin picked.
  //
  // The two are interchangeable as far as the ANSWER goes -- filtering a
  // sorted list and sorting a filtered one give the same list in the same
  // order, for every sort here. This way round because the sort may have to
  // read the rows behind each value, and the narrowing is a set lookup.
  // ...and then, when the admin asked, by the number shown beside each value
  // -- biggest branch first. See lib/optionStats.js.
  const ordered = sortByStat(limitToPicked(orderOptions(options, control, rows, dateOrder), control), optionStats(control, rows, dateOrder))

  // A value that is CURRENTLY SELECTED always stays on the list, even after
  // the other filters have narrowed it out of existence. Without this rule,
  // picking two things that do not overlap makes one of them vanish while it
  // is still filtering the page -- the reader can see an empty dashboard and
  // no way to undo what emptied it.
  const kept = (Array.isArray(selected) ? selected : selected ? [selected] : [])
    .map((v) => String(v).trim())
    // A picked HEADING is drawn as its heading's "All …" entry, not as a
    // stray value at the bottom. See lib/groupToken.js.
    .filter((v) => v && !ordered.includes(v) && !isGroupToken(v))

  return kept.length ? [...ordered, ...kept] : ordered
}

/**
 * The order a control's values are offered in.
 *
 * Nothing chosen means nothing changes -- the list keeps the order it was
 * built in, which for a bucketed control is chronological and for every
 * other one is A to Z. That default is deliberate: it is the order this has
 * always used, and re-sorting it here would put Jan 2026 before Mar 2025.
 *
 * `sheet` is the order the rows are in, which is the only order that exists
 * for a column somebody has arranged by hand -- stages in process order,
 * branches in head-office order -- and cannot be reconstructed from the
 * values themselves.
 */
export function orderOptions(options, control, rows, dateOrder = 'DMY') {
  const sort = control?.optionSort
  if (!sort || !options.length) return options

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  if (sort === 'name_asc') return [...options].sort((a, b) => collator.compare(a, b))
  if (sort === 'name_desc') return [...options].sort((a, b) => collator.compare(b, a))

  // Both remaining orders are read off the rows, so both need to know which
  // rows produced which option.
  const groups = optionGroups(options, control, rows, dateOrder)

  if (sort === 'sheet') {
    const seen = new Map()
    options.forEach((value) => seen.set(value, Number.MAX_SAFE_INTEGER))
    ;(rows || []).forEach((row, i) => {
      const label = optionLabel(row, control, dateOrder)
      if (label !== null && seen.has(label) && seen.get(label) === Number.MAX_SAFE_INTEGER) seen.set(label, i)
    })
    return [...options].sort((a, b) => seen.get(a) - seen.get(b))
  }

  if (sortsByColumn(sort) && control?.sortColumn) {
    const keys = new Map(
      options.map((value) => [
        value,
        groupSortKey(groups.get(value), control.sortColumn, control.sortReducer || DEFAULT_REDUCER, dateOrder),
      ])
    )
    return [...options].sort(byKey((value) => keys.get(value), sort))
  }

  return options
}

/** The label one row contributes, matching how the list was built. */
function optionLabel(row, control, dateOrder) {
  const columns = controlColumns(control)
  if (columns.length > 1) return shownValue(row, control, dateOrder) || null
  return groupKey(row, columns[0], control, dateOrder)
}

/** Which rows are behind each offered value. */
function optionGroups(options, control, rows, dateOrder) {
  const wanted = new Set(options)
  const out = new Map()
  for (const row of rows || []) {
    const label = optionLabel(row, control, dateOrder)
    if (label === null || !wanted.has(label)) continue
    if (!out.has(label)) out.set(label, [])
    out.get(label).push(row)
  }
  return out
}

// ---------------------------------------------------------------------
// Which controls can be narrowed to what the page shows
// ---------------------------------------------------------------------
// Two shapes, one switch. A LISTING control reads a set of values off the
// rows and offers them; a RANGE control reads two numbers off the rows and
// puts them at the ends of a track. Narrowing looks different in each --
// values drop off a list, ends move on a slider -- but to the admin setting
// it they are the same sentence: offer me what is actually there.
//
// Everything absent from these two lists reads nothing from the rows at
// all, and so has nothing to narrow: a text box, a condition button, and
// the two sliders whose stops the admin types out themselves (`stepper`,
// `dateslider`). Offering the switch on those would be offering a switch
// that does nothing, which is worse than not offering it.

/** Kinds that offer a list of values read from the rows. */
export const LISTING_KINDS = ['select', 'multi', 'chips']

/** Kinds whose ends -- the track, or the pair of boxes -- come from the rows. */
export const RANGE_KINDS = ['slider', 'threshold', 'number', 'date']

export const NARROWABLE_KINDS = [...LISTING_KINDS, ...RANGE_KINDS]

/** Does this kind offer a list of values, rather than a span? */
export const kindLists = (kind) => LISTING_KINDS.includes(kind)

/** Is "narrow to what the page shows" a real setting on this kind? */
export const kindNarrows = (kind) => NARROWABLE_KINDS.includes(kind)

// ---------------------------------------------------------------------
// ...and narrowed by HOW MUCH of the page
// ---------------------------------------------------------------------
// On or off turned out to be two answers to a question with three, and the
// missing one is the one a report actually wants.
//
// Everything that narrows a page is not the same KIND of thing. The other
// controls and the condition buttons are what somebody deliberately SET:
// they stay put, they are visible, and a list that follows them is a list
// that follows the reader's own decisions. A clicked chart segment and a
// word in the search box are something else -- a glance, taken back a
// second later. When those narrow the dropdowns too, the lists move while
// you are exploring: click a bar to see what is in it and the Salesman
// dropdown quietly loses forty names, so the next thing you want to pick is
// not there and nothing says why.
//
// So the middle setting: follow the deliberate filters, ignore the glances.

export const NARROW_SOURCES = [
  {
    value: 'page',
    label: 'Narrow its values to what the page shows',
    hint: 'Everything counts — the other controls, the buttons, a clicked chart segment and the search box.',
    rangeHint: 'The ends follow everything — the other controls, the buttons, a clicked chart segment and the search box.',
  },
  {
    value: 'controls',
    label: 'Narrow by the other controls and buttons only',
    hint: 'Follows what somebody actually set. A clicked chart segment or a word in the search box leaves this list alone.',
    rangeHint: 'Follows what somebody actually set. A clicked chart segment or a word in the search box leaves these ends alone.',
  },
  {
    value: 'none',
    label: 'Not narrowed — the whole tab',
    hint: 'Keeps offering every value in the column. Right for the one meant to be picked FIRST, and for a reference list where the empty entries are the point.',
    rangeHint: 'Keeps the range of the whole tab. Right for a control measuring against the full sheet rather than the current view.',
  },
]

/**
 * Which of the three this control is on.
 *
 * `independent` is the old spelling and still readable, so every page saved
 * before there was a middle setting keeps behaving exactly as it did: the
 * flag set meant "never narrow" and still does, and its absence meant "narrow
 * to the page" and still does. Nothing is rewritten until an admin saves the
 * Controls panel.
 */
export function narrowSourceOf(control) {
  const asked = control?.narrowBy
  if (asked === 'page' || asked === 'controls' || asked === 'none') return asked
  return control?.independent ? 'none' : 'page'
}

/**
 * The patch that puts a control on one of them.
 *
 * `independent` is written alongside, in sync, on purpose. It is what every
 * older reader of this document looks at -- and what this code itself falls
 * back to -- so leaving it stale would mean a rollback, or anything not yet
 * taught the new field, silently disagreeing about a control the admin has
 * just set. "Only other controls" reads as narrowed to those, which is the
 * closer of the two old answers.
 */
export function narrowPatch(value) {
  const narrowBy = NARROW_SOURCES.some((s) => s.value === value) ? value : 'page'
  return { narrowBy, independent: narrowBy === 'none' }
}

/**
 * What is actually narrowing this control, kind included.
 *
 * Both halves of the question, so nothing has to remember that the stored
 * flag is the negative one: a kind with nothing to narrow is never narrowed
 * however the setting reads.
 */
export function narrowingOf(control) {
  return kindNarrows(control?.kind) ? narrowSourceOf(control) : 'none'
}

/** The wording for the setting a control is on, in the shape that kind takes. */
export function narrowHint(control) {
  const source = NARROW_SOURCES.find((s) => s.value === narrowSourceOf(control))
  if (!source) return ''
  return kindLists(control?.kind) ? source.hint : source.rangeHint
}

/**
 * The rows a control should read its OPTIONS -- or its range -- from.
 *
 * Everything the page is filtered by, except this control itself. A Region
 * of "West" should leave the DSE list showing only DSEs who sell in the
 * west -- otherwise every other name on that list is a trap that empties
 * the dashboard. But it must not narrow ITS OWN list, or picking West would
 * leave "West" as the only region on offer and no way back.
 *
 * How much of the page counts is the admin's to say -- see NARROW_SOURCES.
 * On `page` it is meant literally: the other dropdowns, the condition
 * BUTTONS, a cross-filter from a clicked chart segment and the search box
 * all count, so a button reading "Pending only" narrows the DSE list to the
 * DSEs who have something pending exactly as a dropdown would. On
 * `controls` the last two are dropped and only what somebody deliberately
 * set is left. On `none` nothing narrows it at all: some lists are a
 * reference (every branch we have, whether or not it sold anything this
 * month) and shrinking them hides the zeroes that matter.
 */
export function optionRows(control, { rows, filters, crossFilters, search, ...rest }) {
  const source = control ? narrowSourceOf(control) : 'none'
  if (source === 'none') return rows

  // Its own filter is always left out, whichever setting it is on: narrowing
  // a control by itself leaves it offering only what is already picked, and
  // no way to change your mind.
  const others = (filters || []).filter((f) => f.id !== control.id)
  const glances = source === 'page' ? { crossFilters, search } : { crossFilters: [], search: '' }

  return applyFilters(rows, { ...rest, ...glances, filters: others })
}

/**
 * Which chips to draw, and how many are being held back.
 *
 * Every value, unless the admin capped it. A cap used to be the default and
 * the invisible kind -- twelve chips drawn out of ninety, with nothing on
 * screen saying so, which is the failure mode this codebase keeps finding
 * and removing. A capped list now says what it is holding back; an uncapped
 * one scrolls.
 */
export function visibleChips(options, maxChips) {
  const all = options || []
  const cap = Number(maxChips) > 0 ? Number(maxChips) : 0
  if (!cap || all.length <= cap) return { shown: all, hidden: 0 }
  return { shown: all.slice(0, cap), hidden: all.length - cap }
}

// ---------------------------------------------------------------------
// What a control IS to the person looking at the page
// ---------------------------------------------------------------------
// Three states, not two. "Hidden" used to mean parked -- switched off
// without being deleted -- which left no way to express the other thing an
// admin frequently wants: a filter that is always on, applies to the whole
// page, and that nobody can see or undo. "This page is the Pune branch."
// "This page never shows cancelled orders."
//
// That is not a default value on a visible control: a default can be changed
// and a Reset would put it back to something the admin never intended to
// offer. It is a property of the PAGE that happens to be expressed as a
// filter -- so it is applied like one, and shown like nothing.

export const CONTROL_MODES = [
  { value: 'live', label: 'On the page — anyone can change it' },
  { value: 'fixed', label: 'Fixed — always applied, never shown' },
  { value: 'off', label: 'Parked — not shown, not applied' },
]

/** `hidden` is the old spelling of "parked", and still readable. */
export function controlMode(control) {
  if (control?.mode === 'fixed' || control?.mode === 'off' || control?.mode === 'live') return control.mode
  return control?.hidden ? 'off' : 'live'
}

export const isFixed = (control) => controlMode(control) === 'fixed'

/**
 * The values a fixed control forces, whatever else is in play.
 *
 * Applied over the user's state at filter time rather than merged into it
 * once, so nothing downstream -- a saved view, a stale value from before the
 * admin fixed it, a future feature nobody has written yet -- can quietly
 * override a page's own rules.
 */
export function fixedValues(controls) {
  return initialValues((controls || []).filter(isFixed), { includeFixed: true })
}

// ---------------------------------------------------------------------
// Width
// ---------------------------------------------------------------------
// Controls are sized in exact pixels, set per control by the admin. A
// dashboard's control bar is a layout the admin is composing, and "medium"
// is not an answer to "will these four controls fit on one row above the
// chart" -- a number is.

/** What the old named sizes were, in px, so existing pages don't resize. */
const PRESET_WIDTHS = { sm: 144, md: 208, lg: 288 }

export const WIDTH_PRESETS = [
  { label: 'Fit', px: null },
  { label: '120', px: 120 },
  { label: '160', px: 160 },
  { label: '200', px: 200 },
  { label: '260', px: 260 },
  { label: '320', px: 320 },
  { label: '420', px: 420 },
]

/**
 * A control's width in pixels, or `null` to fit its contents.
 *
 * Reads `widthPx` first and falls back to the named size a page may have
 * been saved with, so upgrading changes nothing on screen until an admin
 * actually types a number.
 */
export function controlWidth(control) {
  const px = Number(control?.widthPx)
  if (Number.isFinite(px) && px > 0) return Math.min(1200, Math.max(60, px))
  return PRESET_WIDTHS[control?.width] ?? null
}

/**
 * How wide the LIST is when a multi-choice control opens.
 *
 * A different measurement from the control's own width, and deliberately
 * so: the button says "Model: 3 selected" and fits in a bar, while the list
 * behind it holds "SPLENDOR PLUS DRUM BRAKE ALLOY WHEEL" and does not. They
 * were one hard-coded 256px, which meant every value long enough to matter
 * arrived with its end cut off -- and a truncated option is one a reader
 * cannot choose between and one that is not there.
 *
 * Unset is that same 256, so nothing already on a page moves.
 */
export const DEFAULT_MENU_WIDTH = 256
export const MIN_MENU_WIDTH = 160
export const MAX_MENU_WIDTH = 720

export function menuWidth(control) {
  const px = Number(control?.menuWidth)
  if (!Number.isFinite(px) || px <= 0) return DEFAULT_MENU_WIDTH
  return Math.min(MAX_MENU_WIDTH, Math.max(MIN_MENU_WIDTH, Math.round(px)))
}

/**
 * ...and never narrower than the control it drops from.
 *
 * A 320px button with a 160px list under it reads as a rendering fault
 * rather than as a choice, so the button's own width is the floor. The cap
 * still wins over both: a menu wider than most windows is not a menu.
 */
export function menuWidthFor(control) {
  const own = controlWidth(control)
  const asked = menuWidth(control)
  return Number.isFinite(own) && own > asked ? Math.min(MAX_MENU_WIDTH, own) : asked
}

// ---------------------------------------------------------------------
// Reading a page
// ---------------------------------------------------------------------
/**
 * The page's controls as one ordered list.
 *
 * A page saved before the merge has `filters[]` and `buttons[]` instead, so
 * those are stitched together on read. Nothing rewrites the stored document
 * until an admin saves the Controls panel -- an upgrade must never silently
 * modify data just because someone opened a page.
 */
export function normalizeControls(page) {
  if (Array.isArray(page?.controls)) return page.controls

  return [
    ...(page?.filters || []).map((f) => ({ ...f, kind: f.kind || 'select' })),
    ...(page?.buttons || []).map((b) => ({ ...b, kind: 'button' })),
  ]
}

/**
 * Splits the unified list back into what the filter engine expects.
 *
 * The engine keeps its two-argument shape deliberately: a filter tests one
 * column against a value, a button tests a whole condition set, and merging
 * those evaluations would make both harder to follow for no gain. The
 * unification is a modelling and UI decision, not an evaluation one.
 */
export function splitControls(controls) {
  const list = controls || []
  return {
    filters: list.filter((c) => c.kind && c.kind !== 'button'),
    // FILTER buttons only. A button that opens a link or jumps to a page
    // is a one-shot with no conditions on it, and handing it to the engine
    // would be asking it to evaluate a rule that does not exist -- which
    // it survives, by returning every row, while quietly counting a
    // control that is not narrowing anything. See lib/buttonActions.js.
    buttons: list.filter(isFilterButton),
  }
}

/** Controls shown up front, vs. those behind "More filters". */
export function partitionByProminence(controls) {
  const visible = []
  const advanced = []
  for (const control of controls || []) {
    // A fixed control is not "behind More" -- it is not on the page at all.
    if (controlMode(control) !== 'live') continue
    ;(control.advanced ? advanced : visible).push(control)
  }
  return { visible, advanced }
}

/**
 * Is this control currently narrowing anything?
 *
 * A one-shot button never is. It fires and leaves nothing behind, so
 * counting it would put a "3 filters on" badge above a page with two --
 * and send somebody hunting for a filter that does not exist.
 */
export function controlActive(control, values, activeButtonIds) {
  // A one-shot never is: it fires and leaves nothing behind, so counting
  // it would put a "3 filters on" badge above a page with two. A plain
  // SWITCH does count, because it holds a state the reader set and can
  // change what is on the page -- a widget's visibility may turn on it.
  if (isButton(control)) {
    return holdsState(control) && (activeButtonIds || []).includes(control.id)
  }
  return filterIsActive(control, values?.[control.id])
}

/**
 * How many controls are doing something right now.
 *
 * Fixed ones are excluded deliberately: the count exists so a reader knows
 * how much of what they see is their own doing and can undo it. Counting a
 * rule they cannot see, cannot reach and cannot clear would send them
 * hunting for a control that does not exist.
 */
export function activeCount(controls, values, activeButtonIds) {
  return (controls || [])
    .filter((c) => controlMode(c) === 'live')
    .filter((c) => controlActive(c, values, activeButtonIds)).length
}

// ---------------------------------------------------------------------
// Saved views
// ---------------------------------------------------------------------
// A view is a named snapshot of every control's value -- "This month's
// pending invoices" as one click rather than six. Admins define them; users
// apply them.
//
// Stored as { values, buttons } rather than as a list of conditions, so a
// view keeps working when an admin later re-tunes what a control does.

export function emptyView(label = 'New view') {
  return { id: uid('v'), label, icon: '', color: '#4F46E5', values: {}, buttons: [] }
}

/** Snapshots the current control state into a view definition. */
export function captureView(values, activeButtonIds, controls) {
  // Fixed controls are the page's own rules, not part of any view: a view
  // that carried them could be used to turn one off by saving it while it
  // was momentarily absent. A one-shot is not part of one either -- there
  // is no state of it to remember. A plain switch IS, because there is.
  const ids = new Set(
    (controls || [])
      .filter((c) => !isFixed(c) && (!isActionButton(c) || holdsState(c)))
      .map((c) => c.id)
  )
  const kept = {}
  for (const [id, value] of Object.entries(values || {})) {
    // Only keep values belonging to controls that still exist, or a view
    // would quietly accumulate settings for controls long since deleted.
    if (ids.has(id)) kept[id] = value
  }
  return { values: kept, buttons: (activeButtonIds || []).filter((id) => ids.has(id)) }
}

/**
 * Is this view the state the dashboard is currently in? Used to light up the
 * button so a user can see which view they're looking at.
 */
export function viewIsActive(view, values, activeButtonIds, controls) {
  // A fixed control is always on, so it is in neither answer -- comparing it
  // would make every view look inactive forever.
  const fixed = new Set((controls || []).filter(isFixed).map((c) => c.id))

  const wantButtons = [...(view.buttons || [])].filter((id) => !fixed.has(id)).sort().join(',')
  const haveButtons = [...(activeButtonIds || [])].filter((id) => !fixed.has(id)).sort().join(',')
  if (wantButtons !== haveButtons) return false

  const wanted = view.values || {}
  const keys = new Set([...Object.keys(wanted), ...Object.keys(values || {})])
  for (const key of keys) {
    if (fixed.has(key)) continue
    // An absent value and an explicitly empty one mean the same thing to the
    // engine, so they have to compare equal here too.
    const a = JSON.stringify(wanted[key] ?? null)
    const b = JSON.stringify(values?.[key] ?? null)
    if (a !== b) return false
  }
  return true
}

/**
 * The values a page opens with: every control's admin-set default, plus
 * whatever the page fixes outright.
 *
 * This is also what Reset returns to, which is why a fixed control has to be
 * in it: "reset" means back to the page as the admin designed it, and the
 * page as designed includes its rules.
 */
/**
 * Which kinds hold SEVERAL values rather than one.
 *
 * Stored as one comma-separated string, which is how they have always been
 * stored and what `startingValues` below splits. See `canBeDefault` for the
 * one value that shape cannot carry.
 */
export function takesManyValues(control) {
  return control?.kind === 'multi' || control?.kind === 'chips'
}

/**
 * A value a comma-separated default cannot carry: one with a comma in it.
 *
 * "SPLENDOR PLUS, BLACK" is a real cell in a real sheet, and picking it
 * would be saved as two values that match nothing. The picker says so and
 * refuses rather than saving something that quietly filters to nothing --
 * which is the worst failure a default can have, because the page opens
 * empty and nothing on it explains why.
 */
export function canBeDefault(value) {
  return !String(value ?? '').includes(',')
}

/** The default of a many-valued control, as the list it will become. */
export function defaultList(control) {
  return String(control?.defaultValue ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * That list with one value added or taken away, back in the stored shape.
 *
 * Order is the order they were picked, not the order of the column: a
 * default is a small hand-made set and the admin's own order is the one
 * they will recognise when they come back to it.
 */
export function toggleDefault(control, value) {
  const wanted = String(value ?? '').trim()
  if (!wanted || !canBeDefault(wanted)) return control?.defaultValue ?? ''
  const list = defaultList(control)
  const next = list.includes(wanted) ? list.filter((v) => v !== wanted) : [...list, wanted]
  return next.join(', ')
}

export function initialValues(controls, { includeFixed = true } = {}) {
  const values = {}
  const buttons = []
  for (const control of controls || []) {
    const mode = controlMode(control)
    if (mode === 'off') continue
    if (mode === 'fixed' && !includeFixed) continue
    if (isButton(control)) {
      // Only a button that HOLDS a state can start on: "on by default"
      // means nothing to a button that opens a link, and a page that
      // fired one on load would navigate away from itself.
      if (control.defaultOn && holdsState(control)) buttons.push(control.id)
      continue
    }
    if (control.defaultValue === undefined || control.defaultValue === null || control.defaultValue === '') continue

    // A date control's default is a named PERIOD, and it is stored in the
    // shape the control actually carries rather than as a bare string. That
    // is what lets a page OPEN on "this month to date" -- and, as a fixed
    // control, stay on it -- with the month working itself out each time
    // rather than being the month somebody set it in.
    //
    // Anything else is skipped rather than passed through. A typed date
    // could never have worked here (the engine reads `from`/`to` off an
    // object, and a string has neither), so this refuses exactly what was
    // already a no-op.
    if (control.kind === 'date') {
      if (isDatePreset(control.defaultValue)) values[control.id] = { preset: control.defaultValue }
      continue
    }

    if (control.kind === 'multi' || control.kind === 'chips') {
      values[control.id] = String(control.defaultValue)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    } else {
      values[control.id] = control.defaultValue
    }
  }
  return { values, buttons }
}
