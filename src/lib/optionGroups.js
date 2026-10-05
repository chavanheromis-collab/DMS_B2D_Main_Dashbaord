// ---------------------------------------------------------------------
// Grouping a dropdown's values by one of its columns
// ---------------------------------------------------------------------
// A control that joins Variant and Color lists every combination that
// exists -- "Disc-Red", "Drum-Red", "Disc-Blue" -- which is right when the
// question is "this exact SKU", and wrong when it is "everything in red".
// So a joined control can be grouped by one of its columns
// (`control.groupBy = { column, mode }`):
//
//   MERGE     one value per colour, whatever the variant -- "Red" stands
//             for every red row, and its count is the whole count. The
//             control simply BECOMES a control on that one column, before
//             anything reads it: the list, the counts, the filter, the
//             reach to other tabs all agree because there is only one
//             control, not a display trick laid over another.
//
//   HEADINGS  every combination stays a value of its own, listed under its
//             group -- the variants as headings, the colours under each --
//             with each heading's total beside it.
//
// Pure.

import { DEFAULT_JOIN, controlColumns } from './pageControls.js'
import { shownValue } from './dataUtils.js'
import { formatStat, optionLabeller, optionStats } from './optionStats.js'
import { groupToken, isGroupToken, rowGroup } from './groupToken.js'

export const GROUP_MODES = [
  { value: '', label: 'No grouping — every combination' },
  { value: 'merge', label: 'One value per …, counted across the rest' },
  { value: 'heading', label: 'Under headings by …' },
]

/** The grouping a control asks for, when it can have one. */
export function groupingOf(control) {
  const g = control?.groupBy
  if (!g?.column || !['merge', 'heading'].includes(g.mode)) return null
  // Only a control that joins columns has anything to group, and only by
  // one of the columns it joins.
  const cols = controlColumns(control)
  if (cols.length < 2 || !cols.includes(g.column)) return null
  return { column: g.column, mode: g.mode }
}

/**
 * The control as the page should USE it. A merged one is a plain control on
 * its grouping column -- one place, so nothing downstream needs to know.
 * The same object back otherwise.
 */
export function effectiveControl(control) {
  const g = groupingOf(control)
  if (!g || g.mode !== 'merge') return control
  return { ...control, column: g.column, columns: [], concat: false, mergedFrom: controlColumns(control) }
}

/** Every control on a list, made effective -- the same list when none change. */
export function effectiveControls(controls) {
  const list = controls || []
  let changed = false
  const out = list.map((c) => {
    const e = effectiveControl(c)
    if (e !== c) changed = true
    return e
  })
  return changed ? out : controls
}

/** A widget with its own controls made effective; the same widget when none change. */
export function withEffectiveControls(widget) {
  const controls = widget?.controls
  if (!Array.isArray(controls) || controls.length === 0) return widget
  const next = effectiveControls(controls)
  return next === controls ? widget : { ...widget, controls: next }
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * The values under their headings, for a HEADINGS control: `[{ group,
 * options }]`, groups A → Z, each group's values in the list's own order.
 * Null for any other control -- the caller draws its flat list.
 */
export function optionGroups(control, options, rows, dateOrder = 'DMY') {
  const g = groupingOf(control)
  if (!g || g.mode !== 'heading') return null
  // Which group each value belongs to: the group column of the first row
  // that shows it. A combination is one group's by construction.
  const groupOf = new Map()
  for (const row of rows || []) {
    const value = shownValue(row, control, dateOrder)
    if (!value || groupOf.has(value)) continue
    groupOf.set(value, rowGroup(row, g.column))
  }
  const groups = new Map()
  for (const option of options || []) {
    const group = groupOf.get(option) ?? 'Other'
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(option)
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] === 'Other') - (b[0] === 'Other') || collator.compare(a[0], b[0]))
    .map(([group, list]) => ({ group, options: list }))
}

/**
 * A value as shown under its heading: the heading's own part taken out, so
 * "Disc-Red" under "Disc" reads "Red". The value itself never changes.
 */
export function shortOption(option, group, control) {
  const join = control?.join ?? DEFAULT_JOIN
  if (!join) return option
  const parts = String(option).split(join)
  const at = parts.indexOf(group)
  if (at === -1 || parts.length < 2) return option
  const rest = parts.filter((_, i) => i !== at)
  return rest.join(join) || option
}

/**
 * A heading's total, from the numbers beside its values -- only where
 * adding them up means something (rows, shares, totals). Null otherwise.
 */
export function groupTotal(options, stats) {
  const kind = stats?.stat?.kind
  if (!['count', 'percent', 'sum'].includes(kind)) return null
  let total = 0
  for (const o of options) total += Number(stats.values.get(String(o).trim())) || 0
  return total
}

/** "Disc (120)" -- a heading, with its total where one adds up. */
export function headingText(group, options, stats) {
  const total = groupTotal(options, stats)
  return total === null ? group : `${group} (${formatStat(total, stats.stat)})`
}

/**
 * A value's label under its heading: whatever the control's own label says
 * ("Disc-Red (12)"), with the heading's part taken out ("Red (12)").
 */
export function labelUnder(labelOf, option, group, control) {
  const full = String(labelOf(option))
  const short = shortOption(option, group, control)
  return short === option ? full : full.replace(String(option), short)
}

/**
 * Everything a draw site needs for a HEADINGS control, in one call:
 * `[{ group, heading, options, labelOf }]`, or null to draw a flat list.
 * `heading` carries the group's total; `labelOf` the short label under it.
 */
export function headedGroups(control, options, rows, dateOrder = 'DMY') {
  const groups = optionGroups(control, options, rows, dateOrder)
  if (!groups) return null
  const labelOf = optionLabeller(control, rows, dateOrder)
  const stats = optionStats(control, rows, dateOrder)
  return groups.map((g) => ({
    ...g,
    heading: headingText(g.group, g.options, stats),
    labelOf: (option) => labelUnder(labelOf, option, g.group, control),
    // Picking the heading itself: the token a single-choice control holds
    // for "everything under it". See lib/groupToken.js.
    token: groupToken(g.group),
  }))
}

/**
 * What clicking a heading does to a control's value.
 *
 * Several values allowed: tick every value under it -- or, when all of
 * them already are, untick them. One value: the heading's own token, and
 * clicking it again clears it.
 */
export function toggleHeading(control, value, group) {
  const multi = control?.kind === 'multi' || control?.kind === 'chips'
  if (!multi) return value === group.token ? '' : group.token
  const selected = Array.isArray(value) ? value.filter((v) => !isGroupToken(v)) : []
  const all = group.options.every((o) => selected.includes(o))
  return all ? selected.filter((v) => !group.options.includes(v)) : [...selected, ...group.options.filter((o) => !selected.includes(o))]
}

/** Is this heading the one picked? */
export function headingOn(value, group) {
  if (Array.isArray(value)) return group.options.length > 0 && group.options.every((o) => value.includes(o))
  return value === group.token
}
