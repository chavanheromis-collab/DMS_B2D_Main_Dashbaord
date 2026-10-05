// Each dashboard's usage is about its own people -- see peopleOfDashboard.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { grantedSpacesByUser, peopleOfDashboard } from './membership.js'
import { analyseUsage } from './usageInsights.js'

const pages = [
  { id: 'h1', name: 'HERO' },
  { id: 't1', name: 'TATA home', space: 'tata' },
]
const users = [
  { id: 'heroOnly', name: 'Hero DSE' },
  { id: 'tataOnly', name: 'Tata DSE' },
  { id: 'placedTata', name: 'Placed', spaces: ['tata'] },
  { id: 'adminAll', name: 'Old admin', role: 'admin' },
  { id: 'adminTata', name: 'Tata admin', role: 'admin', spaces: ['tata'] },
  { id: 'nobody', name: 'No access' },
]
const grants = grantedSpacesByUser(
  [
    { id: 'heroOnly_h1', canView: true },
    { id: 'tataOnly_t1', canView: true },
    { id: 'nobody_t1', canView: false },
  ],
  pages
)
const ids = (space) => peopleOfDashboard(users, space, (uid) => grants[uid]).map((u) => u.id)

test('a dashboard’s people: granted there, placed there, and the admins it is shared with', () => {
  assert.deepEqual(ids('main'), ['heroOnly', 'adminAll'])
  assert.deepEqual(ids('tata'), ['tataOnly', 'placedTata', 'adminAll', 'adminTata'])
  assert.equal(ids('main').includes('adminTata'), false, 'an admin placed only in TATA is not one of HERO’s')
  assert.equal(ids('tata').includes('nobody'), false, 'a switched-off grant is no way in')
})

test('the report counts only those people, and the admins shared with it', () => {
  const docs = [
    { uid: 'heroOnly', day: '2026-10-03', pages: { h1: { views: 2 } } },
    { uid: 'adminTata', day: '2026-10-03', admin: true, pages: { h1: { views: 9 } } },
    { uid: 'adminAll', day: '2026-10-03', admin: true, pages: { h1: { views: 1 } } },
  ]
  const people = peopleOfDashboard(users, 'main', (uid) => grants[uid])
  const r = analyseUsage(docs, { days: 7, today: '2026-10-03', pages: [pages[0]], people, includeAdmins: true })
  assert.equal(r.totals.views, 3, 'the TATA-only admin’s visits to HERO are not HERO’s usage')
  assert.deepEqual(r.people.map((p) => p.uid).sort(), ['adminAll', 'heroOnly'])
  const without = analyseUsage(docs, { days: 7, today: '2026-10-03', pages: [pages[0]], people })
  assert.equal(without.totals.views, 2)
  assert.equal(without.people.some((p) => p.uid === 'tataOnly'), false, 'TATA’s people are not HERO’s idle ones')
})

test('the panel is scoped to the open dashboard', () => {
  const panel = fs.readFileSync(new URL('../pages/admin/UsagePanel.jsx', import.meta.url), 'utf8')
  assert.ok(panel.includes('peopleOfDashboard(everybody, spaceId, (uid) => grantsBySpace[uid])'))
  assert.ok(panel.includes('(a.pageId ? pageIdSet.has(a.pageId) : memberIds.has(a.uid))'))
  const admin = fs.readFileSync(new URL('../pages/Admin.jsx', import.meta.url), 'utf8')
  assert.ok(admin.includes('spaceId={spaceId}'))
})
