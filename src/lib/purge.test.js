import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { describePlan, spacePurgePlan, userPurgePlan } from './purge.js'
import { DEFAULT_SPACE } from './spaces.js'

// ---------------------------------------------------------------------
// Deleting completely -- and not one document more
// ---------------------------------------------------------------------
// A plan that misses something leaves the mess this exists to remove. A
// plan that takes one document too many destroys somebody else's work,
// and nothing here can be undone. So most of what is tested below is what
// must SURVIVE: other dashboards' pages, other people's grants, the other
// half of a group conversation, a legacy page with no dashboard field.

const SALES = 'sp_sales'
const OPS = 'sp_ops'

const has = (plan, p) => plan.deletes.includes(p)
const update = (plan, p) => plan.updates.find((u) => u.path === p)?.data

// --- a dashboard ------------------------------------------------------------

function world() {
  return {
    spaces: [
      { id: SALES, name: 'Sales' },
      { id: OPS, name: 'Ops', filtersFrom: [SALES] },
    ],
    pages: [
      { id: 'p_legacy', name: 'Home' }, // no space: the first dashboard
      { id: 'p_s1', space: SALES, sourceIds: ['s_sales'] },
      { id: 'p_s2', space: SALES },
      { id: 'p_o1', space: OPS, sourceIds: ['s_sales', 's_ops'] }, // borrows Sales' sheet
    ],
    sources: [
      { id: 's_legacy' },
      { id: 's_sales', space: SALES, sharedWith: [OPS] },
      { id: 's_ops', space: OPS, sharedWith: [SALES] }, // lent TO Sales
    ],
    access: [
      { id: 'u1_p_s1', canView: true },
      { id: 'u1_p_legacy', canView: true },
      { id: 'u2_p_s2', canView: false },
      { id: 'u2_p_o1', canView: true },
    ],
    prefs: [
      { id: 'u1_p_s1' },
      { id: 'u1_messaging' },
      { id: 'u1_reminders' },
      { id: 'u2_p_o1' },
    ],
    users: [
      { id: 'u1', spaces: [SALES, DEFAULT_SPACE] },
      { id: 'u2', spaces: [OPS] },
      { id: 'u3' },
    ],
    messages: [
      { id: 'm_sales', audience: 'all', space: SALES },
      { id: 'm_ops', audience: 'all', space: OPS },
      { id: 'm_old', audience: 'all' },
      { id: 'm_dm', audience: 'people', space: SALES, to: ['u1', 'u2'] },
    ],
    notes: [
      { id: 'n1', scope: 's_sales::MASTER' },
      { id: 'n2', scope: 's_ops::MASTER' },
      { id: 'n3', scope: 's_sales_v2::MASTER' }, // a different source whose id merely starts the same
      { id: 'n4', scope: 'MASTER' },
    ],
  }
}

test('the first dashboard cannot be deleted', () => {
  // Everything made before dashboards lives in it with no field saying
  // so; deleting it would mean deleting every legacy page.
  assert.throws(() => spacePurgePlan(DEFAULT_SPACE, world()), /first dashboard/)
  assert.throws(() => spacePurgePlan('', world()))
})

test('a dashboard takes its pages, its own spreadsheets, its entrance', () => {
  const plan = spacePurgePlan(SALES, world())
  for (const p of ['spaces/sp_sales', 'settings/entrance_sp_sales', 'dashboards/p_s1', 'dashboards/p_s2', 'dataSources/s_sales']) {
    assert.ok(has(plan, p), p)
  }
  assert.equal(plan.counts.pages, 2)
  assert.equal(plan.counts.sources, 1)
})

test('every permission and personal setting on its pages goes', () => {
  const plan = spacePurgePlan(SALES, world())
  assert.ok(has(plan, 'access/u1_p_s1'))
  assert.ok(has(plan, 'access/u2_p_s2'), 'switched off or not, it is a document about a page that is gone')
  assert.ok(has(plan, 'userPrefs/u1_p_s1'))
  assert.equal(plan.counts.grants, 2)
  assert.equal(plan.counts.settings, 1)
})

