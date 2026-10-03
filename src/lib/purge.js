import { DEFAULT_SPACE, entranceDocId, spaceOf } from './spaces.js'
import { rowAccessDocId } from './rowAccess.js'

// ---------------------------------------------------------------------
// Deleting a dashboard, or a person, completely
// ---------------------------------------------------------------------
// "Delete" used to remove one document and leave everything that pointed
// at it: a deleted dashboard's pages, spreadsheets, grants, entrance and
// notes all stayed in the database with nothing showing them, and a
// person could only be marked "removed" -- their grants, preferences,
// messages and sign-in account all still there.
//
// Deleting now means what it says. This works out, from the documents
// themselves, every one that has to go and every one that merely mentions
// the thing being deleted and has to be cleaned:
//
//   A DASHBOARD takes its pages, its own spreadsheets, every grant and
//   personal setting on those pages, its entrance, its broadcasts and the
//   notes left on rows of its spreadsheets. What it had LENT or BORROWED
//   is unhooked, not deleted: another dashboard's pages lose a
//   spreadsheet that no longer exists, and nobody's list of dashboards
//   still names it.
//
//   A PERSON takes their profile, grants, preferences, presence, calls,
//   the messages they sent and the replies and remarks they wrote -- and
//   is taken out of every message they were sent. A conversation that was
//   only ever between them and one other person goes with them: half a
//   conversation with nobody is not history anybody can use.
//
// Pure: documents in, a plan out. The server runs the plan (api/purge.js)
// because two parts of it cannot be done from a browser at all -- other
// people's documents, and the sign-in account -- and because a plan that
// ran half in one browser tab would leave exactly the mess this exists to
// remove.
//
// Every document is `{ id, ...data }`. Ids of the per-user collections are
// `${uid}_${suffix}` and a Firebase uid never contains an underscore, so
// the part before the first one is always the person.

const splitId = (id) => {
  const at = String(id || '').indexOf('_')
  return at < 0 ? [String(id || ''), ''] : [id.slice(0, at), id.slice(at + 1)]
}

const without = (list, value) => (Array.isArray(list) ? list.filter((x) => x !== value) : list)

/** A plan: paths to delete, and `{ path, data }` merges to write. */
function newPlan() {
  return { deletes: [], updates: [], counts: {} }
}

function bump(plan, key, n = 1) {
  plan.counts[key] = (plan.counts[key] || 0) + n
}

/**
 * Everything that deleting one dashboard removes or touches.
 *
 * The first dashboard cannot be deleted -- everything made before
 * dashboards existed lives in it with no field saying so, and "delete the
 * dashboard" would silently mean "delete every legacy page".
 */
export function spacePurgePlan(spaceId, snap = {}) {
  if (!spaceId || spaceId === DEFAULT_SPACE) throw new Error('The first dashboard cannot be deleted')
  const plan = newPlan()
  const { spaces = [], pages = [], sources = [], access = [], prefs = [], users = [], messages = [], notes = [], alerts = [] } = snap

  plan.deletes.push(`spaces/${spaceId}`)
  plan.deletes.push(`settings/${entranceDocId(spaceId)}`)
  // Its row-access rules (lib/rowAccess.js) and its alerts (lib/alerts.js).
  plan.deletes.push(`settings/${rowAccessDocId(spaceId)}`)
  for (const a of alerts) {
    if (spaceOf(a) === spaceId) {
      plan.deletes.push(`alerts/${a.id}`)
      bump(plan, 'alerts')
    }
  }

  const pagesGone = new Set(pages.filter((p) => spaceOf(p) === spaceId).map((p) => p.id))
  const sourcesGone = new Set(sources.filter((s) => spaceOf(s) === spaceId).map((s) => s.id))

  for (const id of pagesGone) plan.deletes.push(`dashboards/${id}`)
  bump(plan, 'pages', pagesGone.size)
  for (const id of sourcesGone) plan.deletes.push(`dataSources/${id}`)
  bump(plan, 'sources', sourcesGone.size)

  // Grants and personal settings are `${uid}_${pageId}`.
  for (const doc of access) {
    if (pagesGone.has(splitId(doc.id)[1])) {
      plan.deletes.push(`access/${doc.id}`)
      bump(plan, 'grants')
    }
  }
  for (const doc of prefs) {
    if (pagesGone.has(splitId(doc.id)[1])) {
      plan.deletes.push(`userPrefs/${doc.id}`)
      bump(plan, 'settings')
    }
  }

  // Its chats -- announcements and conversations alike, since each
  // dashboard has its own. See `messageHere` in lib/membership.js.
  for (const m of messages) {
    if (m.space === spaceId) {
      plan.deletes.push(`messages/${m.id}`)
      bump(plan, 'messages')
    }
  }

  // Notes left on rows are keyed by `${sourceId}::${tab}`.
  for (const n of notes) {
    const scope = String(n.scope || '')
    if ([...sourcesGone].some((sid) => scope.startsWith(`${sid}::`))) {
      plan.deletes.push(`rowNotes/${n.id}`)
      bump(plan, 'notes')
    }
  }

  // --- unhooked, not deleted ---------------------------------------------
  for (const s of sources) {
    if (sourcesGone.has(s.id)) continue
    if (Array.isArray(s.sharedWith) && s.sharedWith.includes(spaceId)) {
      plan.updates.push({ path: `dataSources/${s.id}`, data: { sharedWith: without(s.sharedWith, spaceId) } })
    }
  }
  for (const p of pages) {
    if (pagesGone.has(p.id) || !Array.isArray(p.sourceIds)) continue
    const kept = p.sourceIds.filter((id) => !sourcesGone.has(id))
    if (kept.length !== p.sourceIds.length) {
      plan.updates.push({ path: `dashboards/${p.id}`, data: { sourceIds: kept } })
      bump(plan, 'pagesElsewhere')
    }
  }
  for (const sp of spaces) {
    if (sp.id === spaceId) continue
    if (Array.isArray(sp.filtersFrom) && sp.filtersFrom.includes(spaceId)) {
      plan.updates.push({ path: `spaces/${sp.id}`, data: { filtersFrom: without(sp.filtersFrom, spaceId) } })
    }
  }
  for (const u of users) {
    if (Array.isArray(u.spaces) && u.spaces.includes(spaceId)) {
      plan.updates.push({ path: `users/${u.id}`, data: { spaces: without(u.spaces, spaceId) } })
      bump(plan, 'people')
    }
  }

  return plan
}

