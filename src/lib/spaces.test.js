import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  activeSpace,
  DEFAULT_SPACE,
  DEFAULT_SPACE_NAME,
  emptySpace,
  entranceDocId,
  inSpace,
  listSpaces,
  newSpaceId,
  pagesBySpace,
  spaceContents,
  shareLink,
  spaceForPage,
  spaceOf,
  opensChooser,
  pagesInSpaceFor,
  spacePageCounts,
  spacesForUser,
  stampSpace,
} from './spaces.js'

// ---------------------------------------------------------------------
// Which dashboard a document is in
// ---------------------------------------------------------------------

test('a document made before spaces existed is in the first dashboard', () => {
  // The whole migration, and it is this line: nothing already stored has
  // to be touched for it to keep working.
  assert.equal(spaceOf({ id: 'p1', name: 'Sales' }), DEFAULT_SPACE)
  assert.equal(spaceOf(undefined), DEFAULT_SPACE)
  assert.equal(spaceOf({}), DEFAULT_SPACE)
})

test('and so is one whose space is blank or nonsense', () => {
  // A half-written document must land somewhere real rather than in a
  // dashboard nobody can open.
  assert.equal(spaceOf({ space: '' }), DEFAULT_SPACE)
  assert.equal(spaceOf({ space: '   ' }), DEFAULT_SPACE)
  assert.equal(spaceOf({ space: 42 }), DEFAULT_SPACE)
  assert.equal(spaceOf({ space: null }), DEFAULT_SPACE)
})

test('a document that names its dashboard is in that one', () => {
  assert.equal(spaceOf({ space: 'sp_hero' }), 'sp_hero')
  assert.equal(spaceOf({ space: '  sp_hero  ' }), 'sp_hero', 'and stray spaces are not a different one')
})

const pages = [
  { id: 'a', name: 'Sales' },
  { id: 'b', name: 'Stock', space: 'sp_hero' },
  { id: 'c', name: 'Leads', space: 'sp_hero' },
  { id: 'd', name: 'Old', space: DEFAULT_SPACE },
]

test('a dashboard holds what names it, plus what predates the idea', () => {
  assert.deepEqual(inSpace(pages, DEFAULT_SPACE).map((p) => p.id), ['a', 'd'])
  assert.deepEqual(inSpace(pages, 'sp_hero').map((p) => p.id), ['b', 'c'])
})

test('asking for no dashboard means the first one', () => {
  assert.deepEqual(inSpace(pages, undefined).map((p) => p.id), ['a', 'd'])
})

test('a dashboard nobody has made holds nothing', () => {
  assert.deepEqual(inSpace(pages, 'sp_nothing'), [])
  assert.deepEqual(inSpace(undefined, 'sp_hero'), [])
})

test('a new document says which dashboard it is in, even the first', () => {
  // Blank means "made before spaces existed". A document that names its
  // dashboard can be moved to another by changing one field; one relying
  // on the fallback cannot.
  assert.deepEqual(stampSpace({ id: 'x' }, 'sp_hero'), { id: 'x', space: 'sp_hero' })
  assert.deepEqual(stampSpace({ id: 'x' }, undefined), { id: 'x', space: DEFAULT_SPACE })
  assert.deepEqual(stampSpace(null, 'sp_hero'), { space: 'sp_hero' })
})

test('stamping leaves the rest of the document alone', () => {
  assert.deepEqual(stampSpace({ id: 'x', name: 'Sales', widgets: [1] }, 'sp_hero'), {
    id: 'x',
    name: 'Sales',
    widgets: [1],
    space: 'sp_hero',
  })
})

// ---------------------------------------------------------------------
// The list of dashboards
// ---------------------------------------------------------------------

test('there is always a first dashboard, even before anybody makes one', () => {
  // It is not a stored document until somebody renames it. Without this an
  // account would report having no dashboards while plainly showing one.
  const out = listSpaces([])
  assert.equal(out.length, 1)
  assert.equal(out[0].id, DEFAULT_SPACE)
  assert.equal(out[0].name, DEFAULT_SPACE_NAME)
})

test('and once it has been named, the stored name is the one used', () => {
  const out = listSpaces([{ id: DEFAULT_SPACE, name: 'HERO', order: 0 }])
  assert.equal(out.length, 1, 'not two entries for the same dashboard')
  assert.equal(out[0].name, 'HERO')
})

test('dashboards come out in the order they were given', () => {
  const out = listSpaces([
    { id: 'sp_c', name: 'TATA', order: 2 },
    { id: 'sp_b', name: 'PREMIA', order: 1 },
  ])
  assert.deepEqual(out.map((s) => s.id), [DEFAULT_SPACE, 'sp_b', 'sp_c'])
})

test('the first one leads even when the others were ordered from zero', () => {
  // Its implicit order has to sort before a stored one, or adding a second
  // dashboard would silently push the existing one down the list.
  const out = listSpaces([{ id: 'sp_b', name: 'PREMIA', order: 0 }])
  assert.equal(out[0].id, DEFAULT_SPACE)
})