test('its chats and the notes on its spreadsheets go', () => {
  const plan = spacePurgePlan(SALES, world())
  assert.ok(has(plan, 'messages/m_sales'))
  // Conversations too: each dashboard has its own chats.
  assert.ok(has(plan, 'messages/m_dm'))
  assert.ok(has(plan, 'rowNotes/n1'))
  assert.equal(plan.counts.messages, 2)
  assert.equal(plan.counts.notes, 1)
})

test('nothing belonging to another dashboard, or to nobody in particular, is deleted', () => {
  const plan = spacePurgePlan(SALES, world())
  for (const p of [
    'dashboards/p_legacy',
    'dashboards/p_o1',
    'dataSources/s_ops', // lent TO the deleted dashboard: it belongs to Ops
    'dataSources/s_legacy',
    'access/u1_p_legacy',
    'access/u2_p_o1',
    'userPrefs/u1_messaging', // a person's own, not a page's
    'userPrefs/u1_reminders',
    'userPrefs/u2_p_o1',
    'messages/m_ops',
    'messages/m_old', // from before messages carried a dashboard: the first one's
    'rowNotes/n2',
    'rowNotes/n3', // `s_sales_v2::` is not `s_sales::`
    'rowNotes/n4',
    'spaces/sp_ops',
    'users/u1',
  ]) {
    assert.equal(has(plan, p), false, `${p} must survive`)
  }
})

test('what it lent or borrowed is unhooked, not left pointing at nothing', () => {
  const plan = spacePurgePlan(SALES, world())
  // Ops' page loses the Sales spreadsheet and keeps its own.
  assert.deepEqual(update(plan, 'dashboards/p_o1'), { sourceIds: ['s_ops'] })
  // Ops stops lending to a dashboard that no longer exists.
  assert.deepEqual(update(plan, 'dataSources/s_ops'), { sharedWith: [] })
  // Ops stops borrowing filters from it.
  assert.deepEqual(update(plan, 'spaces/sp_ops'), { filtersFrom: [] })
  assert.equal(plan.counts.pagesElsewhere, 1)
})

test('nobody still lists it among their dashboards', () => {
  const plan = spacePurgePlan(SALES, world())
  assert.deepEqual(update(plan, 'users/u1'), { spaces: [DEFAULT_SPACE] })
  assert.equal(update(plan, 'users/u2'), undefined)
  assert.equal(update(plan, 'users/u3'), undefined, 'never placed, nothing to clean')
  assert.equal(plan.counts.people, 1)
})

test('a page it is deleting is not also updated', () => {
  const w = world()
  w.pages.push({ id: 'p_s3', space: SALES, sourceIds: ['s_sales', 's_ops'] })
  const plan = spacePurgePlan(SALES, w)
  assert.ok(has(plan, 'dashboards/p_s3'))
  assert.equal(update(plan, 'dashboards/p_s3'), undefined)
})

test('an empty dashboard is just its own document and entrance', () => {
  const plan = spacePurgePlan('sp_new', {})
  // Plus its row-access rules, which live beside its entrance in settings.
  assert.deepEqual(plan.deletes, ['spaces/sp_new', 'settings/entrance_sp_new', 'settings/rowAccess_sp_new'])
  assert.deepEqual(plan.updates, [])
})

// --- a person ---------------------------------------------------------------

