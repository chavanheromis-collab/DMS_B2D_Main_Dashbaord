import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  PEOPLE_DOC,
  backfillPlan,
  belongsTo,
  broadcastHere,
  filterPagesFor,
  grantedSpaces,
  importCandidates,
  inRoster,
  isAccountAdmin,
  isBorrowedSource,
  memberSpaces,
  sharesAllFilters,
  sourcesFor,
  withSpace,
  withoutSpace,
} from './membership.js'
import { DEFAULT_SPACE, emptySpace } from './spaces.js'
import { accessId } from './workspace.js'

// ---------------------------------------------------------------------
// One directory, a membership per dashboard, and nothing shared by accident
// ---------------------------------------------------------------------
// What is worth defending here is mostly about what must NOT happen:
//
//   nobody who can open a dashboard is hidden from its admin;
//   nobody loses a dashboard because the feature was switched on;
//   a person cannot put themselves into a dashboard;
//   an account made before any of this behaves exactly as it did until an
//   admin chooses otherwise;
//   and a dashboard made from now on shares nothing until somebody says so.

const SALES = 'sp_sales'
const OPS = 'sp_ops'

const pages = [
  { id: 'p_main', name: 'Home' }, // no space -- made before dashboards existed
  { id: 'p_sales', name: 'Pipeline', space: SALES },
  { id: 'p_sales2', name: 'Targets', space: SALES },
  { id: 'p_ops', name: 'Stock', space: OPS },
]

const grant = (...pairs) => Object.fromEntries(pairs.map(([uid, pageId]) => [accessId(uid, pageId), { canView: true }]))

// --- who has been placed --------------------------------------------------

test('never placed and placed in nothing are different answers', () => {
  // Null is "this account predates per-dashboard people"; an empty list is
  // an admin having decided. Collapsing them would put every legacy person
  // in no dashboard the moment the code shipped.
  assert.equal(memberSpaces({}), null)
  assert.equal(memberSpaces({ spaces: 'sp_sales' }), null, 'a stray string is not a list')
  assert.equal(memberSpaces(undefined), null)
  assert.deepEqual(memberSpaces({ spaces: [] }), [])
  assert.deepEqual(memberSpaces({ spaces: [SALES, ' ', SALES, ` ${OPS} `, 7] }), [SALES, OPS])
})

test('the dashboards somebody can open are read off their page grants', () => {
  const map = grant(['u1', 'p_main'], ['u1', 'p_sales'])
  assert.deepEqual([...grantedSpaces('u1', pages, map, accessId)].sort(), [DEFAULT_SPACE, SALES].sort())
  assert.deepEqual([...grantedSpaces('u2', pages, map, accessId)], [])
  // A grant that has been switched off is not a grant.
  const off = { [accessId('u1', 'p_ops')]: { canView: false } }
  assert.deepEqual([...grantedSpaces('u1', pages, off, accessId)], [])
  assert.deepEqual([...grantedSpaces('', pages, map, accessId)], [])
})

// --- the admin panel never hides somebody who can get in ------------------

test('an account admin is in every dashboard', () => {
  const admin = { id: 'a', role: 'admin', spaces: [] }
  assert.equal(isAccountAdmin(admin), true)
  assert.equal(belongsTo(admin, SALES, new Set()), true)
  assert.equal(belongsTo(admin, OPS, new Set()), true)
})

test('being placed in a dashboard makes you one of its people', () => {
  assert.equal(belongsTo({ spaces: [SALES] }, SALES, new Set()), true)
  assert.equal(belongsTo({ spaces: [SALES] }, OPS, new Set()), false)
})

test('holding a page there counts, whatever the list says', () => {
  // Somebody who can open the dashboard must be visible to whoever runs
  // it -- a person you cannot see is a person you cannot take out.
  assert.equal(belongsTo({ spaces: [] }, OPS, new Set([OPS])), true)
  assert.equal(belongsTo({}, OPS, new Set([OPS])), true, 'and for somebody never placed')
  assert.equal(belongsTo({}, OPS, new Set()), false)
})

test('the default dashboard answers to an empty id too', () => {
  assert.equal(belongsTo({ spaces: [DEFAULT_SPACE] }, '', new Set()), true)
  assert.equal(belongsTo({ spaces: [DEFAULT_SPACE] }, undefined, new Set()), true)
})

