// ---------------------------------------------------------------------
// A click on a widget, made into a filter the whole page understands
// ---------------------------------------------------------------------
// Every widget that can be clicked builds its own cross-filter, and ten of
// them built it one field short: a list of conditions with no `kind`. The
// engine reads a filter without a kind as the single-value shape (a tab, a
// column, a value), found no column on it, and left every widget alone --
// so clicking a pyramid layer, a ring, a process step, a box, a Sankey
// node, a word, a mover, a waffle square, a calendar day or a cohort cell
// did nothing at all to the rest of the page.
//
// Fixing ten call sites would leave the eleventh widget to get it wrong
// again. So every click passes through `normalizeCrossFilter` on its way
// in, which says what the filter IS from what it carries, and the engine
// reads it the same way as a last line of defence.
//
// Pure.

import { isFormulaCondition } from './conditionFormula.js'
import { isFilterCondition } from './namedFilters.js'

/** What kind of filter this is, from what it carries when it does not say. */
export function crossFilterKind(cf) {
  if (!cf) return null
  if (cf.kind) return cf.kind
  if (Array.isArray(cf.keys)) return 'keys'
  if (Array.isArray(cf.conditions)) return 'conditions'
  return 'value'
}

/**
 * The filter, complete: its kind stated, and every condition naming a tab.
 * A condition with no tab would match no tab at all -- conditions are
 * applied only to the tab they name -- so it takes the filter's own.
 */
export function normalizeCrossFilter(cf) {
  if (!cf || typeof cf !== 'object') return cf
  const kind = crossFilterKind(cf)
  const conditions = Array.isArray(cf.conditions) ? cf.conditions.filter(Boolean) : null
  const tab = cf.tab || conditions?.find((c) => c.tab)?.tab || ''
  const out = { ...cf, kind }
  if (tab) out.tab = tab
  if (conditions) out.conditions = conditions.map((c) => (c.tab || !tab ? c : { ...c, tab }))
  return out
}

/**
 * WHICH selection this is, as one comparable string.
 *
 * Clicking the cell that is already on turns it off; clicking a different
 * one under the same widget moves the filter there. Several widgets put no
 * `value` on their filter -- a pivot cell, a heat-map square, a gauge -- so
 * comparing values alone read every cell of a pivot as "the same one", and
 * clicking a second cell switched the filter OFF instead of moving it.
 */
export function selectionKey(cf) {
  if (!cf) return ''
  const conds = (cf.conditions || []).map((c) => [c.tab, c.column, c.operator, c.value, c.value2])
  const keys = Array.isArray(cf.keys) ? [...cf.keys].map(String).sort().join('\u0001') : ''
  return JSON.stringify([cf.kind || '', cf.tab || '', cf.column || '', cf.value ?? null, conds, keys])
}

/** Does this click undo the filter already on the page under its id? */
export function isSameSelection(existing, cf) {
  if (!existing || !cf) return false
  return selectionKey(normalizeCrossFilter(existing)) === selectionKey(normalizeCrossFilter(cf))
}

/** A condition that can actually be tested -- the same rule `matchesConditions` uses. */
const testable = (c) => c && !c.disabled && (c.column || isFormulaCondition(c) || isFilterCondition(c))

/**
 * The rows a KPI or gauge stands for, as conditions -- what clicking it
 * should narrow the page to.
 *
 * A card can say "only these rows" in three places: its own conditions
 * (and a conversion's second set), and the Conditions tab every widget has
 * (`rowConditions`). Only the first two were read, so a card counting
 * "Fuel needed where type is PETROL and status Approved" through the
 * Conditions tab -- a sum with nothing else to go on -- was not clickable
 * at all.
 *
 * One set keeps its own any/all. Several travel as GROUPS, each with its
 * own any/all, all of which a row must pass -- exactly the rows the card
 * counts, which a single flat list could not say once one of the sets is
 * "any of".
 */
export function widgetSubset(widget) {
  if (!widget) return null
  const sets = [
    { conds: widget.conditions, match: widget.conditionsMatch },
    { conds: widget.secondaryConditions, match: widget.secondaryConditionsMatch },
    { conds: widget.rowConditions, match: widget.rowMatch },
  ]
    .map((s) => ({
      // Each condition names its tab; one that does not means the card's own.
      conds: (s.conds || []).filter(testable).map((c) => (c.tab ? c : { ...c, tab: widget.tab })),
      match: s.match === 'any' ? 'any' : 'all',
    }))
    .filter((s) => s.conds.length > 0)
  if (sets.length === 0) return null
  if (sets.length === 1) return { match: sets[0].match, conditions: sets[0].conds }
  return {
    match: 'all',
    // Every condition, for anything that reads the list as a whole (the
    // chip's label, the tabs it touches)...
    conditions: sets.flatMap((s) => s.conds),
    // ...and the structure the engine actually tests: every group, each by
    // its own rule. See applyCrossFilter.
    groups: sets.map((s) => ({ match: s.match, conditions: s.conds })),
  }
}