test('unordered dashboards fall back to their names', () => {
  const out = listSpaces([{ id: 'sp_z', name: 'Alpha' }, { id: 'sp_a', name: 'Zulu' }])
  assert.deepEqual(out.map((s) => s.name), [DEFAULT_SPACE_NAME, 'Alpha', 'Zulu'])
})

test('a half-written dashboard with no id is not a dashboard', () => {
  assert.deepEqual(listSpaces([{ name: 'Nameless' }, null]).map((s) => s.id), [DEFAULT_SPACE])
})

// ---------------------------------------------------------------------
// Who sees which
// ---------------------------------------------------------------------

const spaces = [
  { id: DEFAULT_SPACE, name: 'HERO', order: 0 },
  { id: 'sp_hero', name: 'PREMIA', order: 1 },
  { id: 'sp_empty', name: 'TATA', order: 2 },
]

test('an admin sees every dashboard, including the empty one', () => {
  // An empty dashboard is one an admin is still building.
  assert.deepEqual(spacesForUser(spaces, pages, {}, true).map((s) => s.id), [
    DEFAULT_SPACE,
    'sp_hero',
    'sp_empty',
  ])
})

test('a reader sees the dashboards holding a page they were granted', () => {
  // A space is discovered through its pages and never granted separately,
  // so there is one grant model rather than two that can disagree.
  const access = { b: { canView: true } }
  assert.deepEqual(spacesForUser(spaces, pages, access, false).map((s) => s.id), ['sp_hero'])
})

test('and both, when they have a page in each', () => {
  const access = { a: { canView: true }, c: { canView: true } }
  assert.deepEqual(spacesForUser(spaces, pages, access, false).map((s) => s.id), [
    DEFAULT_SPACE,
    'sp_hero',
  ])
})

test('a reader granted nothing sees no dashboard at all', () => {
  assert.deepEqual(spacesForUser(spaces, pages, {}, false), [])
})

// --- what the menu says about each name ----------------------------------
// Two dashboards named for the same business are told apart by what is in
// them, so the switcher counts the pages behind each. Counted by the SAME
// rule that decides which dashboards are offered, or the list and the
// numbers could disagree about the same grant.

test('an admin is told how many pages are in each dashboard', () => {
  assert.deepEqual(spacePageCounts(pages, {}, true), { [DEFAULT_SPACE]: 2, sp_hero: 2 })
})

test('a reader is counted their own pages, not the dashboard’s', () => {
  const access = { a: { canView: true }, b: { canView: true }, c: { canView: true } }
  assert.deepEqual(spacePageCounts(pages, access, false), { [DEFAULT_SPACE]: 1, sp_hero: 2 })
})

test('a dashboard they can open nothing in is not counted at all', () => {
  // Rather than counted as zero: the menu leaves the number off where
  // there is nothing to say, and never claims a dashboard is empty.
  const access = { b: { canView: true } }
  assert.deepEqual(spacePageCounts(pages, access, false), { sp_hero: 1 })
  assert.deepEqual(spacePageCounts(pages, {}, false), {})
})

test('the count agrees with the list it sits in', () => {
  // The failure worth guarding: a name offered with a number that came
  // from a different question.
  const access = { a: { canView: true }, c: { canView: true } }
  const offered = spacesForUser(spaces, pages, access, false).map((s) => s.id)
  const counted = Object.keys(spacePageCounts(pages, access, false))
  assert.deepEqual(counted.sort(), offered.sort())
})

test('nothing to count is an empty answer, not a crash', () => {
  assert.deepEqual(spacePageCounts(undefined, undefined, false), {})
  assert.deepEqual(spacePageCounts([null, undefined], {}, true), {})
})

// --- the pages of a dashboard you are not in yet -------------------------
// What lets a switch land on a page instead of on nothing. Without it the
// URL still names a page of the dashboard being left, and the gap between
// arriving and being redirected is a blank canvas.

test('the pages of another dashboard, as this person may see them', () => {
  const access = { b: { canView: true } }
  assert.deepEqual(pagesInSpaceFor(pages, access, false, 'sp_hero').map((p) => p.id), ['b'])
  // `c` is in that dashboard too, and not theirs.
  assert.deepEqual(pagesInSpaceFor(pages, access, false, DEFAULT_SPACE), [])
})

test('an admin sees all of them, there as everywhere else', () => {
  assert.deepEqual(pagesInSpaceFor(pages, {}, true, 'sp_hero').map((p) => p.id), ['b', 'c'])
  assert.deepEqual(pagesInSpaceFor(pages, {}, true, DEFAULT_SPACE).map((p) => p.id), ['a', 'd'])
})

test('a dashboard with nothing in it is an empty list, not a missing one', () => {
  // An admin is still building it -- the canvas says so rather than the
  // switch refusing to happen.
  assert.deepEqual(pagesInSpaceFor(pages, {}, true, 'sp_empty'), [])
  assert.deepEqual(pagesInSpaceFor(undefined, {}, true, 'sp_hero'), [])
})