// --- the chat roster --------------------------------------------------------

test('until the switch is on, every dashboard shares one roster as before', () => {
  assert.equal(inRoster({ spaces: [SALES] }, OPS, false), true)
  assert.equal(inRoster({}, OPS, false), true)
})

test('once it is on, the roster is the dashboard own people and the admins', () => {
  assert.equal(inRoster({ spaces: [SALES] }, SALES, true), true)
  assert.equal(inRoster({ spaces: [SALES] }, OPS, true), false)
  assert.equal(inRoster({ role: 'admin' }, OPS, true), true)
  // Somebody nobody has placed is in no roster until they are. The switch
  // places everybody who existed when it was turned on, so this is only a
  // person who signed up since -- and they should be placed, not assumed.
  assert.equal(inRoster({}, SALES, true), false)
})

test('a broadcast reaches the dashboard it was sent from', () => {
  const fromSales = { audience: 'all', space: SALES }
  assert.equal(broadcastHere(fromSales, SALES, true), true)
  assert.equal(broadcastHere(fromSales, OPS, true), false)
  // Before the switch, as before: everyone.
  assert.equal(broadcastHere(fromSales, OPS, false), true)
})

test('an old broadcast stays in the history it is part of', () => {
  // Sent before broadcasts carried a dashboard, and meant for everybody.
  assert.equal(broadcastHere({ audience: 'all' }, OPS, true), true)
  assert.equal(broadcastHere({ audience: 'all', space: '' }, OPS, true), true)
})

test('a message to named people is between persons, not dashboards', () => {
  assert.equal(broadcastHere({ audience: 'people', space: SALES }, OPS, true), true)
})

// --- bringing people in -------------------------------------------------------

test('adding and removing a dashboard is idempotent and leaves the others', () => {
  assert.deepEqual(withSpace([SALES], OPS), [SALES, OPS])
  assert.deepEqual(withSpace([SALES], SALES), [SALES])
  assert.deepEqual(withSpace(undefined, SALES), [SALES])
  assert.deepEqual(withoutSpace([SALES, OPS], SALES), [OPS])
  assert.deepEqual(withoutSpace(null, SALES), [])
  assert.deepEqual(withSpace([], ''), [DEFAULT_SPACE])
})

test('the import list is everybody who could be brought in, and nobody else', () => {
  const users = [
    { id: 'in', email: 'in@x', status: 'active', spaces: [SALES] },
    { id: 'out', email: 'out@x', status: 'active', spaces: [OPS] },
    { id: 'new', email: 'new@x', status: 'pending' },
    { id: 'gone', email: 'gone@x', status: 'removed', spaces: [] },
    { id: 'boss', email: 'boss@x', status: 'active', role: 'admin' },
    { id: 'viaGrant', email: 'grant@x', status: 'active', spaces: [] },
  ]
  const granted = (uid) => (uid === 'viaGrant' ? new Set([SALES]) : new Set())
  const ids = importCandidates(users, SALES, { granted }).map((u) => u.id)
  assert.deepEqual(ids, ['new', 'out'], 'sorted by email; pending offered; the rest are already here or cannot be')
})

test('the import list can be narrowed to another dashboard and searched', () => {
  const users = [
    { id: 'a', email: 'ann@x', name: 'Ann', status: 'active', spaces: [OPS] },
    { id: 'b', email: 'bob@x', name: 'Bob', status: 'active', spaces: [] },
  ]
  assert.deepEqual(importCandidates(users, SALES, { fromSpace: OPS }).map((u) => u.id), ['a'])
  assert.deepEqual(importCandidates(users, SALES, { query: 'BOB' }).map((u) => u.id), ['b'])
  assert.deepEqual(importCandidates(users, SALES, { query: 'nobody' }), [])
  assert.deepEqual(importCandidates(undefined, SALES), [])
})

// --- switching it on --------------------------------------------------------

