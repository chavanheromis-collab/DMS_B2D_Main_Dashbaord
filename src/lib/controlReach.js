// ---------------------------------------------------------------------
// Which page controls narrow which widget
// ---------------------------------------------------------------------
// A page's controls narrow every widget on it, and the only way out was
// "ignore page filters", which takes a widget out of ALL of them. The
// common need is narrower: the month picker should narrow the sales chart
// but not the "all-time pending" KPI beside it, while the branch filter
// narrows both.
//
// So each widget can be told, per control, "this one does not apply to
// me" -- `widget.skipControls: [controlId]`. Date controls are listed
// first in the editor because they are what this is nearly always for, but
// any control can be skipped.
//
// A skipped control is as if it were not set, FOR THAT WIDGET ONLY: every
// other control, drill and search still applies to it, and every other
// widget is still narrowed by the skipped one.
//
// Pure.

export const DATE_CONTROL_KINDS = ['date', 'dateslider']

export const isDateControl = (control) => DATE_CONTROL_KINDS.includes(control?.kind)

/** The control ids this widget skips, sorted and unique -- also its cache key. */
export function skippedControls(widget) {
  if (widget?.ignoreFilters) return []
  const list = Array.isArray(widget?.skipControls) ? widget.skipControls : []
  return [...new Set(list.filter(Boolean).map(String))].sort()
}

export const skipKey = (widget) => skippedControls(widget).join('|')

/** Does this control narrow this widget? */
export function controlApplies(widget, control) {
  if (widget?.ignoreFilters) return false
  return !skippedControls(widget).includes(String(control?.id))
}

/** The filters and buttons the engine should run for a widget skipping `ids`. */
export function withoutControls({ filters = [], buttons = [] }, ids = []) {
  if (!ids.length) return { filters, buttons }
  const skip = new Set(ids)
  return {
    filters: filters.filter((f) => !skip.has(String(f.id))),
    buttons: buttons.filter((b) => !skip.has(String(b.id))),
  }
}

/**
 * The page's controls in the order the editor lists them: date ones first,
 * then the rest as the page has them. Only controls that narrow data --
 * a button that opens a link has nothing to skip.
 */
export function narrowingControls(controls = []) {
  const narrowing = (controls || []).filter((c) => c && c.id && (c.kind !== 'button' || (c.conditions || []).length > 0))
  return [...narrowing.filter(isDateControl), ...narrowing.filter((c) => !isDateControl(c))]
}

/** The widget's list with one control switched on or off for it. */
export function toggleSkip(widget, controlId, applies) {
  const current = new Set(Array.isArray(widget?.skipControls) ? widget.skipControls : [])
  if (applies) current.delete(controlId)
  else current.add(controlId)
  return [...current]
}

/** "No date filter" / "Skips 2 controls" -- for the widget's own note. */
export function skipNote(widget, controls = []) {
  const ids = skippedControls(widget)
  if (!ids.length) return ''
  const skipped = (controls || []).filter((c) => ids.includes(String(c.id)))
  if (skipped.length === 0) return ''
  if (skipped.every(isDateControl)) return skipped.length === 1 ? 'not date-filtered' : 'no date filters'
  return skipped.length === 1 ? `ignores ${skipped[0].label || 'a filter'}` : `ignores ${skipped.length} filters`
}