test('it agrees with the count beside the name in the menu', () => {
  const access = { a: { canView: true }, b: { canView: true }, c: { canView: true } }
  const counts = spacePageCounts(pages, access, false)
  for (const id of Object.keys(counts)) {
    assert.equal(pagesInSpaceFor(pages, access, false, id).length, counts[id], id)
  }
})

test('a grant that is not a view is not a way in', () => {
  // `canView: false` is a row in the access collection, not permission.
  const access = { b: { canView: false, canExport: true } }
  assert.deepEqual(spacesForUser(spaces, pages, access, false), [])
})

test('a granted page in a dashboard nobody made still opens it', () => {
  // Pages are the source of truth; a space document is just its name.
  const orphan = [{ id: 'z', space: 'sp_ghost' }]
  const out = spacesForUser([{ id: 'sp_ghost', name: 'Ghost' }], orphan, { z: { canView: true } }, false)
  assert.deepEqual(out.map((s) => s.id), ['sp_ghost'])
})

// ---------------------------------------------------------------------
// Which one to open
// ---------------------------------------------------------------------

const allowed = [{ id: DEFAULT_SPACE }, { id: 'sp_hero' }]

test('the dashboard somebody was last in is the one they get back', () => {
  assert.equal(activeSpace('sp_hero', allowed), 'sp_hero')
})

test('one they can no longer open falls back to one they can', () => {
  // Access withdrawn, or the dashboard deleted. The alternative is an empty
  // screen that looks exactly like the data having gone.
  assert.equal(activeSpace('sp_gone', allowed), DEFAULT_SPACE)
  assert.equal(activeSpace(undefined, allowed), DEFAULT_SPACE)
})

test('and somebody allowed nothing still gets a real answer', () => {
  assert.equal(activeSpace('sp_hero', []), DEFAULT_SPACE)
})

// ---------------------------------------------------------------------
// Where a dashboard's own entrance lives
// ---------------------------------------------------------------------

test('the first dashboard keeps the entrance document that is already there', () => {
  // Anything else would mean the existing login screen quietly reverting to
  // the built-in one the day this shipped.
  assert.equal(entranceDocId(DEFAULT_SPACE), 'entrance')
  assert.equal(entranceDocId(undefined), 'entrance')
})

test('and every other dashboard gets one of its own', () => {
  assert.equal(entranceDocId('sp_hero'), 'entrance_sp_hero')
  assert.notEqual(entranceDocId('sp_hero'), entranceDocId('sp_other'))
})

// ---------------------------------------------------------------------
// Making and unmaking one
// ---------------------------------------------------------------------

test('a new dashboard has an id of its own shape', () => {
  const a = newSpaceId()
  assert.match(a, /^sp_[a-z0-9]+$/)
  assert.notEqual(a, newSpaceId())
})

test('a blank dashboard is ready to be named', () => {
  const s = emptySpace('PREMIA', 3)
  assert.equal(s.name, 'PREMIA')
  assert.equal(s.order, 3)
  assert.match(s.id, /^sp_/)
})

test('deleting one says what it would take with it', () => {
  // "Delete dashboard?" and "Delete 2 pages?" are different questions, and
  // only the second one is true.
  const sources = [{ id: 's1' }, { id: 's2', space: 'sp_hero' }]
  assert.deepEqual(spaceContents('sp_hero', pages, sources), { pages: 2, sources: 1 })
  assert.deepEqual(spaceContents(DEFAULT_SPACE, pages, sources), { pages: 2, sources: 1 })
  assert.deepEqual(spaceContents('sp_empty', pages, sources), { pages: 0, sources: 0 })
})

// ---------------------------------------------------------------------
// A link that lands in the right dashboard
// ---------------------------------------------------------------------

test('a link to a page is a link to the dashboard that page is in', () => {
  // Somebody with two dashboards, sent a link to a page in one of them,
  // must not open it with the other one's sidebar.
  assert.equal(spaceForPage(pages, 'b'), 'sp_hero')
  assert.equal(spaceForPage(pages, 'a'), DEFAULT_SPACE)
})

test('a link naming no page has no opinion about the dashboard', () => {
  // An opinion is the only thing worth overriding somebody's own last
  // choice with.
  assert.equal(spaceForPage(pages, undefined), null)
  assert.equal(spaceForPage(pages, ''), null)
})

test('nor does one naming a page this account does not have', () => {
  assert.equal(spaceForPage(pages, 'pg_deleted'), null)
  assert.equal(spaceForPage([], 'a'), null)
  assert.equal(spaceForPage(undefined, 'a'), null)
})

test('a dashboard has a link of its own, which no page can take with it', () => {
  // A page link dies when that page is renamed away or deleted; this one
  // names the dashboard and lands on whatever its first page is that day.
  assert.equal(shareLink('https://example.app', 'sp_hero'), 'https://example.app/s/sp_hero')
  assert.equal(shareLink('https://example.app', DEFAULT_SPACE), 'https://example.app/s/main')
})

test('and it survives an origin with a trailing slash', () => {
  assert.equal(shareLink('https://example.app/', 'sp_hero'), 'https://example.app/s/sp_hero')
  assert.equal(shareLink('https://example.app///', 'sp_hero'), 'https://example.app/s/sp_hero')
})