test('switching it on places everybody where they can already go', () => {
  // Nothing is taken from anybody. The plan is the dashboards each person
  // can open today, written down.
  const users = [
    { id: 'u1' },
    { id: 'u2' },
    { id: 'placed', spaces: [OPS] },
    { id: 'boss', role: 'admin' },
  ]
  const map = grant(['u1', 'p_sales'], ['u1', 'p_main'], ['placed', 'p_sales'])
  const plan = backfillPlan(users, pages, map, accessId)
  assert.deepEqual(plan, [
    { uid: 'u1', spaces: [DEFAULT_SPACE, SALES].sort() },
    { uid: 'u2', spaces: [] },
  ])
})

test('switching it on never rewrites somebody already placed, nor an admin', () => {
  const plan = backfillPlan([{ id: 'x', spaces: [] }, { id: 'y', role: 'admin' }], pages, {}, accessId)
  assert.deepEqual(plan, [])
})

// --- what one dashboard may borrow from another -----------------------------

test('a dashboard sees its own spreadsheets and any lent to it', () => {
  const sources = [
    { id: 's_legacy' },
    { id: 's_sales', space: SALES },
    { id: 's_ops', space: OPS, sharedWith: [SALES] },
    { id: 's_ops2', space: OPS },
  ]
  assert.deepEqual(sourcesFor(sources, SALES).map((s) => s.id), ['s_sales', 's_ops'])
  assert.deepEqual(sourcesFor(sources, OPS).map((s) => s.id), ['s_ops', 's_ops2'])
  assert.deepEqual(sourcesFor(sources, DEFAULT_SPACE).map((s) => s.id), ['s_legacy'])
  assert.deepEqual(sourcesFor(undefined, SALES), [])
})

test('a lent spreadsheet is recognised as lent', () => {
  assert.equal(isBorrowedSource({ space: OPS, sharedWith: [SALES] }, SALES), true)
  assert.equal(isBorrowedSource({ space: OPS }, OPS), false)
  assert.equal(isBorrowedSource({}, DEFAULT_SPACE), false)
})

test('an existing dashboard keeps sharing named filters with all of them', () => {
  // A named filter that goes missing matches NOTHING. A dashboard that has
  // been using one defined elsewhere would empty, with no warning, the
  // moment this shipped -- so absent keeps meaning "everything".
  const spaces = [{ id: SALES, name: 'Sales' }]
  assert.equal(sharesAllFilters(spaces[0]), true)
  assert.deepEqual(filterPagesFor(pages, spaces, SALES), pages)
})

test('a dashboard kept to itself uses its own filters and the ones it borrows', () => {
  const own = [{ id: SALES, filtersFrom: [] }]
  assert.deepEqual(filterPagesFor(pages, own, SALES).map((p) => p.id), ['p_sales', 'p_sales2'])
  const borrowing = [{ id: SALES, filtersFrom: [OPS] }]
  assert.deepEqual(filterPagesFor(pages, borrowing, SALES).map((p) => p.id), ['p_sales', 'p_sales2', 'p_ops'])
  assert.equal(sharesAllFilters(own[0]), false)
})

test('a dashboard made from now on shares nothing until somebody says so', () => {
  const fresh = emptySpace('New one', 3)
  assert.deepEqual(fresh.filtersFrom, [])
  assert.equal(sharesAllFilters(fresh), false)
  assert.deepEqual(filterPagesFor(pages, [fresh], fresh.id), [], 'a new dashboard has no pages, so no filters')
})

// --- the wiring -------------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const src = (p) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('nobody can put themselves into a dashboard', () => {
  // `spaces` decides whose roster and whose Users list somebody is in, so
  // it is frozen against the person themselves exactly like `role`.
  const rules = read('firestore.rules')
  assert.ok(rules.includes("request.resource.data.get('spaces', null) ==\n            resource.data.get('spaces', null)"))
  assert.ok(rules.includes("!('spaces' in request.resource.data) &&"), 'and nobody signs up already inside one')
})

test('the switch lives in settings, where only admins write', () => {
  assert.equal(PEOPLE_DOC, 'people')
  const hook = src('src/hooks/useWorkspace.js')
  assert.ok(hook.includes("doc(db, 'settings', PEOPLE_DOC)"))
  assert.ok(hook.includes("perDashboard: settings?.perDashboard === true"), 'absent is off')
})

