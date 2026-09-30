import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { READ_ONLY_MESSAGE, VIEW_AS_KEY, describeGrants, readViewAs, refuseWrite, viewingAs, writeViewAs } from './viewAs.js'

function memory() {
  const bag = {}
  return { getItem: (k) => bag[k] ?? null, setItem: (k, v) => (bag[k] = String(v)), removeItem: (k) => delete bag[k], bag }
}

test('remembered per tab, and cleared on stop', () => {
  const storage = memory()
  assert.equal(readViewAs({ storage }), null)
  writeViewAs('u1', { storage })
  assert.equal(readViewAs({ storage }), 'u1')
  writeViewAs(null, { storage })
  assert.equal(VIEW_AS_KEY in storage.bag, false)
})

test('only an admin, only for somebody else, only once their profile has arrived', () => {
  const doc = { role: 'user' }
  assert.equal(viewingAs({ realAdmin: true, selfUid: 'me', targetUid: 'u1', targetDoc: doc }), true)
  assert.equal(viewingAs({ realAdmin: false, selfUid: 'me', targetUid: 'u1', targetDoc: doc }), false)
  assert.equal(viewingAs({ realAdmin: true, selfUid: 'me', targetUid: 'me', targetDoc: doc }), false)
  assert.equal(viewingAs({ realAdmin: true, selfUid: 'me', targetUid: 'u1', targetDoc: null }), false)
})

test('every write is refused, with the reason', async () => {
  await assert.rejects(refuseWrite(), { message: READ_ONLY_MESSAGE })
})

test('their rights on the page, in words', () => {
  const access = {
    canView: true,
    hiddenWidgets: ['w2'],
    scope: { match: 'all', conditions: [{ tab: 's::Leads', column: 'Branch', operator: 'equals', value: 'Pune' }] },
    editable: { 's::Leads': ['Status', 'Remarks'] },
    downloadable: { 's::Leads': ['Name'] },
    rowOps: { 's::Leads': ['delete'] },
  }
  const lines = describeGrants(access, {
    person: { rowAccess: { Region: ['West'] } },
    rules: [{ attribute: 'Region', columns: ['Region'] }],
    labelFor: () => 'Leads',
    widgets: [{ id: 'w1', title: 'KPI' }, { id: 'w2', title: 'Payouts' }],
  })
  assert.deepEqual(lines, [
    'Hidden from them: Payouts',
    'Rows on this page: only Leads · Branch equals Pune',
    'Row access: Region: West',
    'May edit: Leads → Status, Remarks',
    'May download 1 tab: Leads',
    'Whole rows: Leads (delete)',
  ])
  assert.deepEqual(describeGrants({ canView: false }, { person: {} }), ['Cannot open this page.'])
  assert.deepEqual(describeGrants({}, { person: { role: 'admin' } }), ['An admin: sees and may change everything.'])
})

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

test('the server sends exactly their rows, and only to an admin', () => {
  const api = read('api/sheets.js')
  assert.ok(api.includes("const asUser = String(req.query.asUser || '').trim()"))
  assert.ok(api.includes("if (!access.isAdmin) return res.status(403).json({ error: 'Only an admin can view as somebody else' })"))
  assert.ok(api.includes('viewer = await getAccess(asUser, pageId)'))
  assert.ok(api.includes('viewer.isAdmin ? data : withRowAccess(data, await rowAccessRules(spaceOf(page)), viewer.profile)'))
})

test('the page decides everything from THEIR access, and saves nothing', () => {
  const dash = read('src/pages/Dashboard.jsx')
  assert.ok(dash.includes("const isAdmin = viewing ? viewAsDoc.role === 'admin' : realAdmin"))
  assert.ok(dash.includes('useMyAccess(viewerUid, allPages.map((p) => p.id))'))
  assert.ok(dash.includes('viewing ? viewAsUid : null'), 'their rows from the server')
  assert.ok(dash.includes('uid: viewerUid }, `scope_${pageId}`'), 'their per-page scope')
  assert.equal((dash.match(/setEditError\(READ_ONLY_MESSAGE\)/g) || []).length, 2, 'cell edits refused')
  assert.ok(dash.includes('if (viewing) throw new Error(READ_ONLY_MESSAGE)'), 'row operations refused')
  assert.ok(dash.includes('!phonePreview && !viewing'), 'not counted as their usage')
})

test('the person list floats above every widget and banner', () => {
  // Inside the header it was painted under each card after it: every card
  // makes its own stacking context, which no z-index in the header beats.
  const bar = read('src/components/ViewAsBar.jsx')
  assert.ok(bar.includes('createPortal('))
  assert.ok(bar.includes('document.body'))
  assert.ok(bar.includes('fixed z-[9990]'))
  assert.ok(bar.includes('!panel.current?.contains(e.target)'), 'a click inside the list does not close it')
})
