import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { cleanGroup, grantPlan, groupsOf, inGroupFilter, membersOf, planSummary, revokePlan, sectionsByGroup, sortGroups } from './userGroups.js'

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const idOf = (uid, pageId) => `${uid}_${pageId}`
const users = [
  { id: 'a', name: 'Asha' },
  { id: 'b', name: 'Bala' },
  { id: 'c', name: 'Chetan' },
  { id: 'boss', name: 'Boss', role: 'admin' },
]
const sales = cleanGroup({ name: 'Sales', members: ['a', 'b', 'boss', 'gone'], pages: ['p1', 'p2'] }, 'g1')
const pune = cleanGroup({ name: 'Pune', members: ['b'], pages: ['p2', 'p3'] }, 'g2')
const groups = [sales, pune]

test('a stored group is cleaned: a name, a real colour, no duplicate or empty ids', () => {
  const g = cleanGroup({ name: '  ', color: 'red', members: ['a', 'a', '', 5], pages: null }, 'x')
  assert.equal(g.name, 'Untitled group')
  assert.match(g.color, /^#[0-9A-F]{6}$/i)
  assert.deepEqual(g.members, ['a'])
  assert.deepEqual(g.pages, [])
  assert.deepEqual(sortGroups([cleanGroup({ name: 'Zone 10' }), cleanGroup({ name: 'zone 2' })]).map((x) => x.name), ['zone 2', 'Zone 10'])
})

test('members are the people who still exist, and a person can be in several groups', () => {
  assert.deepEqual(membersOf(sales, users).map((u) => u.id), ['a', 'b', 'boss'])
  assert.deepEqual(groupsOf('b', groups).map((g) => g.id), ['g1', 'g2'])
  assert.deepEqual(groupsOf('c', groups), [])
})

test('the list narrows to a group, to nobody-in-a-group, or not at all', () => {
  assert.equal(inGroupFilter(users, groups, '').length, 4)
  assert.deepEqual(inGroupFilter(users, groups, 'g2').map((u) => u.id), ['b'])
  assert.deepEqual(inGroupFilter(users, groups, 'none').map((u) => u.id), ['c'])
  assert.deepEqual(inGroupFilter(users, groups, 'deleted'), [])
})

test('sections: one per group by name, people in two groups in both, the rest last', () => {
  const s = sectionsByGroup(users, groups)
  assert.deepEqual(s.map((x) => x.group?.name ?? null), ['Pune', 'Sales', null])
  assert.deepEqual(s[1].users.map((u) => u.id), ['a', 'b', 'boss'])
  assert.deepEqual(s[2].users.map((u) => u.id), ['c'])
  // A group whose members are all filtered out of the list is not drawn.
  assert.deepEqual(sectionsByGroup([users[2]], groups).map((x) => x.group), [null])
})

test('granting: only what is missing, never to an admin, and only for whom it is asked', () => {
  const accessMap = { a_p1: { canView: true }, b_p1: { canView: false } }
  const plan = grantPlan(sales, { users, accessMap, accessIdOf: idOf })
  assert.deepEqual(plan, [
    { uid: 'a', pageId: 'p2' },
    { uid: 'b', pageId: 'p1' },
    { uid: 'b', pageId: 'p2' },
  ])
  assert.deepEqual(grantPlan(sales, { users, accessMap, accessIdOf: idOf, only: ['a'] }), [{ uid: 'a', pageId: 'p2' }])
  assert.deepEqual(grantPlan(sales, { users, accessMap, accessIdOf: idOf, pageIds: ['p1'] }), [{ uid: 'b', pageId: 'p1' }])
  assert.equal(planSummary(plan), '2 people, 2 pages')
})

test('revoking keeps what another of their groups still opens, and what they cannot open anyway', () => {
  const accessMap = { a_p1: { canView: true }, a_p2: { canView: true }, b_p1: { canView: true }, b_p2: { canView: true }, boss_p1: { canView: true } }
  // Bala is also in Pune, which opens p2: leaving Sales takes only p1.
  const plan = revokePlan(sales, { uids: ['a', 'b', 'boss'], groups, users, accessMap, accessIdOf: idOf })
  assert.deepEqual(plan, [
    { uid: 'a', pageId: 'p1' },
    { uid: 'a', pageId: 'p2' },
    { uid: 'b', pageId: 'p1' },
  ])
  // Just one page off the group.
  assert.deepEqual(revokePlan(sales, { uids: ['a', 'b'], pageIds: ['p2'], groups, users, accessMap, accessIdOf: idOf }), [{ uid: 'a', pageId: 'p2' }])
})

test('groups are admin-only in the rules, and grant through the ordinary per-person writer', () => {
  const rules = read('firestore.rules')
  assert.match(rules, /match \/userGroups\/\{groupId\} \{\s*allow read, write: if isAdmin\(\);\s*\}/)
  const hook = read('src/hooks/useUserGroups.js')
  assert.ok(hook.includes("saveAccess(uid, pageId, { canView: true })"))
  assert.ok(hook.includes("saveAccess(uid, pageId, { canView: false })"))
  assert.ok(hook.includes('window.confirm('), 'taking pages away is asked first')
  // Never writes anything but canView into somebody's grant.
  assert.ok(!/saveAccess\([^)]*(hiddenWidgets|editable|downloadable|rowOps|scope)/.test(hook))
  const panel = read('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes('useUserGroups({ users, accessMap, accessIdOf: accessId, saveAccess, pages: allPages })'))
  assert.ok(panel.includes('<GroupStrip') && panel.includes('<GroupChips') && panel.includes('<GroupsManager'))
  assert.ok(panel.includes("label: 'Add to group…'"))
})