/**
 * Everything that deleting one person removes or touches.
 *
 * The sign-in account is not in the plan -- it is not a document -- and
 * is deleted by the server beside it.
 */
export function userPurgePlan(uid, snap = {}) {
  if (!uid) throw new Error('No person given')
  const plan = newPlan()
  const { access = [], prefs = [], messages = [], calls = [], notes = [], usage = [], alerts = [] } = snap

  // ...and where they were last seen working -- see lib/liveActivity.js.
  plan.deletes.push(`users/${uid}`, `presence/${uid}`, `noteReach/${uid}`, `activity/${uid}`)

  // Their record of which pages they opened -- see lib/usage.js.
  for (const doc of usage) {
    if (splitId(doc.id)[0] === uid) {
      plan.deletes.push(`usage/${doc.id}`)
      bump(plan, 'usage')
    }
  }
  // Taken off every alert that would have told them something.
  for (const a of alerts) {
    if (Array.isArray(a.to) && a.to.includes(uid)) {
      plan.updates.push({ path: `alerts/${a.id}`, data: { to: without(a.to, uid) } })
    }
  }

  for (const doc of access) {
    if (splitId(doc.id)[0] === uid) {
      plan.deletes.push(`access/${doc.id}`)
      bump(plan, 'grants')
    }
  }
  for (const doc of prefs) {
    if (splitId(doc.id)[0] === uid) {
      plan.deletes.push(`userPrefs/${doc.id}`)
      bump(plan, 'settings')
    }
  }
  for (const c of calls) {
    if (c.from === uid || c.to === uid) plan.deletes.push(`calls/${c.id}`)
  }

  for (const m of messages) {
    if (m.from === uid) {
      plan.deletes.push(`messages/${m.id}`)
      bump(plan, 'messages')
      continue
    }
    const to = Array.isArray(m.to) ? m.to : []
    // Only ever between the sender and this person: nobody is left to read
    // it but the sender, talking to an account that no longer exists.
    if (m.audience !== 'all' && to.includes(uid) && to.every((id) => id === uid || id === m.from)) {
      plan.deletes.push(`messages/${m.id}`)
      bump(plan, 'messages')
      continue
    }
    const data = {}
    if (to.includes(uid)) data.to = without(to, uid)
    if ((m.readBy || []).includes(uid)) data.readBy = without(m.readBy, uid)
    if ((m.dismissedBy || []).includes(uid)) data.dismissedBy = without(m.dismissedBy, uid)
    const replies = Array.isArray(m.replies) ? m.replies : []
    if (replies.some((r) => r?.from === uid)) {
      data.replies = replies.filter((r) => r?.from !== uid)
      bump(plan, 'replies', replies.length - data.replies.length)
    }
    if (Object.keys(data).length) plan.updates.push({ path: `messages/${m.id}`, data })
  }

  for (const n of notes) {
    const remarks = Array.isArray(n.remarks) ? n.remarks : []
    const kept = remarks.filter((r) => r?.by !== uid)
    if (kept.length === remarks.length) continue
    bump(plan, 'remarks', remarks.length - kept.length)
    // A note is its remarks. With none left there is nothing to show.
    if (kept.length === 0) plan.deletes.push(`rowNotes/${n.id}`)
    else plan.updates.push({ path: `rowNotes/${n.id}`, data: { remarks: kept } })
  }

  return plan
}

/**
 * The plan, said in words, for the confirmation an admin reads.
 *
 * Only what there is: a dashboard with no spreadsheets does not list "0
 * spreadsheets", because a long sentence of zeros hides the number that
 * matters.
 */
export function describePlan(counts = {}) {
  const parts = [
    ['pages', 'page'],
    ['sources', 'spreadsheet connection'],
    ['grants', 'page permission'],
    ['settings', 'personal setting'],
    ['messages', 'message'],
    ['replies', 'reply', 'replies'],
    ['notes', 'row note'],
    ['remarks', 'row remark'],
    ['alerts', 'alert'],
    ['usage', 'day of usage record'],
  ]
    .filter(([key]) => counts[key] > 0)
    .map(([key, one, many]) => `${counts[key]} ${counts[key] === 1 ? one : many || `${one}s`}`)
  return parts.join(', ')
}