test('a link asked for with no dashboard is a link to the first', () => {
  assert.equal(shareLink('https://example.app', undefined), 'https://example.app/s/main')
})

// ---------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const src = (p) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the workspace narrows to one dashboard, without a query', () => {
  // Everything stored before dashboards existed carries no space at all,
  // and a `where` clause would return none of it.
  const hook = src('src/hooks/useWorkspace.js')
  // Its own sources and any lent to it -- see `sourcesFor`.
  assert.ok(hook.includes('sourcesFor(sources, spaceId)'))
  assert.ok(hook.includes('sortPages(inSpace(pages, spaceId))'))
  assert.ok(!hook.includes('where('), 'no query filter, which legacy documents would fail')
})

test('...and still hands back every page, for deciding which dashboards to offer', () => {
  const hook = src('src/hooks/useWorkspace.js')
  assert.ok(hook.includes('allPages: pages'))
  const dash = src('src/pages/Dashboard.jsx')
  // `viewerUid` is the person themselves -- or, for an admin using "view as", whoever they are viewing as.
  assert.ok(dash.includes('useMyAccess(viewerUid, allPages.map((p) => p.id))'))
  assert.ok(dash.includes('spacesForUser(spaces, allPages, accessByPage, isAdmin)'))
})

test('each dashboard reads its own entrance', () => {
  const hook = src('src/hooks/useWorkspace.js')
  assert.ok(hook.includes("doc(db, 'settings', entranceDocId(spaceId))"))
  const panel = src('src/pages/admin/EntrancePanel.jsx')
  // The editor takes the document as a prop now -- one form edits a
  // dashboard's entrance and the account's way in -- and defaults to
  // whichever dashboard is open.
  assert.ok(panel.includes('const settingsDoc = docId || entranceDocId(spaceId)'))
  assert.ok(panel.includes("doc(db, 'settings', settingsDoc)"))
  assert.ok(panel.includes('[settingsDoc]'), 'and re-reads when the document changes')
})

test('a new page or sheet belongs to the dashboard it was made in', () => {
  // Without this every new page lands in the first dashboard, whichever
  // one you were looking at.
  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(dash.includes("stampSpace({ ...emptyPage(), id, name: 'New page' }, spaceId)"))
  const admin = src('src/pages/Admin.jsx')
  // Only a source with no dashboard yet is stamped: one lent by another
  // dashboard keeps its owner, or saving it here would move it here.
  assert.ok(admin.includes('rest.space ? rest : stampSpace(rest, spaceId)'))
  assert.ok(admin.includes('stampSpace({ ...next, id }, spaceId)'))
})

test('the admin panel administers one dashboard at a time', () => {
  const admin = src('src/pages/Admin.jsx')
  assert.ok(admin.includes('sourcesFor(allSources, spaceId)'))
  assert.ok(admin.includes('inSpace(allPages, spaceId)'))
})

test('there is ONE place a dashboard is chosen, and the sidebar is not it', () => {
  // The sidebar's dropdown was a second, smaller copy of the tiles: every
  // change to how a dashboard presents itself had to be made twice, and
  // the cramped copy was the one people actually used. It is gone, not
  // hidden -- along with the <select> it had already replaced.
  const bar = src('src/components/Sidebar.jsx')
  assert.ok(bar.includes('<SpaceButton'))
  assert.equal(/<select/.test(bar), false, 'the original picker is still gone')
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/SpaceMenu.jsx')), false)
  const button = src('src/components/SpaceButton.jsx')
  assert.equal(/createPortal/.test(button), false, 'and no menu grew back in its place')
})

test('the dashboard you are in is the door out to the rest', () => {
  // The name at the top was already saying where you are and doing nothing
  // else. Pressing it goes to the tiles -- WITH the threshold, because
  // going back out to pick a dashboard is arriving, and tiles appearing
  // instantly under a sidebar that is still there read as a stuck menu.
  const button = src('src/components/SpaceButton.jsx')
  assert.ok(button.includes("navigate('/dashboards', { state: { intro: true } })"))
  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(dash.includes('spaces={allowedSpaces}'), 'and it knows only what this person may open')
})

test('a choice of one is not a choice, so it is not a button either', () => {
  // The tiles would take one look at a single grant and send them straight
  // back, so a button there would visibly do nothing.
  const button = src('src/components/SpaceButton.jsx')
  assert.ok(button.includes('const choosable = spaces.length > 1'))
  assert.ok(button.includes('if (!choosable) {'))
  assert.ok(button.includes('{tile}'), 'the name and mark still show -- they say where you are')
})

test('the way out is reachable from the icon rail, where the old picker vanished', () => {
  // Picking a page collapses the sidebar on purpose, which is exactly when
  // somebody next wants to leave for another dashboard -- so `collapsed`
  // shrinks the button to the logo tile rather than removing it.
  const button = src('src/components/SpaceButton.jsx')
  assert.ok(button.includes('collapsed ? \'rounded-lg transition-transform hover:scale-105\''))
  assert.ok(button.includes('{!collapsed && ('), 'the name is what goes, not the button')
  const bar = src('src/components/Sidebar.jsx')
  assert.ok(bar.includes('collapsed={collapsed}'))
})

