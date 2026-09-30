// ---------------------------------------------------------------------
// Several values in one box -- picked, not typed
// ---------------------------------------------------------------------
// "is one of", a person's regions, a control's defaults: all of these are a
// LIST stored as one comma-separated string, because that is what the
// engine has always read. Typing that list meant spelling every value
// exactly, from memory, with commas in the right places -- "Pune,Nashik ,
// nashik" is three mistakes in one box.
//
// The picker (components/MultiValuePicker.jsx) turns it into ticking boxes
// against what the column actually holds. This is the part of it that must
// agree with the engine: how a string becomes a list and back.
//
// One value cannot be stored that way: one with a comma in it. "SPLENDOR
// PLUS, BLACK" saved into a comma list comes back as two values that match
// nothing. It is offered and refused with the reason, never saved broken.
//
// Pure.

const norm = (v) => String(v ?? '').trim().toLowerCase()

/** "Pune, Nashik ,pune" -> ['Pune', 'Nashik']: trimmed, blanks and repeats gone. */
export function splitValues(text) {
  const list = Array.isArray(text) ? text : String(text ?? '').split(',')
  const out = []
  const seen = new Set()
  for (const raw of list) {
    const v = String(raw ?? '').trim()
    if (!v || seen.has(norm(v))) continue
    seen.add(norm(v))
    out.push(v)
  }
  return out
}

/** The list as the engine stores it. */
export function joinValues(list) {
  return splitValues(list).join(', ')
}

/** Can this value live in a comma list? */
export function canList(value) {
  return !String(value ?? '').includes(',')
}

/** Is this value in the list? Case and spaces ignored, as the engine does. */
export function hasValue(list, value) {
  return (list || []).some((v) => norm(v) === norm(value))
}

/** The list with this value ticked or unticked. */
export function toggleValue(list, value) {
  const current = splitValues(list)
  return hasValue(current, value) ? current.filter((v) => norm(v) !== norm(value)) : [...current, String(value).trim()]
}

/**
 * The options to draw for a search. The ticked ones first -- including any
 * typed earlier that the column no longer holds, so a choice is never
 * invisible -- then the rest that match, capped so a column of forty
 * thousand customer names does not freeze the page.
 */
export function visibleOptions(options, chosen, query = '', cap = 300) {
  const q = norm(query)
  const pool = splitValues([...(chosen || []), ...(options || [])])
  const matches = (v) => !q || norm(v).includes(q)
  const ticked = pool.filter((v) => hasValue(chosen, v) && matches(v))
  const rest = pool.filter((v) => !hasValue(chosen, v) && matches(v))
  return { shown: [...ticked, ...rest.slice(0, cap)], more: Math.max(0, rest.length - cap) }
}

/** "Pune, Nashik +3" -- what the closed box says. */
export function summarise(list, max = 2) {
  const values = splitValues(list)
  if (values.length === 0) return ''
  const head = values.slice(0, max).join(', ')
  return values.length > max ? `${head} +${values.length - max}` : head
}
