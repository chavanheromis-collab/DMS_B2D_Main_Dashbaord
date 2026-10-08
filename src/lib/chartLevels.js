// ---------------------------------------------------------------------
// A chart that drills into the next level
// ---------------------------------------------------------------------
// Model → Variant → Colour. Clicking "Splendor" used to filter the whole
// page, which is one question; the other is "and within Splendor?" -- the
// same chart, one level down, with a trail back up. A chart given
// `drillColumns` answers that one: each click goes a level deeper, the
// last level filters the page as before.
//
// The rows of a level are narrowed by the very selection the click made
// (the cross-filter it would have sent), run through the filter engine --
// so a bucketed group, a rule-based group and a plain value all narrow
// exactly to what was clicked, with no second notion of "the same value".
//
// Pure.

import { applyFilters } from './filterEngine.js'
import { normalizeCrossFilter } from './crossFilter.js'

/** The columns a chart steps through: its own, then each drill column, once. */
export function chartLevels(widget) {
  const out = []
  for (const c of [widget?.groupBy, ...(widget?.drillColumns || [])]) if (c && !out.includes(c)) out.push(c)
  return out
}

/** The chart as drawn at `depth`: grouped by that level's column, unbucketed below the first. */
export function levelWidget(widget, depth) {
  if (!depth) return widget
  const levels = chartLevels(widget)
  return { ...widget, groupBy: levels[Math.min(depth, levels.length - 1)], bucket: '', bucketSize: null, bucketBreaks: '' }
}

/** Rows narrowed down a drill path of `{ cf }` steps. */
export function rowsAlongPath(rows, path, tab) {
  let out = rows || []
  for (const step of path || []) out = applyFilters(out, { tab, crossFilters: [step.cf] })
  return out
}

/** What a click names, if it names one value -- a binned range does not. */
export function clickedName(cf) {
  const n = normalizeCrossFilter(cf)
  if (!n) return null
  if (n.value !== undefined && n.value !== null && n.value !== '') return String(n.value)
  const conds = n.conditions || []
  if (conds.length === 1 && conds[0].operator === 'equals') return String(conds[0].value)
  return null
}