test('nothing is left behind wiring a switcher that is gone', () => {
  // The menu had to choose the space AND the page in one gesture or the
  // canvas flickered through an empty state. The tiles already do both, so
  // the counts, the callback and the props that fed it all go with it --
  // dead plumbing is the next person's wrong turn.
  for (const file of ['src/pages/Dashboard.jsx', 'src/components/AppShell.jsx', 'src/components/Sidebar.jsx']) {
    const body = src(file)
    assert.equal(/goToSpace|spaceCounts/.test(body), false, file)
  }
  // The lib functions stay: the tiles count pages too.
  assert.ok(src('src/pages/SpacesHome.jsx').includes('spacePageCounts(allPages, accessByPage, isAdmin)'))
})

test('a dashboard nobody can open is not the one they land in', () => {
  const dash = src('src/pages/Dashboard.jsx')
  // Outside "view as" the dashboards to choose from ARE the allowed ones;
  // while viewing, the admin's own (see viewAsDashboard.test.js).
  assert.ok(dash.includes('(viewing ? spacesForUser(spaces, allPages, null, realAdmin) : allowedSpaces)'))
  assert.ok(dash.includes('const next = activeSpace(asked, choosableSpaces)'))
  // Skipped while grants are still arriving, or everybody is bounced to
  // the first dashboard for a moment on every load.
  assert.ok(dash.includes('if (choosableSpaces.length === 0) return'))
})

test('the rules let an approved user read the names, and only an admin write them', () => {
  const rules = read('firestore.rules')
  const block = rules.slice(rules.indexOf('match /spaces/{spaceId}'))
  assert.ok(block.slice(0, 160).includes('allow read: if isApproved()'))
  assert.ok(block.slice(0, 160).includes('allow write: if isAdmin()'))
})

test('there is no second permission model for a dashboard', () => {
  // Which dashboards a person may open is decided by their page grants.
  // A separate grant would be two models for one question, and they would
  // come to disagree.
  const lib = read('src/lib/spaces.js')
  assert.ok(lib.includes('canViewPage(accessByPage?.[page.id], false)'))
  const rules = read('firestore.rules')
  assert.ok(!rules.includes('spaceAccess'), 'no parallel grant collection')
})

test('a page link opens the dashboard that page is in, over what was remembered', () => {
  // A link is somebody being SENT somewhere, and being sent somewhere beats
  // having been somewhere.
  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(dash.includes('const urlSpace = useMemo(() => spaceForPage(allPages, pageId), [allPages, pageId])'))
  assert.ok(
    dash.includes(
      'const asked = urlSpace && choosableSpaces.some((sp) => sp.id === urlSpace) ? urlSpace : spaceId'
    )
  )
})

test('...but a link to a dashboard they cannot open is not a way in', () => {
  // The link says which dashboard is being asked for, never who may see it.
  const dash = src('src/pages/Dashboard.jsx')
  // Outside "view as" the dashboards to choose from ARE the allowed ones;
  // while viewing, the admin's own (see viewAsDashboard.test.js).
  assert.ok(dash.includes('(viewing ? spacesForUser(spaces, allPages, null, realAdmin) : allowedSpaces)'))
  assert.ok(dash.includes('const next = activeSpace(asked, choosableSpaces)'))
  const app = src('src/App.jsx')
  assert.ok(app.includes('<ProtectedRoute> <SpaceLink /> </ProtectedRoute>'))
})

test('a dashboard has a route of its own', () => {
  const app = src('src/App.jsx')
  assert.ok(app.includes('path="/s/:space"'))
  assert.ok(app.includes('if (space) chooseSpace(space)'))
  // `/` already lands on the first page of whichever dashboard is open, so
  // the redirect still needs to know nothing about pages or grants -- it
  // only says WHICH dashboard was asked for, so the chooser at the root
  // does not ask a question this link has already answered.
  assert.ok(app.includes('return <Navigate to="/" replace state={{ space }} />'))
  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(dash.includes('const fromLink = Boolean(useLocation().state?.space)'))
  assert.ok(dash.includes('if (!pageId && !fromLink && allowedSpaces.length > 1)'))
})

test('the app opens on the tiles only when there is a choice to make', () => {
  // One dashboard never asks: a chooser offering a single answer is a
  // screen to get past, and that is the common case.
  const app = src('src/App.jsx')
  assert.ok(app.includes('path="/dashboards"'))
  assert.ok(app.includes('<SpacesHome />'))

  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('if (settling || allowed.length !== 1) return'), 'one dashboard is opened, not offered')
  assert.ok(home.includes('spacesForUser(spaces, allPages, accessByPage, isAdmin)'), 'and only what they may open')

  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(dash.includes("navigate('/dashboards', { replace: true })"))
})

// --- which arrivals ask the question -------------------------------------
// Asked once per page LOAD, which is what makes it "every refresh" rather
// than a wall across every click.

