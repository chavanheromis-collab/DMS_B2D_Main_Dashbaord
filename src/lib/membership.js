import { DEFAULT_SPACE, spaceOf } from './spaces.js'

// ---------------------------------------------------------------------
// Who is in which dashboard, and what dashboards share
// ---------------------------------------------------------------------
// An account holds several whole dashboards. Until now they were separate
// in their pages and their spreadsheets, and shared everything else: one
// list of people in the admin panel, one chat roster, one set of named
// filters, one "message everyone". A dashboard run for one team was
// administered, and talked in, alongside every other team's.
//
// The shape this moves to is the one most multi-workspace tools settle on:
//
//   ONE DIRECTORY OF PEOPLE. Signing up, being approved and being an
//   account admin happen once, in `users`, exactly as before. Nobody has
//   to sign up twice to be in two dashboards.
//
//   MEMBERSHIP PER DASHBOARD. Each person carries the list of dashboards
//   they belong to (`users/{uid}.spaces`). A dashboard's people are its
//   members; an admin brings others in from the directory with a tick.
//
//   PAGE ACCESS IS A SEPARATE, FINER THING, unchanged. Being in a dashboard
//   says who the admin panel and the chat treat as part of it; which pages
//   they may open, and what they may do there, is still `access`, per page,
//   and is still what the server checks before it hands over a single row.
//   Membership grants nothing on its own.
//
// Why on the USER document rather than a collection of its own: the chat
// roster is built by ordinary users, and they may read `users` but not
// list anybody's grants. firestore.rules freezes `spaces` against the
// person themselves, the same way it freezes `role`.
//
// Pure: documents in, answers out.

/** The account-wide switch, at settings/{PEOPLE_DOC}. */
export const PEOPLE_DOC = 'people'

/** Account admins belong to every dashboard: they can open all of them. */
export const isAccountAdmin = (user) => user?.role === 'admin'

/**
 * The dashboards this person has been placed in, or `null` if nobody has
 * ever placed them.
 *
 * Null and empty are different answers and must stay different: null is
 * "this account predates per-dashboard people", empty is "an admin decided
 * this person is in none".
 */
export function memberSpaces(user) {
  const list = user?.spaces
  if (!Array.isArray(list)) return null
  return [...new Set(list.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))]
}

/**
 * Dashboards in which this person holds at least one page they can view.
 *
 * `accessMap` is the admin panel's whole `access` collection keyed by
 * document id, `accessIdOf(uid, pageId)` how those ids are made.
 */
export function grantedSpaces(uid, pages, accessMap, accessIdOf) {
  const out = new Set()
  if (!uid) return out
  for (const page of pages || []) {
    if (accessMap?.[accessIdOf(uid, page.id)]?.canView) out.add(spaceOf(page))
  }
  return out
}

/**
 * Is this person part of this dashboard, as the ADMIN PANEL sees it?
 *
 * Three ways in, and all three count, because the one thing this panel
 * must never do is hide somebody who can in fact open the dashboard:
 *
 *   an account admin, who can open every dashboard;
 *   somebody placed here;
 *   somebody holding a page grant here -- which is being able to open it,
 *   whatever any list says.
 */
export function belongsTo(user, spaceId, granted) {
  if (isAccountAdmin(user)) return true
  const want = spaceId || DEFAULT_SPACE
  if (memberSpaces(user)?.includes(want)) return true
  return !!granted?.has(want)
}

/**
 * Does this person show up in this dashboard's CHAT?
 *
 * Asked by ordinary users, who cannot see grants -- so it goes on the
 * placed list alone. Before the switch is on (`perDashboard` false) the
 * roster is everyone, exactly as it always was; after, somebody nobody has
 * placed is in no dashboard's roster until they are.
 */
export function inRoster(user, spaceId, perDashboard) {
  if (!perDashboard) return true
  if (isAccountAdmin(user)) return true
  return !!memberSpaces(user)?.includes(spaceId || DEFAULT_SPACE)
}

/**
 * Is a message to "everyone" one for this dashboard?
 *
 * A broadcast now carries the dashboard it was sent from. One sent before
 * that carries none, and was meant for everybody -- so it stays visible
 * everywhere rather than vanishing from the history it is part of.
 */
export function broadcastHere(message, spaceId, perDashboard) {
  if (message?.audience !== 'all') return true
  if (!perDashboard) return true
  const from = typeof message.space === 'string' && message.space ? message.space : null
  return from === null || from === (spaceId || DEFAULT_SPACE)
}

/**
 * Which dashboard a message belongs to.
 *
 * EVERY message now carries the dashboard it was sent from -- a chat with
 * Ravi in the Sales dashboard is not the chat with Ravi in the Service
 * one, the same way nothing else is shared between dashboards unless an
 * admin shares it. One sent before that carries none and belongs to the
 * first dashboard, where everything made before dashboards existed lives.
 */
export function messageSpace(message) {
  const id = message?.space
  return typeof id === 'string' && id.trim() ? id.trim() : DEFAULT_SPACE
}

/** Is this message part of this dashboard's chat? */
export function messageHere(message, spaceId) {
  return messageSpace(message) === (spaceId || DEFAULT_SPACE)
}

/** The list with this dashboard in it, once. */
export function withSpace(list, spaceId) {
  const want = spaceId || DEFAULT_SPACE
  const now = Array.isArray(list) ? list : []
  return now.includes(want) ? now : [...now, want]
}

/** The list without this dashboard. */
export function withoutSpace(list, spaceId) {
  const want = spaceId || DEFAULT_SPACE
  return (Array.isArray(list) ? list : []).filter((id) => id !== want)
}

