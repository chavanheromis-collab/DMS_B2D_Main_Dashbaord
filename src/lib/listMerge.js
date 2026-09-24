// ---------------------------------------------------------------------
// Two people editing one page, without one wiping out the other
// ---------------------------------------------------------------------
// A page's widgets are saved as ONE list. Every save wrote the whole list
// it had in hand, so whoever saved second threw away whatever the first had
// saved in between -- a colleague's new widget, a resize, a restyle -- with
// nothing on screen to say so. And the admin panel went the other way: any
// change to the page reloaded the admin's draft from the database, so a
// half-built widget vanished the moment somebody else moved something.
//
// Both are the same question, and it has a standard answer: a THREE-WAY
// merge, item by item.
//
//   base    the list this edit started from
//   mine    the list this edit wants to write
//   theirs  the list the database holds NOW
//
// For each item (matched by `id`): whoever changed it wins; if nobody did,
// it stays; if both did, mine wins and the item is reported, so the person
// saving can be told whose change they just replaced. Additions from both
// sides survive. A deletion wins over an untouched item. Order follows
// whoever reordered.
//
// Pure: three lists in, one list and the conflicts out.

/**
 * Equal in content, whatever order the keys came in. Firestore does not
 * promise to hand a map back in the order it was written, so a plain
 * JSON comparison could call an untouched widget "changed" -- and a
 * changed widget is one this merge would let overwrite a colleague's.
 */
function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object' && value.constructor === Object) {
    const out = {}
    for (const key of Object.keys(value).sort()) out[key] = stable(value[key])
    return out
  }
  return value
}
export const sameContent = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))
const same = sameContent
const byId = (list) => new Map((list || []).filter((x) => x && x.id).map((x) => [x.id, x]))
const idsOf = (list) => (list || []).filter((x) => x && x.id).map((x) => x.id)

/** Did `next` change the ORDER of the items it shares with `base`? */
function reordered(base, next) {
  const inNext = new Set(idsOf(next))
  const inBase = new Set(idsOf(base))
  const a = idsOf(base).filter((id) => inNext.has(id))
  const b = idsOf(next).filter((id) => inBase.has(id))
  return !same(a, b)
}

/**
 * Put `extra` ids into `sequence`, each just after the item that came
 * before it in `from` -- so something added keeps its place relative to
 * its neighbours rather than landing at the end.
 */
function placeAfterNeighbours(sequence, extra, from) {
  const out = [...sequence]
  const order = idsOf(from)
  for (const id of order) {
    if (!extra.has(id) || out.includes(id)) continue
    const at = order.indexOf(id)
    let anchor = -1
    for (let i = at - 1; i >= 0; i -= 1) {
      anchor = out.indexOf(order[i])
      if (anchor !== -1) break
    }
    out.splice(anchor + 1, 0, id)
  }
  return out
}

/**
 * The merged list, and the ids both sides changed.
 *
 * Items without an id cannot be matched, so when any are present the
 * lists cannot be merged safely and `mine` is returned whole -- which is
 * exactly what every save did before this existed.
 */
export function mergeById(base, mine, theirs) {
  const b = byId(base)
  const m = byId(mine)
  const t = byId(theirs)
  const unmatched = [base, mine, theirs].some((list) => (list || []).some((x) => !x || !x.id))
  if (unmatched) return { list: mine || [], conflicts: [] }

  const conflicts = []
  const result = new Map()

  // Everything the database holds now.
  for (const [id, theirsItem] of t) {
    const baseItem = b.get(id)
    if (m.has(id)) {
      const mineItem = m.get(id)
      const iChanged = !baseItem || !same(mineItem, baseItem)
      const theyChanged = !baseItem || !same(theirsItem, baseItem)
      if (iChanged && theyChanged && !same(mineItem, theirsItem)) conflicts.push(id)
      result.set(id, iChanged ? mineItem : theirsItem)
    } else if (!baseItem) {
      // They added it; I never saw it.
      result.set(id, theirsItem)
    } else if (!same(theirsItem, baseItem)) {
      // I deleted it and they changed it. The deletion stands -- it is the
      // later, deliberate act on this screen -- but it is said.
      conflicts.push(id)
    }
    // else: I deleted it and nobody else touched it.
  }

  // What only I have.
  for (const [id, mineItem] of m) {
    if (t.has(id)) continue
    if (!b.has(id)) {
      result.set(id, mineItem) // I added it.
    } else if (!same(mineItem, b.get(id))) {
      // They deleted it and I changed it: mine is kept, and said.
      conflicts.push(id)
      result.set(id, mineItem)
    }
    // else: they deleted it and I did not touch it.
  }

  const kept = new Set(result.keys())
  let order
  if (reordered(base, mine)) {
    const lead = idsOf(mine).filter((id) => kept.has(id))
    order = placeAfterNeighbours(lead, new Set([...kept].filter((id) => !m.has(id))), theirs)
  } else {
    const lead = idsOf(theirs).filter((id) => kept.has(id))
    order = placeAfterNeighbours(lead, new Set([...kept].filter((id) => !t.has(id))), mine)
  }
  return { list: order.map((id) => result.get(id)), conflicts: [...new Set(conflicts)] }
}

/** One plain value: mine if I changed it, otherwise theirs. */
export function mergeValue(base, mine, theirs) {
  return same(mine, base) ? theirs : mine
}

/**
 * A whole page layout -- its lists and its switches -- merged the same way.
 *
 * `lists` names the fields that are lists of items with ids; every other
 * field in any of the three is merged as a plain value.
 */
export function mergeLayout(base, mine, theirs, lists = ['widgets', 'controls', 'views']) {
  const out = {}
  const conflicts = {}
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(mine || {}), ...Object.keys(theirs || {})])
  for (const key of keys) {
    if (lists.includes(key)) {
      const merged = mergeById(base?.[key] || [], mine?.[key] || [], theirs?.[key] || [])
      out[key] = merged.list
      if (merged.conflicts.length) conflicts[key] = merged.conflicts
    } else {
      out[key] = mergeValue(base?.[key], mine?.[key], theirs?.[key])
    }
  }
  return { layout: out, conflicts }
}

/** The names of conflicting items, for a sentence an admin can read. */
export function conflictNames(conflicts, lists) {
  const names = []
  for (const [key, ids] of Object.entries(conflicts || {})) {
    const items = byId(lists?.[key])
    for (const id of ids) names.push(items.get(id)?.title || items.get(id)?.label || items.get(id)?.name || id)
  }
  return names
}