test('opening the app at the root asks, however it was reached', () => {
  assert.equal(opensChooser('/', 'navigate'), true)
  assert.equal(opensChooser('/', 'reload'), true)
  assert.equal(opensChooser('/', 'back_forward'), true)
  assert.equal(opensChooser(undefined, ''), true, 'and nowhere in particular is the root')
})

test('refreshing a dashboard page asks again -- a refresh is starting the app', () => {
  assert.equal(opensChooser('/d/pg_sales', 'reload'), true)
})

test('but a link to a page is not a question', () => {
  // A link that dropped people on a chooser instead of what it pointed at
  // would not be a link.
  assert.equal(opensChooser('/d/pg_sales', 'navigate'), false)
  assert.equal(opensChooser('/s/sp_hero', 'navigate'), false)
  assert.equal(opensChooser('/s/sp_hero', 'reload'), false, 'a shared dashboard link names one already')
})

test('nor is the back button, the admin panel or the way in', () => {
  assert.equal(opensChooser('/d/pg_sales', 'back_forward'), false)
  assert.equal(opensChooser('/admin', 'reload'), false, 'refreshing the panel stays in the panel')
  assert.equal(opensChooser('/login', 'reload'), false)
  assert.equal(opensChooser('/pending', 'reload'), false)
  assert.equal(opensChooser('/dashboards', 'reload'), false, 'already there')
})

test('a browser that will not say how it loaded is treated as a link', () => {
  // Guessing "reload" would break exactly the links this protects.
  assert.equal(opensChooser('/d/pg_sales', ''), false)
  assert.equal(opensChooser('/d/pg_sales', undefined), false)
})

test('the question is asked once per load, not on every route change', () => {
  // Otherwise picking a dashboard would bounce straight back to the tiles.
  const app = src('src/App.jsx')
  assert.ok(app.includes('let chooserDecided = false'))
  assert.ok(app.includes('if (chooserDecided) return'))
  assert.ok(app.includes('chooserDecided = true'))
  assert.ok(app.includes('<ChooserOnEntry />'))
  assert.ok(app.includes('opensChooser(pathname, navigationType(), freshArrival())'))
})

test('a reader with one dashboard keeps their place across a refresh', () => {
  // They never see the chooser, so being moved to its first page would be
  // losing their place for a screen they never saw.
  const app = src('src/App.jsx')
  assert.ok(app.includes("navigate('/dashboards', { replace: true, state: { from: pathname } })"))
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('const nav = useLocation().state'))
  assert.ok(home.includes('const cameFrom = nav?.from'))
  assert.ok(home.includes("if (back.startsWith('/d/')) {"))
})

// --- the order of the two moments ----------------------------------------
// An entrance belongs to ONE dashboard -- its brand, its theme, its
// announcements -- so it cannot play before somebody has said which one
// they are opening. The chooser comes first and the entrance follows it,
// wearing whatever was picked.

test('the entrance waits while a dashboard is being chosen', () => {
  const splash = src('src/components/SplashScreen.jsx')
  assert.ok(splash.includes('export function useSplash(hold = false, replay = null) {'))
  assert.ok(splash.includes('return !dismissedThisLoad && !hold'), 'held on the first render, not a frame later')
  // ...and plays the moment the answer is in -- never while held.
  assert.ok(splash.includes('if (hold || prefersReducedMotion()) return'))
  assert.ok(splash.includes('setShow(true)'))
})

test('picking a dashboard plays its entrance, even after one already played this load', () => {
  // The bug: the entrance was once per LOAD, so after a quick refresh (which
  // opens straight into a dashboard and plays its entrance) or a trip back
  // to the tiles from the sidebar, picking a dashboard played nothing until
  // the next refresh. Picking is arriving; moving between pages is not.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("navigate(`/d/${first.id}`, { replace: true, state: { entrance: true } })"))
  const splash = src('src/components/SplashScreen.jsx')
  assert.ok(splash.includes('const asked = replay !== null && !replayed.has(replay)'))
  assert.ok(splash.includes('if (dismissedThisLoad && !asked) return'))
  // Once per arrival: Back onto the same history entry does not replay it.
  assert.ok(splash.includes('if (asked) replayed.add(replay)'))
})

test('the root is a waypoint, and never paints a dashboard nobody asked for', () => {
  // What made signing in look wrong: `/` names no page, but it drew the
  // whole shell -- sidebar, header, "Loading workspace…" -- while the
  // effect read the workspace and sent somebody on. The page then landed
  // under it and only THEN did the entrance drop over the top of a
  // dashboard that was already on screen: an entrance to a room somebody
  // is standing in.
  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(
    dash.includes('if (!pageId && (wsLoading || visiblePages.length > 0 || allowedSpaces.length > 1)) {')
  )
  assert.ok(dash.includes('return <Booting label="Opening your dashboard" />'))
  assert.ok(dash.includes("import Booting, { CanvasSkeleton } from '../components/Booting.jsx'"))
})

