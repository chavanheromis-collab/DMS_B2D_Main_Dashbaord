// ---------------------------------------------------------------------
// "View as" -- an admin seeing a page through somebody else's eyes
// ---------------------------------------------------------------------
// The only honest way to check that a grant, a hidden widget, a per-page
// scope and a row-access value add up to what was meant is to LOOK at what
// that person gets. Asking them to send a screenshot is how it is done
// today, and it is done rarely.
//
// While viewing as somebody, everything that decides what they see is
// theirs: which pages and dashboards they can open, which widgets are
// hidden, their per-page scope, their row access (applied on the SERVER,
// the same code that serves them -- api/sheets.js `asUser`), their editable
// columns and row rights.
//
// And it is READ-ONLY. The admin's own sign-in is what would carry any
// write, so a change made "as Ravi" would really be the admin's, saved
// under the admin's name -- the opposite of what the screen was showing.
// Every write the page makes is refused with a sentence saying why.
//
// Per TAB (sessionStorage): looking as somebody in one tab while working
// as yourself in another is the normal way to use it, and a reload keeps
// the view rather than dropping it half way through a check.
//
// Pure apart from the storage it is handed.

import { describeScope } from './userScope.js'
import { describeUserAccess } from './rowAccess.js'

export const VIEW_AS_KEY = 'dash_view_as'

export const READ_ONLY_MESSAGE =
  'You are viewing as somebody else, so nothing is saved. Stop viewing as them to make changes.'

const store = (storage) => {
  if (storage) return storage
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

/** The uid this tab is viewing as, or null. */
export function readViewAs({ storage } = {}) {
  try {
    const v = store(storage)?.getItem(VIEW_AS_KEY)
    return v && String(v).trim() ? String(v).trim() : null
  } catch {
    return null
  }
}

export function writeViewAs(uid, { storage } = {}) {
  try {
    const s = store(storage)
    if (!s) return
    if (uid) s.setItem(VIEW_AS_KEY, uid)
    else s.removeItem(VIEW_AS_KEY)
  } catch {
    // Not remembered across a reload; the view itself still works.
  }
}

/**
 * Whether "view as" is in force: only for an admin, only for somebody
 * else, and only once that person's profile has arrived -- until then
 * nothing is known about what they may see, and guessing would show the
 * admin's own view labelled with their name.
 */
export function viewingAs({ realAdmin, selfUid, targetUid, targetDoc }) {
  return Boolean(realAdmin && targetUid && targetUid !== selfUid && targetDoc)
}

/** A rejected write, for every save the page makes while viewing as. */
export function refuseWrite() {
  return Promise.reject(new Error(READ_ONLY_MESSAGE))
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * What this person may do on this page, in lines -- the banner's "details".
 * `labelFor` turns a ref into a tab name, `widgets` is the page's list so
 * hidden ones can be named.
 */
export function describeGrants(access, { person, rules = [], labelFor = (r) => r, widgets = [] } = {}) {
  if (person?.role === 'admin') return ['An admin: sees and may change everything.']
  if (!access?.canView) return ['Cannot open this page.']
  const lines = []

  const hidden = (access.hiddenWidgets || [])
    .map((id) => widgets.find((w) => w.id === id)?.title || null)
    .filter(Boolean)
  lines.push(hidden.length ? `Hidden from them: ${hidden.join(', ')}` : 'Sees every widget on the page.')

  const scope = describeScope(access.scope, labelFor)
  if (scope) lines.push(`Rows on this page: only ${scope}`)
  const rows = describeUserAccess(person, rules)
  if (rows) lines.push(`Row access: ${rows}`)

  const edits = Object.entries(access.editable || {}).filter(([, cols]) => (cols || []).length)
  lines.push(
    edits.length
      ? `May edit: ${edits.map(([ref, cols]) => `${labelFor(ref)} → ${cols.join(', ')}`).join(' · ')}`
      : 'May not edit anything.'
  )
  const downloads = Object.entries(access.downloadable || {}).filter(([, cols]) => (cols || []).length)
  if (downloads.length) lines.push(`May download ${count(downloads.length, 'tab')}: ${downloads.map(([ref]) => labelFor(ref)).join(', ')}`)
  const ops = Object.entries(access.rowOps || {}).filter(([, list]) => (list || []).length)
  if (ops.length) lines.push(`Whole rows: ${ops.map(([ref, list]) => `${labelFor(ref)} (${list.join(', ')})`).join(' · ')}`)
  return lines
}

// ---------------------------------------------------------------------
// Who can be viewed as, here
// ---------------------------------------------------------------------
// The picker offered everybody in the account. On the TATA dashboard that
// listed people who can only open HERO -- and picking one of them threw
// the admin out of TATA, because the page then went looking for a
// dashboard THEY could open. The list is now the people this dashboard is
// actually for.

/**
 * The person and the page a grant is about, from its id `{uid}_{pageId}`.
 * A Firebase uid has no underscore in it; a page id may, so the split is at
 * the FIRST one.
 */
export function parseAccessId(id) {
  const s = String(id || '')
  const at = s.indexOf('_')
  if (at <= 0 || at === s.length - 1) return null
  return { uid: s.slice(0, at), pageId: s.slice(at + 1) }
}

/**
 * The uids that can open at least one of these pages -- which is what
 * being able to open a dashboard means (see spacesForUser in lib/spaces.js).
 * `grants` is `[{ id, canView }]`.
 */
export function uidsWithAccess(grants, pageIds) {
  const pages = new Set(pageIds || [])
  const out = new Set()
  for (const g of grants || []) {
    if (!g?.canView) continue
    const parsed = parseAccessId(g.id)
    if (parsed && pages.has(parsed.pageId)) out.add(parsed.uid)
  }
  return out
}

/**
 * The people an admin may view this dashboard as: not themselves, not
 * other admins (they see everything), and only those who can open it.
 * `allowed` null means "not known yet" -- nobody is offered on a guess.
 */
export function viewAsChoices(people, { selfUid, allowed, query = '' } = {}) {
  if (!(allowed instanceof Set)) return []
  const q = String(query || '').trim().toLowerCase()
  return (people || [])
    .filter((p) => p && p.id !== selfUid && p.role !== 'admin' && allowed.has(p.id))
    .filter((p) => !q || `${p.name || ''} ${p.email || ''} ${p.jobRole || ''}`.toLowerCase().includes(q))
}
