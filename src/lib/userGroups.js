// ---------------------------------------------------------------------
// Groups of people
// ---------------------------------------------------------------------
// "Pune sales", "Branch managers", "Service advisors": the way an admin
// already thinks about the people on the account, and the way access is
// actually handed out -- to a role, not to one person at a time.
//
// A group is a name, a colour, its members and the pages it opens:
//
//   userGroups/{id}  { name, color, members: [uid], pages: [pageId] }
//
// Admin-only (see firestore.rules). Nothing a reader's dashboard does reads
// it, because a group does not grant anything BY ITSELF: giving a group a
// page writes the ordinary per-person grant -- access/{uid}_{pageId} -- for
// each member. So every check that already guards a page (the dashboard,
// the server's data routes, row scopes, the per-person editing rights)
// keeps working exactly as it did, with nothing new to trust, and a
// person's own settings on a page are never overwritten by the group:
// only `canView` is ever written.
//
// The one thing that takes care is taking a page AWAY. Somebody in two
// groups that both open "Sales" must keep it when they leave one of them,
// so a revoke is planned against every OTHER group they are in first.

export const GROUPS = 'userGroups'

export const GROUP_COLORS = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6', '#64748B']

/** A short, unguessable-enough id for a new group. */
export const newGroupId = () => `g_${Math.random().toString(36).slice(2, 10)}`

/** A group as stored, whatever shape it arrived in. */
export function cleanGroup(raw = {}, id = raw.id) {
  const uniq = (list) => [...new Set((Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && x))]
  return {
    id,
    name: String(raw.name ?? '').trim() || 'Untitled group',
    color: GROUP_COLORS.includes(raw.color) || /^#[0-9a-f]{6}$/i.test(raw.color || '') ? raw.color : GROUP_COLORS[0],
    members: uniq(raw.members),
    pages: uniq(raw.pages),
  }
}

/** Groups in the order an admin reads them: by name. */
export function sortGroups(groups) {
  const c = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  return [...(groups || [])].sort((a, b) => c.compare(a.name, b.name))
}

/** Which groups a person is in. */
export const groupsOf = (uid, groups) => (groups || []).filter((g) => g.members.includes(uid))

/** The people of a group who still exist -- a deleted account leaves its id behind. */
export const membersOf = (group, users) => {
  const ids = new Set(group?.members || [])
  return (users || []).filter((u) => ids.has(u.id))
}

/**
 * The list, narrowed to one group.
 *   ''      everybody
 *   'none'  nobody's in a group yet -- the people still to be sorted
 *   <id>    that group's members
 */
export function inGroupFilter(users, groups, groupId) {
  if (!groupId) return users || []
  if (groupId === 'none') {
    const grouped = new Set((groups || []).flatMap((g) => g.members))
    return (users || []).filter((u) => !grouped.has(u.id))
  }
  const group = (groups || []).find((x) => x.id === groupId)
  return group ? membersOf(group, users) : []
}

/**
 * The list cut into one section per group, in the users' existing order.
 *
 * Somebody in two groups is in both sections -- that is the truth about
 * them, and an admin looking for them under either name should find them.
 * Everybody in none closes the list, under "Not in a group".
 */
export function sectionsByGroup(users, groups) {
  const out = sortGroups(groups).map((group) => ({ group, users: membersOf(group, users) }))
  const grouped = new Set((groups || []).flatMap((g) => g.members))
  const rest = (users || []).filter((u) => !grouped.has(u.id))
  // A member who is filtered out of the list leaves the section empty; an
  // empty section says nothing the chips do not, so it is left out.
  const kept = out.filter((s) => s.users.length > 0)
  if (rest.length) kept.push({ group: null, users: rest })
  return kept
}

/**
 * The grants a group still owes its members: every (person, page) where
 * the group opens the page and the person cannot yet.
 *
 * Admins are skipped -- they see every page already, and a grant written
 * for them would quietly start counting the day they stop being one.
 */
export function grantPlan(group, { users = [], accessMap = {}, accessIdOf, only = null, pageIds = null } = {}) {
  const plan = []
  const people = membersOf(group, users).filter((u) => u.role !== 'admin' && (!only || only.includes(u.id)))
  for (const u of people) {
    for (const pageId of pageIds || group.pages) {
      if (!accessMap[accessIdOf(u.id, pageId)]?.canView) plan.push({ uid: u.id, pageId })
    }
  }
  return plan
}

/**
 * The pages to take away when some people stop getting some pages from a
 * group -- because they left it, the group lost the page, or the group is
 * gone.
 *
 * Only pages they can open now, and never one another of their groups
 * still opens. A page granted to somebody by hand that ALSO happened to be
 * in the group cannot be told apart from one the group gave them, which is
 * why the panel asks before doing this rather than just doing it.
 */
export function revokePlan(group, { uids, pageIds = group.pages, groups = [], accessMap = {}, accessIdOf, users = [] } = {}) {
  const plan = []
  const admins = new Set(users.filter((u) => u.role === 'admin').map((u) => u.id))
  for (const uid of uids || []) {
    if (admins.has(uid)) continue
    const stillOpen = new Set(
      groups.filter((g) => g.id !== group.id && g.members.includes(uid)).flatMap((g) => g.pages)
    )
    for (const pageId of pageIds) {
      if (stillOpen.has(pageId)) continue
      if (accessMap[accessIdOf(uid, pageId)]?.canView) plan.push({ uid, pageId })
    }
  }
  return plan
}

/** "3 people · 5 pages" for a plan, for the confirm that precedes it. */
export function planSummary(plan) {
  const people = new Set(plan.map((p) => p.uid)).size
  const pages = new Set(plan.map((p) => p.pageId)).size
  return `${people} ${people === 1 ? 'person' : 'people'}, ${pages} ${pages === 1 ? 'page' : 'pages'}`
}