test('but signed in with nowhere to go is a destination, not a wait', () => {
  // A boot screen that never ends is a worse answer than an honest empty
  // one, so the three conditions are all about having somewhere to send
  // them: still reading, a page to open, or a dashboard to choose.
  const dash = src('src/pages/Dashboard.jsx')
  const at = dash.indexOf('if (!pageId && (wsLoading')
  const guard = dash.slice(at, at + 120)
  assert.ok(guard.includes('visiblePages.length > 0'))
  assert.ok(guard.includes('allowedSpaces.length > 1'))
  // And a URL that names a page is never a waypoint, however stale it is.
  assert.ok(guard.includes('!pageId &&'))
})

test('the entrance plays when a dashboard is open, and at no other time', () => {
  // Stated as what it IS rather than as a list of the places it is not.
  // The list was wrong twice -- see the two tests below, which are the
  // bugs it let through.
  const app = src('src/App.jsx')
  assert.ok(app.includes("const inDashboard = pathname.startsWith('/d/') || pathname.startsWith('/admin')"))
  assert.ok(app.includes("const splash = useSplash(!inDashboard, navState?.entrance === true ? navKey : null)"))
})

test('it never plays over the sign-in screen', () => {
  // It did: held at the root, released the moment the redirect to /login
  // landed -- so the form painted, the last-remembered dashboard's
  // entrance covered it, and it lifted back to the form. To a first-time
  // visitor that is somebody else's brand over a login box.
  const app = src('src/App.jsx')
  const at = app.indexOf('const inDashboard =')
  const rule = app.slice(at, at + 160)
  assert.equal(/\/login/.test(rule), false, '/login is not a dashboard')
  assert.equal(/\/pending/.test(rule), false, 'nor is the pending screen')
})

test('nor over the chooser, on top of the threshold', () => {
  // It did: signing in lands on `/`, which is not the chooser yet, so the
  // entrance started -- and a hold can only ever start it, never take it
  // back, so it was still up when the tiles arrived underneath.
  const app = src('src/App.jsx')
  const at = app.indexOf('const inDashboard =')
  assert.equal(/\/dashboards/.test(app.slice(at, at + 160)), false, 'the chooser is not a dashboard')
  // `/` is not one either: it is where sign-in lands and where the canvas
  // decides what to do next.
  assert.equal(/pathname === '\/'/.test(app.slice(at, at + 160)), false)
})

test('a shared dashboard link plays the dashboard it names, not the last one', () => {
  // /s/<dashboard> is not a dashboard page, so nothing plays there. By the
  // time SpaceLink has switched and the canvas has landed on /d/<page>,
  // `spaceId` is the one that was asked for.
  const app = src('src/App.jsx')
  const at = app.indexOf('const inDashboard =')
  assert.equal(/\/s\//.test(app.slice(at, at + 160)), false)
  assert.ok(app.includes('<Navigate to="/" replace state={{ space }} />'))
})

test('the entrance that plays is the chosen dashboard’s own', () => {
  // It reads the space the switcher just set, so picking PREMIA opens
  // PREMIA's entrance rather than whichever was open last.
  const app = src('src/App.jsx')
  assert.ok(app.includes('const entrance = useEntrance(spaceId)'))
  assert.ok(app.includes('<SplashScreen onDone={splash.dismiss} entrance={entrance} />'))
})

test('the threshold plays once per load, and only where there is a choice', () => {
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('let playedThisLoad = false'))
  // Set on DISMISSAL, not on mount -- StrictMode mounts twice in
  // development and a flag set at mount would never let it play.
  assert.ok(intro.includes('const done = useCallback(() => { playedThisLoad = true'))
  assert.ok(intro.includes('!prefersReducedMotion() && (asked || (arriving && !playedThisLoad))'))

  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(
    home.includes('if (settling || allowed.length === 1) return <Ground accent={accent} />'),
    'no threshold for one'
  )
  assert.ok(
    home.includes('{introShowing && homeIsOn(home) && ('),
    'and not at all when an admin turned it off'
  )
})

test('the threshold is escapable three ways, like the entrance it precedes', () => {
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('const timer = setTimeout(finish, homeHold(home))'), 'the timer, as long as the admin set')
  assert.ok(intro.includes("window.addEventListener('keydown', onKey)"), 'any key')
  assert.ok(intro.includes('onClick={finish}'), 'a click')
  // One guarded exit for all three, so a click landing with the timer
  // cannot fire the lift twice.
  assert.ok(intro.includes('if (doneRef.current) return'))
})

test('somebody who asked for less movement gets the room and none of the theatre', () => {
  const css = read('src/index.css').replace(/\s+/g, ' ')
  const at = css.indexOf('.vault-orb, .vault-rule, .vault-word, .vault-sheen, .vault-fade, .vault-lift, .tile-rise { animation: none; }')
  assert.ok(at !== -1, 'every animation in the threshold is switched off')
  assert.ok(css.slice(0, at).includes('@media (prefers-reduced-motion: reduce)'))
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('!prefersReducedMotion()'), 'and it does not play at all')
})

test('a tile for a dashboard with nothing in it still opens it', () => {
  // Marked as chosen, or the root would send them straight back to the
  // tiles and the click would look like it did nothing.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("navigate('/', { replace: true, state: { space: id } })"))
})

