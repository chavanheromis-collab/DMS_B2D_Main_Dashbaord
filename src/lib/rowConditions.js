import { filterFitsTab, matchesConditions } from './filterEngine.js'
import { installedFilters, isFilterCondition } from './namedFilters.js'
import { isFormulaCondition } from './conditionFormula.js'
import { blendIsReady } from './blend.js'
import { collectTabRefs } from './refs.js'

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
export function usableConditions(owner, tab, columns = null) {
  return (owner?.[ROW_CONDITIONS] || []).filter(
    (c) =>
      c?.column &&
      (!c.tab ||
        !tab ||
        c.tab === tab ||
        // Written on another tab of the widget but meant for the WHOLE
        // widget: it applies here too, wherever this tab has the column.
        (scopeOf(c, owner) === SCOPE_WIDGET && Array.isArray(columns) && columns.includes(c.column)))
  )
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
export function applyRowConditions(rows, owner, tab, dateOrder = 'DMY', columns = null) {
  const conds = usableConditions(owner, tab, columns)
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

// ---------------------------------------------------------------------
// The whole widget, or only that tab's data
// ---------------------------------------------------------------------
// A widget that reads ONE tab has one set of rows, and a condition can only
// mean one thing. Two kinds of widget read more, and there a condition can
// mean two different things -- which is the admin's to choose, per
// condition:
//
//   A BLEND joins a second tab onto this one. "Quotations.Status is Open"
//   can test the JOINED rows -- an order with no open quotation is dropped
//   from the widget -- or it can narrow the Quotations tab BEFORE the join,
//   so every order stays and only its open quotations are brought across.
//   Same sentence, different widget.
//
//   A WIDGET THAT READS SEVERAL TABS -- a KPI's comparison tab, a
//   pipeline's stages, a flow's trees -- can have a condition narrow only
//   the tab it names, or every tab it reads that has that column.
//
// WHOLE WIDGET ('widget') tests every row the widget shows: the joined
// rows, every tab holding the column. ONLY THIS TAB ('tab') narrows the
// rows of one tab and nothing else, before anything is combined.
//
// Absent means what it did before there was a choice: a blend's conditions
// tested the joined rows, and a multi-tab widget's reached only its own
// tab. "Match any" applies within each of the two groups: the conditions
// narrowing a tab before the join are OR-ed among themselves, and the rest
// among themselves, because an OR across the join has nothing to test.

export const SCOPE_WIDGET = 'widget'
export const SCOPE_TAB = 'tab'

/** What a condition with no choice saved has always done on this widget. */
export function defaultScope(owner) {
  return blendIsReady(owner?.blend) ? SCOPE_WIDGET : SCOPE_TAB
}

/** Whole widget or only this tab, for one condition. */
export function scopeOf(cond, owner) {
  return cond?.scope === SCOPE_WIDGET || cond?.scope === SCOPE_TAB ? cond.scope : defaultScope(owner)
}

/**
 * Every tab this widget reads, its own first.
 *
 * Found the way the rest of the app finds a widget's tabs -- every `tab`
 * and `secondaryTab` anywhere in it -- minus its own rule and controls,
 * which name tabs without reading them. A blend's second tab is not in
 * the list: its columns arrive as columns of this tab, which is how the
 * condition editor already offers them.
 */
export function widgetTabs(widget) {
  const found = collectTabRefs({ ...(widget || {}), [ROW_CONDITIONS]: [], controls: [] })
  const own = widget?.tab || ''
  return [own, ...[...found].filter((t) => t && t !== own)].filter(Boolean)
}

/**
 * The widgets handed EVERY tab's rows rather than one list -- the only ones
 * a condition can reach another tab of. Anything else draws its own tab's
 * rows, and offering "whole widget" there would be a switch that does
 * nothing.
 */
export const MULTI_TAB_TYPES = ['kpi', 'pipeline', 'flow', 'flipcard']

/** Does "whole widget or only this tab" mean anything on this widget? */
export function offersScope(widget) {
  if (blendIsReady(widget?.blend)) return true
  return MULTI_TAB_TYPES.includes(widget?.type) && widgetTabs(widget).length > 1
}

const evaluable = (c) => c && (c.column || isFormulaCondition(c) || isFilterCondition(c))

/**
 * A blended widget's rule, split in two: the conditions that narrow the
 * SECOND tab before the join, and everything else, which tests the joined
 * rows as it always has.
 *
 * A condition goes before the join only if it is set to "only this tab",
 * it is on a column the blend brought in, and that column really is a
 * column of the second tab -- "Match count" and roll-ups are worked out BY
 * the join and have nothing to test beforehand.
 *
 * `rest` is the SAME owner object when nothing moved, so a widget that
 * never uses this keeps the cached answers `applyRowConditions` holds for
 * it.
 */
export function blendSplit(widget, leftHeaders = [], rightHeaders = []) {
  const conds = widget?.[ROW_CONDITIONS] || []
  const blend = widget?.blend
  if (!blendIsReady(blend) || conds.length === 0) return { before: [], rest: widget }
  const prefix = blend.prefix || ''
  const before = []
  const keep = []
  for (const c of conds) {
    const onOwnTab = !c?.tab || c.tab === widget.tab
    const column = String(c?.column || '')
    const incoming =
      onOwnTab &&
      !isFormulaCondition(c) &&
      !isFilterCondition(c) &&
      column.startsWith(prefix) &&
      !leftHeaders.includes(column) &&
      rightHeaders.includes(column.slice(prefix.length))
    if (incoming && scopeOf(c, widget) === SCOPE_TAB) {
      before.push({ ...c, tab: blend.ref, column: column.slice(prefix.length) })
    } else {
      keep.push(c)
    }
  }
  if (before.length === 0) return { before, rest: widget }
  return { before, rest: { ...widget, [ROW_CONDITIONS]: keep } }
}

/** Rows narrowed by a plain list of conditions -- the half of a split that runs before a join. */
export function narrowRows(rows, conds, match = 'all', dateOrder = 'DMY') {
  if (!conds || conds.length === 0) return rows || []
  return (rows || []).filter((row) => matchesConditions(row, conds, match === 'any' ? 'any' : 'all', dateOrder))
}

/**
 * A widget's rule, over EVERY tab it reads -- for the widgets handed a map
 * of tabs rather than one list of rows (a KPI's comparison tab, a
 * pipeline's stages, a flow's trees).
 *
 * "Only this tab" narrows the tab the condition names. "Whole widget"
 * narrows every tab in the map that has the column -- or, for a named
 * filter, every tab holding the columns it reads. A formula names its
 * columns inside itself, so it stays on its own tab. A condition on a
 * column its tab does not have is dropped, not failed: an unanswerable
 * question treated as "no" would empty the tab.
 *
 * Tabs nothing applies to come back as the very array they came in as.
 */
export function applyRowConditionsByTab(rowsByTab, widget, headersByTab = {}, dateOrder = 'DMY') {
  const conds = (widget?.[ROW_CONDITIONS] || []).filter(evaluable)
  if (conds.length === 0 || !rowsByTab) return rowsByTab || {}
  const match = widget?.[ROW_MATCH] === 'any' ? 'any' : 'all'
  const lists = {}
  const add = (tab, c) => {
    if (!lists[tab]) lists[tab] = []
    lists[tab].push(c)
  }
  const fits = (c, tab) => {
    if (isFormulaCondition(c)) return false
    if (isFilterCondition(c)) return filterFitsTab(c, headersByTab[tab])
    return (headersByTab[tab] || []).includes(c.column)
  }

  for (const c of conds) {
    const home = c.tab || widget.tab
    if (scopeOf(c, widget) === SCOPE_WIDGET) {
      for (const tab of Object.keys(rowsByTab)) {
        const reaches = tab === home ? isFormulaCondition(c) || fits(c, tab) : fits(c, tab)
        if (reaches) add(tab, { ...c, tab })
      }
    } else if (isFormulaCondition(c) || fits(c, home)) {
      add(home, c)
    }
  }

  if (Object.keys(lists).length === 0) return rowsByTab
  const out = { ...rowsByTab }
  for (const [tab, list] of Object.entries(lists)) out[tab] = narrowRows(rowsByTab[tab], list, match, dateOrder)
  return out
}