/**
 * Everybody in the directory who could be brought into this dashboard.
 *
 * Not already in it, not an account admin (who is in all of them), and
 * not removed from the account. `fromSpace` narrows to one other
 * dashboard's people -- "bring the Sales team across" is the sentence
 * people actually say. Pending people are offered, flagged: bringing
 * somebody in does not approve them, and an admin should see that.
 */
export function importCandidates(users, spaceId, { granted = () => null, fromSpace = '', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  return (users || [])
    .filter((u) => u && u.id)
    .filter((u) => !isAccountAdmin(u))
    .filter((u) => (u.status || 'pending') !== 'removed')
    .filter((u) => !belongsTo(u, spaceId, granted(u.id)))
    .filter((u) => !fromSpace || belongsTo(u, fromSpace, granted(u.id)))
    .filter((u) => !q || `${u.email || ''} ${u.name || ''} ${u.jobRole || ''}`.toLowerCase().includes(q))
    .sort((a, b) => String(a.email || '').localeCompare(String(b.email || '')))
}

/**
 * What switching per-dashboard people on writes: for everybody who has
 * never been placed, the dashboards they can already open.
 *
 * Nothing is taken from anybody. A person who can open a dashboard is
 * placed in it; a person who can open none is placed in none, which is
 * where an admin will look for them. Account admins are skipped -- they
 * are in every dashboard by being admins, and writing a list onto them
 * would say otherwise.
 */
export function backfillPlan(users, pages, accessMap, accessIdOf) {
  const plan = []
  for (const u of users || []) {
    if (!u?.id || isAccountAdmin(u) || memberSpaces(u) !== null) continue
    plan.push({ uid: u.id, spaces: [...grantedSpaces(u.id, pages, accessMap, accessIdOf)].sort() })
  }
  return plan
}

// ---------------------------------------------------------------------
// What one dashboard may borrow from another
// ---------------------------------------------------------------------

/**
 * The sheet connections a dashboard can use: its own, and any another
 * dashboard has shared with it.
 *
 * Sharing is the OWNER's decision (`sharedWith` on the source) and it
 * lends, it does not move: the connection still belongs where it was made,
 * is edited there, and disappears from the borrower the moment it is no
 * longer shared. The server needs no change for this -- it checks the
 * page's own `sourceIds` and the person's grant on that page, never which
 * dashboard a source is filed under.
 */
export function sourcesFor(sources, spaceId) {
  const want = spaceId || DEFAULT_SPACE
  return (sources || []).filter(
    (s) => spaceOf(s) === want || (Array.isArray(s?.sharedWith) && s.sharedWith.includes(want))
  )
}

/** Is this source lent to this dashboard rather than owned by it? */
export function isBorrowedSource(source, spaceId) {
  return spaceOf(source) !== (spaceId || DEFAULT_SPACE)
}

/**
 * The pages whose named filters a dashboard can use.
 *
 * `filtersFrom` on the dashboard lists the other dashboards it borrows
 * from. ABSENT means what it always did -- every dashboard's filters,
 * because that is what a dashboard made before this existed has been
 * relying on, and a named filter that goes missing matches NOTHING: a
 * widget would empty with no warning. A dashboard made from now on starts
 * with an empty list, so it shares nothing until an admin says so.
 */
export function filterPagesFor(pages, spaces, spaceId) {
  const want = spaceId || DEFAULT_SPACE
  const space = (spaces || []).find((s) => s?.id === want)
  const from = space?.filtersFrom
  if (!Array.isArray(from)) return pages || []
  const allow = new Set([want, ...from])
  return (pages || []).filter((p) => allow.has(spaceOf(p)))
}

/** Does this dashboard still share named filters with every other one? */
export function sharesAllFilters(space) {
  return !Array.isArray(space?.filtersFrom)
}

/**
 * The people of ONE dashboard, for reports about it -- who should be
 * counted, listed as "never opened it", or shown as online in it.
 *
 * Somebody belongs here if they are placed here or hold a page here.
 * Account admins can open every dashboard, but a report about the TATA
 * dashboard should list the admins it is SHARED with, not every admin of
 * the account: an admin placed in other dashboards only is not one of its
 * people. An admin nobody ever placed (`spaces` never set -- an account
 * from before per-dashboard people) still belongs everywhere, as before.
 *
 * `grantedOf(uid)` is the set of dashboards their page grants reach.
 */
export function peopleOfDashboard(users, spaceId, grantedOf = () => null) {
  const want = spaceId || DEFAULT_SPACE
  return (users || []).filter((u) => {
    if (!u) return false
    const placed = memberSpaces(u)
    const granted = grantedOf(u.id)
    if (placed?.includes(want) || granted?.has(want)) return true
    return isAccountAdmin(u) && placed === null
  })
}

/**
 * Dashboards each person's page grants reach: `{ uid: Set(spaceId) }`.
 * `grants` are `[{ id: '{uid}_{pageId}', canView }]`, `pages` every page.
 */
export function grantedSpacesByUser(grants, pages) {
  const spaceOfPage = new Map((pages || []).map((p) => [p.id, spaceOf(p)]))
  const out = {}
  for (const g of grants || []) {
    if (!g?.canView) continue
    const id = String(g.id || '')
    const at = id.indexOf('_')
    if (at <= 0) continue
    const space = spaceOfPage.get(id.slice(at + 1))
    if (!space) continue
    ;(out[id.slice(0, at)] ||= new Set()).add(space)
  }
  return out
}