test('nothing is decided until the grants have landed', () => {
  // Deciding early bounces somebody with three dashboards into the first
  // one for a moment before the other two arrive.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('const settling = loading || spacesLoading || !accessLoaded'))
  const dash = src('src/pages/Dashboard.jsx')
  assert.ok(dash.includes('if (wsLoading || page) return'))
})

test('switching dashboards lands on a page of it, rather than on none', () => {
  // The flicker: the URL still named a page of the dashboard being left,
  // so for a render or two there was no page at all and the canvas drew
  // its empty state. Whoever switches has to choose the space and the page
  // together -- which is now only the tiles, since the sidebar's menu that
  // was the other caller is gone.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('pagesInSpaceFor(allPages, accessByPage, isAdmin, id)'))
  assert.ok(home.includes('chooseSpace('))
})

test('and the admin panel hands that link over', () => {
  const panel = src('src/pages/admin/SpacesPanel.jsx')
  assert.ok(panel.includes('shareLink(window.location.origin, space.id)'))
  // A browser that refuses the clipboard still has to give the link up.
  assert.ok(panel.includes("window.prompt('Copy this link', link)"))
})

// ---------------------------------------------------------------------
// Every dashboard at once, for the access panel
// ---------------------------------------------------------------------
// The sidebar shows ONE dashboard because navigating means being in one.
// Users & access is the opposite job: a person's rights run across all of
// them, so the same structure is unrolled rather than switched between.

const SPACES = [
  { id: DEFAULT_SPACE, name: 'Main dashboard', order: 0 },
  { id: 'sp_b2d', name: 'DMS B2D Report', order: 1 },
]

const PAGES = [
  { id: 'p1', name: 'Overview' },
  { id: 'p2', name: 'Sales', space: 'sp_b2d' },
  { id: 'p3', name: 'Service', space: 'sp_b2d' },
]

test('each dashboard comes back with the pages inside it', () => {
  const out = pagesBySpace(SPACES, PAGES)
  assert.deepEqual(
    out.map((s) => [s.name, s.pages.map((p) => p.id)]),
    [
      ['Main dashboard', ['p1']],
      ['DMS B2D Report', ['p2', 'p3']],
    ]
  )
})

test('a page that names no dashboard is in the default one', () => {
  // Which is what every page said before dashboards existed, so nothing
  // has to be migrated for this panel to show them.
  assert.equal(pagesBySpace(SPACES, [{ id: 'p1' }])[0].id, DEFAULT_SPACE)
})

test('the dashboards come in the order the switcher offers them', () => {
  const reversed = [
    { id: 'sp_b2d', name: 'DMS B2D Report', order: 1 },
    { id: DEFAULT_SPACE, name: 'Main dashboard', order: 0 },
  ]
  assert.deepEqual(
    pagesBySpace(reversed, PAGES).map((s) => s.id),
    listSpaces(reversed).map((s) => s.id)
  )
})

test('a dashboard with no pages is left out', () => {
  // There is nothing to grant in it, and a heading over nothing is a
  // section somebody opens once and never again.
  const out = pagesBySpace([...SPACES, { id: 'sp_empty', name: 'Empty', order: 2 }], PAGES)
  assert.equal(out.some((s) => s.id === 'sp_empty'), false)
})

test('a page whose dashboard has been deleted is still shown, and marked', () => {
  // It still exists and somebody still has to be able to grant it. Silently
  // hiding a page is how a grant becomes impossible to make.
  const out = pagesBySpace(SPACES, [...PAGES, { id: 'p9', name: 'Orphan', space: 'sp_gone' }])
  const orphan = out.find((s) => s.id === 'sp_gone')
  assert.ok(orphan, 'the page is not dropped')
  assert.equal(orphan.missing, true)
  assert.deepEqual(orphan.pages.map((p) => p.id), ['p9'])
})

test('the pages keep whatever order they arrived in', () => {
  // Ordering is somebody else's job -- see lib/pageOrder.js -- and this
  // deciding it again is the bug groupPages already had once.
  const jumbled = [
    { id: 'c', space: 'sp_b2d' },
    { id: 'a', space: 'sp_b2d' },
    { id: 'b', space: 'sp_b2d' },
  ]
  assert.deepEqual(pagesBySpace(SPACES, jumbled)[0].pages.map((p) => p.id), ['c', 'a', 'b'])
})

test('nothing at all is no dashboards, not one empty one', () => {
  assert.deepEqual(pagesBySpace(SPACES, []), [])
  assert.deepEqual(pagesBySpace([], []), [])
})

test('the access panel can still see every page on the account', () => {
  // A panel that could only show the dashboard an admin happened to have
  // open would hide every grant that mattered on the others. It now opens
  // on that dashboard's people -- the job done most -- and "All people"
  // is the same panel over every page, so nothing is out of reach.
  const admin = src('src/pages/Admin.jsx')
  assert.ok(admin.includes('<UsersPanel pages={pages} allPages={allPages}'))
  const panel = src('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes("const pages = view === 'space' ? spacePages : allPages"))
  assert.ok(panel.includes("{ value: 'all', label: 'All people', n: users.length }"))
})