function inbox() {
  return {
    access: [{ id: 'u1_p1' }, { id: 'u1_p2' }, { id: 'u10_p1' }],
    prefs: [{ id: 'u1_p1' }, { id: 'u1_messaging' }, { id: 'u10_messaging' }],
    calls: [
      { id: 'c1', from: 'u1', to: 'u2' },
      { id: 'c2', from: 'u2', to: 'u1' },
      { id: 'c3', from: 'u2', to: 'u3' },
    ],
    messages: [
      { id: 'sent', from: 'u1', audience: 'people', to: ['u1', 'u2'] },
      { id: 'dm', from: 'u2', audience: 'people', to: ['u2', 'u1'] },
      { id: 'group', from: 'u2', audience: 'people', to: ['u2', 'u1', 'u3'], readBy: ['u1', 'u3'], dismissedBy: ['u1'] },
      {
        id: 'bcast',
        from: 'u2',
        audience: 'all',
        to: [],
        readBy: ['u1'],
        replies: [
          { from: 'u1', text: 'mine' },
          { from: 'u3', text: 'theirs' },
        ],
      },
      { id: 'other', from: 'u2', audience: 'people', to: ['u2', 'u3'] },
    ],
    notes: [
      { id: 'n_only', remarks: [{ by: 'u1', text: 'a' }] },
      { id: 'n_mixed', remarks: [{ by: 'u1', text: 'a' }, { by: 'u2', text: 'b' }] },
      { id: 'n_theirs', remarks: [{ by: 'u2', text: 'b' }] },
    ],
  }
}

test('a person takes their profile, presence, permissions and settings', () => {
  const plan = userPurgePlan('u1', inbox())
  for (const p of ['users/u1', 'presence/u1', 'access/u1_p1', 'access/u1_p2', 'userPrefs/u1_p1', 'userPrefs/u1_messaging']) {
    assert.ok(has(plan, p), p)
  }
  assert.equal(plan.counts.grants, 2)
  assert.equal(plan.counts.settings, 2)
})

test('somebody whose uid starts the same is untouched', () => {
  // `u10_p1` begins with "u1" but belongs to u10: ids are split at the
  // underscore, never matched as a prefix of the uid alone.
  const plan = userPurgePlan('u1', inbox())
  assert.equal(has(plan, 'access/u10_p1'), false)
  assert.equal(has(plan, 'userPrefs/u10_messaging'), false)
})

test('their calls go, other people calls stay', () => {
  const plan = userPurgePlan('u1', inbox())
  assert.ok(has(plan, 'calls/c1'))
  assert.ok(has(plan, 'calls/c2'))
  assert.equal(has(plan, 'calls/c3'), false)
})

test('what they sent goes, and a conversation only with them goes with it', () => {
  const plan = userPurgePlan('u1', inbox())
  assert.ok(has(plan, 'messages/sent'))
  assert.ok(has(plan, 'messages/dm'), 'u2 talking to nobody is not history')
  assert.equal(plan.counts.messages, 2)
})

test('a group conversation keeps going without them', () => {
  const plan = userPurgePlan('u1', inbox())
  assert.equal(has(plan, 'messages/group'), false)
  assert.deepEqual(update(plan, 'messages/group'), { to: ['u2', 'u3'], readBy: ['u3'], dismissedBy: [] })
})

test('their replies and read marks leave a broadcast, everyone else stays', () => {
  const plan = userPurgePlan('u1', inbox())
  assert.equal(has(plan, 'messages/bcast'), false)
  assert.deepEqual(update(plan, 'messages/bcast'), { readBy: [], replies: [{ from: 'u3', text: 'theirs' }] })
  assert.equal(plan.counts.replies, 1)
})

test('a message they had nothing to do with is not touched', () => {
  const plan = userPurgePlan('u1', inbox())
  assert.equal(has(plan, 'messages/other'), false)
  assert.equal(update(plan, 'messages/other'), undefined)
})

test('their remarks leave shared notes, and a note of only theirs goes', () => {
  const plan = userPurgePlan('u1', inbox())
  assert.ok(has(plan, 'rowNotes/n_only'))
  assert.deepEqual(update(plan, 'rowNotes/n_mixed'), { remarks: [{ by: 'u2', text: 'b' }] })
  assert.equal(has(plan, 'rowNotes/n_theirs'), false)
  assert.equal(update(plan, 'rowNotes/n_theirs'), undefined)
  assert.equal(plan.counts.remarks, 2)
})

test('a person has to be named', () => {
  assert.throws(() => userPurgePlan('', inbox()))
})

// --- saying it --------------------------------------------------------------

