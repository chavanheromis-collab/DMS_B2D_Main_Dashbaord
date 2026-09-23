import { matchesConditions } from './filterEngine.js'
import { installedFilters } from './namedFilters.js'

// ---------------------------------------------------------------------
// "Only the rows where..." -- on anything
// ---------------------------------------------------------------------
// A few widgets could already be told to count only some rows: a KPI, a
// gauge, a leaderboard, a pipeline stage. Each of them applied its own
// conditions in its own component, in its own field, at its own point in
// the chain -- so the same sentence meant four slightly different things
// and the other eleven widgets could not say it at all.
//
// This is that sentence, once, for every widget and every control. It runs
// in ONE place (the page, where a widget's rows are assembled) rather than
// inside fifteen components, which is what makes it available to all of
// them without any of them learning anything.
//
// It is a separate field from the `conditions` a KPI already had. Reusing
// that name would have applied the old rule twice on the widgets that have
// it -- once in the component and once here -- and a filter that silently
// runs twice is only harmless while every operator is idempotent.
//
// Pure: rows in, rows out.

/** Where a widget's rule is written, and where a control's is. */
export const ROW_CONDITIONS = 'rowConditions'
export const ROW_MATCH = 'rowMatch'

/**
 * The conditions that can actually be evaluated against one tab's rows.
 *
 * A condition naming a different tab is dropped rather than failed: rows of
 * one tab cannot answer a question about another, and treating an
 * unanswerable question as "no" would empty the widget.
 */
export function usableConditions(owner, tab) {
  return (owner?.[ROW_CONDITIONS] || []).filter((c) => c?.column && (!c.tab || !tab || c.tab === tab))
}

/** Has anybody written a rule here that is actually switched on? */
export function hasRowConditions(owner) {
  return (owner?.[ROW_CONDITIONS] || []).some((c) => c?.column && !c.disabled)
}

/**
 * How many are ON, for a section button that has to say so without being
 * opened. A condition switched off does not count -- the badge is read as
 * "how many rules are actually in force", and a "3" sitting over a widget
 * with one active rule and two paused would be the button lying about the
 * one thing it exists to say.
 */
export function conditionCount(owner) {
  return (owner?.[ROW_CONDITIONS] || []).filter((c) => c?.column && !c.disabled).length
}

/**
 * Answers already worked out: rows -> rule -> the rows that pass.
 *
 * The page applies a widget's rule while it draws, and it draws on every
 * click, hover and keystroke. A rule written as a formula over forty
 * thousand rows is the better part of a second, so recomputing it per draw
 * made a whole page lag. Both keys are arrays the page already keeps
 * stable until the data or the rule actually changes, and weak, so an
 * answer goes when its rows do.
 */
const remembered = new WeakMap()

/**
 * Rows, narrowed by the owner's own rule.
 *
 * No rule means the rows exactly as they came -- not a copy, not a filtered
 * clone: the same array, so a widget nobody has written a rule for costs
 * nothing at all.
 *
 * The SAME answer array comes back for the same rows and rule, which also
 * spares the widget below: its own work is keyed on the rows it is given,
 * and a new array of the same rows would make it redo everything.
 */
export function applyRowConditions(rows, owner, tab, dateOrder = 'DMY') {
  const conds = usableConditions(owner, tab)
  if (conds.length === 0) return rows || []
  const match = owner?.[ROW_MATCH] === 'any' ? 'any' : 'all'
  const run = () => (rows || []).filter((row) => matchesConditions(row, conds, match, dateOrder))

  const rules = owner?.[ROW_CONDITIONS]
  if (!Array.isArray(rows) || !Array.isArray(rules)) return run()

  let byRule = remembered.get(rows)
  if (!byRule) {
    byRule = new WeakMap()
    remembered.set(rows, byRule)
  }
  let byKey = byRule.get(rules)
  if (!byKey) {
    byKey = new Map()
    byRule.set(rules, byKey)
  }
  // The day is part of the question -- "today", "this month" and "last 7
  // days" mean something else after midnight -- and so is the set of named
  // filters a rule may point at.
  const key = `${match}|${tab || ''}|${dateOrder}|${new Date().toDateString()}`
  const filters = installedFilters()
  const hit = byKey.get(key)
  if (hit && hit.filters === filters) return hit.result

  const result = run()
  byKey.set(key, { filters, result })
  return result
}

/** A blank condition to add, already pointed at the tab it will be read on. */
export function emptyRowCondition(tab) {
  return { tab: tab || '', column: '', operator: 'is_not_empty', value: '', value2: '' }
}
