// ---------------------------------------------------------------------
// Which columns a table shows -- and calculated columns added later
// ---------------------------------------------------------------------
// A table either shows every column of its tab, or the ones an admin
// ticked. The second was a trap for calculated columns: tick twelve
// columns today, add "CALC Status" to the tab tomorrow, and the table never
// shows it -- it was not ticked, because it did not exist to be ticked.
// The column worked everywhere else and looked missing here.
//
// So a table with ticked columns ALSO shows every calculated column nobody
// has decided about yet. "Decided" is recorded as `columnsSeen`: every
// column the editor offered the last time an admin changed the choice. A
// calculated column that was on offer then and left unticked stays hidden;
// one that has appeared since is shown, at the end.
//
// Only CALCULATED columns. A column added to the Google Sheet is somebody
// else's change to the spreadsheet and may be anything -- an internal
// note, a phone number -- whereas a calculated column is made in this app,
// for the dashboard, which is why the admin made it.
//
// Pure.

/**
 * The columns a table draws, in order.
 *
 * `headers` is the tab's columns as the page has them (calculated ones
 * included); `calculated` is the names of the tab's calculated columns.
 */
export function shownTableColumns(widget, headers = [], calculated = []) {
  const have = new Set(headers || [])
  const chosen = Array.isArray(widget?.columns) && widget.columns.length ? widget.columns : null
  if (!chosen) return [...(headers || [])]
  const seen = new Set(Array.isArray(widget?.columnsSeen) ? widget.columnsSeen : [])
  const base = chosen.filter((c) => have.has(c))
  const fresh = (calculated || []).filter((c) => have.has(c) && !chosen.includes(c) && !seen.has(c))
  return [...base, ...fresh]
}

/**
 * The patch an editor saves when the choice changes: the new list, and
 * everything that was on offer -- so leaving a calculated column unticked
 * is a decision that sticks.
 */
export function chooseTableColumns(columns, offered = []) {
  return { columns: [...columns], columnsSeen: [...new Set(offered || [])] }
}
