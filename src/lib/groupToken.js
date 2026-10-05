// ---------------------------------------------------------------------
// "Everything under this heading", as a value a dropdown can hold
// ---------------------------------------------------------------------
// A dropdown grouped under headings (see lib/optionGroups.js) lists
// "Disc-Red", "Disc-Blue" under "Disc". Clicking the HEADING means "all of
// Disc" -- which a multi-choice control can say by ticking every value
// under it, but a single-choice dropdown holds one value. So that one value
// can be a token naming the group, and the filter reads it as "every row
// whose Variant is Disc".
//
// Its own file with no imports, because the filter engine needs it and the
// grouping code imports the engine's neighbours: a shared tiny module is
// what keeps the two from importing each other.
//
// Pure.

const PREFIX = '@@group:'

/** The value that stands for every option under `group`. */
export const groupToken = (group) => `${PREFIX}${group}`

/** The group a token names, or null for an ordinary value. */
export function groupOfToken(value) {
  return typeof value === 'string' && value.startsWith(PREFIX) ? value.slice(PREFIX.length) : null
}

export const isGroupToken = (value) => groupOfToken(value) !== null

/** A row's group, the way the headings name it: trimmed, a blank as "(blank)". */
export function rowGroup(row, column) {
  const cell = row?.[column]
  return cell === null || cell === undefined || String(cell).trim() === '' ? '(blank)' : String(cell).trim()
}

/**
 * Does this row match a group token, for a control grouped under headings?
 * Null when the value is not a token or the control has no headings -- the
 * caller goes on to its ordinary comparison.
 */
export function matchesGroupToken(row, control, value) {
  const group = groupOfToken(value)
  if (group === null) return null
  const column = control?.groupBy?.mode === 'heading' ? control.groupBy.column : null
  if (!column) return false
  return rowGroup(row, column) === group
}