test('the confirmation lists only what there is, in plain numbers', () => {
  assert.equal(describePlan({ pages: 2, sources: 1, grants: 0 }), '2 pages, 1 spreadsheet connection')
  assert.equal(describePlan({ replies: 1 }), '1 reply')
  assert.equal(describePlan({ replies: 3, remarks: 1 }), '3 replies, 1 row remark')
  assert.equal(describePlan({}), '')
})

// --- the wiring -------------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

test('only an admin can delete, and never themselves', () => {
  const api = read('api/purge.js')
  assert.ok(api.includes("if (!isAdmin) throw fail(403, 'Only an admin can delete')"))
  assert.ok(api.includes('if (id === caller.uid) throw fail(400'))
  assert.ok(api.includes("if (id === DEFAULT_SPACE) throw fail(400, 'The first dashboard cannot be deleted')"))
})

test('a preview touches nothing', () => {
  const api = read('api/purge.js')
  assert.ok(api.includes('if (!preview) await run(plan)'))
  assert.ok(api.includes('if (!preview) {\n        await run(plan)'))
})

test('a deleted person loses their sign-in, not only their documents', () => {
  const api = read('api/purge.js')
  assert.ok(api.includes('await adminAuth.revokeRefreshTokens(id)'))
  assert.ok(api.includes('await adminAuth.deleteUser(id)'))
  assert.ok(api.includes("if (e?.code !== 'auth/user-not-found') throw e"), 'already gone is not a failure')
})

test('writes are batched under the Firestore limit', () => {
  const api = read('api/purge.js')
  assert.ok(/const BATCH = (\d+)/.test(api) && Number(/const BATCH = (\d+)/.exec(api)[1]) <= 500)
})

test('the route runs locally as well as on Vercel', () => {
  const local = read('server/local-api.js')
  assert.ok(local.includes("import purgeHandler from '../api/purge.js'"))
  assert.ok(local.includes("app.all('/api/purge'"))
})

test('every delete button goes through the one confirmed flow', () => {
  assert.ok(read('src/pages/SpacesHome.jsx').includes("kind: 'space',"))
  assert.ok(read('src/pages/admin/SpacesPanel.jsx').includes("kind: 'space',"))
  assert.ok(read('src/pages/admin/UsersPanel.jsx').includes("confirmAndPurge({ getIdToken, kind: 'user', id: u.id"))
  // And none of them deletes a dashboard's document on its own any more.
  assert.equal(/deleteDoc\(doc\(db, 'spaces'/.test(read('src/pages/SpacesHome.jsx')), false)
  assert.equal(/deleteDoc\(doc\(db, 'spaces'/.test(read('src/pages/admin/SpacesPanel.jsx')), false)
})

test('the delete has to be typed, not clicked', () => {
  const client = read('src/lib/purgeClient.js')
  assert.ok(client.includes("const WORD = 'DELETE'"))
  assert.ok(client.includes('if (typed.trim().toUpperCase() !== WORD)'))
  assert.ok(client.includes('{ preview: true }'), 'and it says what will go before asking')
})

test('permanent delete is offered in the directory, not beside "remove from dashboard"', () => {
  const panel = read('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes("{view === 'all' && u.id !== me?.uid && ("))
})

test('a dashboard takes its alerts with it; a person leaves every alert and their usage record', () => {
  const space = spacePurgePlan('sp_x', {
    alerts: [
      { id: 'a1', space: 'sp_x' },
      { id: 'a2', space: 'main' },
    ],
  })
  assert.ok(space.deletes.includes('alerts/a1'))
  assert.ok(!space.deletes.includes('alerts/a2'))
  const person = userPurgePlan('u1', {
    usage: [{ id: 'u1_2026-06-01' }, { id: 'u10_2026-06-01' }],
    alerts: [{ id: 'a1', to: ['u1', 'u2'] }],
  })
  assert.ok(person.deletes.includes('usage/u1_2026-06-01'))
  assert.ok(!person.deletes.includes('usage/u10_2026-06-01'))
  assert.deepEqual(person.updates.find((u) => u.path === 'alerts/a1')?.data, { to: ['u2'] })
})