test('the Users panel opens on this dashboard and can show the whole directory', () => {
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes("const [view, setView] = useState('space')"))
  assert.ok(panel.includes('users.filter((u) => belongsTo(u, spaceId, grantedByUser[u.id]))'))
  assert.ok(panel.includes("const base = view === 'space' ? members : users"))
})

test('people are imported by ticking them, and importing grants nothing unless asked', () => {
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes('function ImportPeople('))
  assert.ok(panel.includes('importCandidates(users, spaceId, { granted: grantedOf, fromSpace, query })'))
  assert.ok(panel.includes('type="checkbox" checked={picked.includes(u.id)}'))
  assert.ok(panel.includes('if (grantPages) ids.forEach('), 'pages only when the box is ticked')
})

test('somebody never placed keeps their other dashboards when imported or removed', () => {
  // Writing a list of one would take them out of every dashboard they can
  // already open.
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes('withSpace([...(grantedByUser[uid] || [])], spaceId)'))
  assert.ok(panel.includes('withoutSpace([...(grantedByUser[uid] || [])], spaceId)'))
})

test('removing somebody from a dashboard takes its pages too', () => {
  // Otherwise they could still open it, and would reappear in the list.
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes("if (accessMap[accessId(uid, page.id)]?.canView) saveAccess(uid, page.id, { canView: false })"))
  assert.ok(panel.includes('{ spaces: arrayRemove(spaceId) }'))
})

test('granting a page puts the person in its dashboard, without racing itself', () => {
  // "Grant all" fires one write per page; a read-modify-write list would
  // let them overwrite each other.
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes('{ spaces: arrayUnion(spaceOf(page)) }'))
})

test('switching it on waits for every grant to be read', () => {
  // Worked out from a half-loaded list it would place people in nothing.
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes('disabled={!accessLoaded || !!accessError}'))
  assert.ok(panel.includes('backfillPlan(users, allPages, accessMap, accessId)'))
})

test('the chat roster and every chat follow the dashboard, names do not', () => {
  const hook = src('src/hooks/useMessages.js')
  assert.ok(hook.includes('people.filter((p) => inRoster(p, spaceId, perDashboard))'))
  assert.ok(hook.includes('allMessages.filter((m) => messageHere(m, spaceId))'))
  assert.ok(hook.includes('document.space = spaceId'), 'every message is stamped with where it was sent')
  assert.ok(!hook.includes('else document.space = spaceId'), 'not only broadcasts')
  // Everyone, so a name in an old conversation or on a call still resolves.
  assert.ok(hook.includes('const byId = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people])'))
})

test('a spreadsheet lent to a dashboard stays its owner', () => {
  const admin = src('src/pages/Admin.jsx')
  assert.ok(admin.includes('rest.space ? rest : stampSpace(rest, spaceId)'))
  // A card's draft never writes the sharing list, so a stale draft cannot
  // quietly un-share; sharing has its own write.
  assert.ok(admin.includes('delete rest.sharedWith'))
  assert.ok(admin.includes("setDoc(doc(db, 'dataSources', id), { sharedWith }, { merge: true })"))
  const panel = src('src/pages/admin/DataSourcesPanel.jsx')
  assert.ok(panel.includes('isBorrowedSource(source, spaceId)'))
  assert.ok(panel.includes('function BorrowedSource('), 'a borrower cannot edit the owner tab list')
})

test('going back to sharing every filter deletes the field rather than skipping it', () => {
  const panel = src('src/pages/admin/SpacesPanel.jsx')
  assert.ok(panel.includes('filtersFrom: deleteField()'))
})

test('each dashboard has its own chats', async () => {
  const { messageHere, messageSpace } = await import('./membership.js')
  const dm = { audience: 'people', to: ['u1', 'u2'], space: 'sp_sales' }
  assert.equal(messageHere(dm, 'sp_sales'), true)
  assert.equal(messageHere(dm, 'sp_ops'), false, 'the same two people, a different dashboard: a different chat')
  assert.equal(messageHere({ audience: 'all', space: 'sp_ops' }, 'sp_sales'), false)
  // Sent before messages carried a dashboard: the first dashboard's.
  assert.equal(messageSpace({ audience: 'people' }), 'main')
  assert.equal(messageHere({ audience: 'all' }, 'main'), true)
  assert.equal(messageHere({ audience: 'all', space: '' }, 'sp_ops'), false)
})
