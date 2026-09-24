// ---------------------------------------------------------------------
// Only the widget being edited should be worked out again
// ---------------------------------------------------------------------
// The page rebuilds its widget list whenever anything about the page
// changes -- and while an admin types in a widget's editor, that is every
// keystroke. The rebuild made every widget a NEW object (the tab names are
// swapped for labels by copying each one), so every chart, pivot, blend and
// rule on the page saw "a different widget" and was worked out again from
// all its rows. One keystroke in one caption cost as much as opening the
// page.
//
// Two tools stop that:
//
//   reuseUnchanged -- after a rebuild, a widget whose content did not
//   change is handed back as the SAME object it was before, and when
//   nothing changed at all the SAME list comes back. Everything keyed on
//   a widget (its memos, its cached rule results) then simply hits.
//
//   remember -- per-widget work inside a page-level calculation (a blend,
//   a rule over every tab) is kept against that widget until one of ITS
//   inputs changes, rather than redone for every widget whenever any one
//   of them does.

// Each object's text, computed once. The objects are never mutated -- a
// change is always a new object -- so the text never goes stale.
const texts = new WeakMap()
function textOf(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  let text = texts.get(value)
  if (text === undefined) {
    text = JSON.stringify(value)
    texts.set(value, text)
  }
  return text
}

/**
 * `next`, with every item whose content matches an item of `previous` (by
 * id) swapped back for that previous object -- and `previous` itself when
 * nothing at all changed.
 */
export function reuseUnchanged(previous, next) {
  if (!Array.isArray(next)) return next
  if (!Array.isArray(previous)) return next
  const before = new Map(previous.filter((x) => x && x.id).map((x) => [x.id, x]))
  let changed = previous.length !== next.length
  const out = next.map((item, i) => {
    const old = item && item.id ? before.get(item.id) : undefined
    if (old !== undefined && (old === item || textOf(old) === textOf(item))) {
      if (previous[i] !== old) changed = true
      return old
    }
    changed = true
    return item
  })
  return changed ? out : previous
}

/**
 * The value last made for `key`, while every one of `deps` is the same
 * object it was then; otherwise make it again and keep that.
 */
export function remember(cache, key, deps, make) {
  const hit = cache.get(key)
  if (hit && hit.deps.length === deps.length && hit.deps.every((d, i) => d === deps[i])) return hit.value
  const value = make()
  cache.set(key, { deps, value })
  return value
}
