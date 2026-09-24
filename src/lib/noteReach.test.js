import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { NOTE_REACH, reachScopes, scopesOf, withPageReach, withoutPageReach } from './noteReach.js'
import { userPurgePlan } from './purge.js'

// ---------------------------------------------------------------------
// A remark is readable by exactly the people who can read its row
// ---------------------------------------------------------------------
// The server records, per person and per page, which tabs it let them
// read; the rules check a note's tab against that record. What is worth
// defending: one page never takes away another's tabs, nothing is written
// when nothing changed, revoking is immediate, and nobody can write their
// own record. The rule behaviour itself is checked in the Firestore
// emulator; these pin the pieces around it.

test('a tab answers to its ref and, for old notes, its bare name', () => {
  assert.deepEqual(scopesOf('src1::MASTER'), ['src1::MASTER', 'MASTER'])
  assert.deepEqual(scopesOf('MASTER'), ['MASTER'])
  assert.deepEqual(scopesOf(''), [])
  assert.deepEqual(scopesOf(undefined), [])
})

test('the record reaches every page tab, each once, sorted', () => {
  assert.deepEqual(reachScopes({ p1: ['s1::A', 's2::B'], p2: ['s1::A'] }), ['A', 'B', 's1::A', 's2::B'])
  assert.deepEqual(reachScopes({}), [])
  assert.deepEqual(reachScopes(undefined), [])
})

test('opening a page adds its tabs without touching another page', () => {
  const one = withPageReach(null, 'p1', ['s1::A'])
  const two = withPageReach(one, 'p2', ['s2::B'])
  assert.deepEqual(two.byPage, { p1: ['s1::A'], p2: ['s2::B'] })
  assert.deepEqual(two.scopes, ['A', 'B', 's1::A', 's2::B'])
})

test('a page load that changes nothing writes nothing', () => {
  // One read per page load, a write only when the answer changed.
  const record = withPageReach(null, 'p1', ['s2::B', 's1::A'])
  assert.equal(withPageReach(record, 'p1', ['s1::A', 's2::B']), null, 'same tabs, other order')
  assert.equal(withPageReach(record, 'p1', ['s1::A', 's1::A', 's2::B']), null, 'duplicates')
})

test('a page that lost a tab loses its remarks', () => {
  const record = withPageReach(null, 'p1', ['s1::A', 's2::B'])
  const next = withPageReach(record, 'p1', ['s1::A'])
  assert.deepEqual(next.scopes, ['A', 's1::A'])
})

test('a tab another page still grants is kept', () => {
  let record = withPageReach(null, 'p1', ['s1::A'])
  record = withPageReach(record, 'p2', ['s1::A'])
  const next = withoutPageReach(record, 'p1')
  assert.deepEqual(next.scopes, ['A', 's1::A'], 'p2 still shows it')
})

test('a refused page is dropped, and a page never recorded is nothing to do', () => {
  const record = withPageReach(null, 'p1', ['s1::A'])
  assert.deepEqual(withoutPageReach(record, 'p1'), { byPage: {}, scopes: [] })
  assert.equal(withoutPageReach(record, 'p9'), null)
  assert.equal(withoutPageReach(null, 'p1'), null)
  assert.equal(withPageReach(record, '', ['x']), null)
})

test('a deleted person takes their record with them', () => {
  assert.ok(userPurgePlan('u1', {}).deletes.includes(`${NOTE_REACH}/u1`))
})

// --- the wiring -------------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n')

test('the server records the reach where it checks the grant, beside the fetch', () => {
  const api = read('api/sheets.js')
  assert.ok(api.includes('access.isAdmin ? null : rememberReach(uid, pageId, allowed),'))
  assert.ok(api.includes('access.isAdmin ? null : rememberReach(uid, pageId, legacy.tabs),'))
  // Refused, so refused its remarks too.
  assert.ok(api.includes('await forgetReach(uid, pageId)\n    return res.status(403)'))
  // And a failure to record never fails the page load.
  assert.ok(api.includes("console.error('note reach not recorded:'"))
})

test('the rules check a note tab against the record, and nobody writes their own', () => {
  const rules = read('firestore.rules')
  assert.ok(rules.includes('match /noteReach/{userId} {'))
  assert.ok(rules.includes('allow create, update: if false;'))
  assert.ok(rules.includes("scope in get(/databases/$(database)/documents/noteReach/$(request.auth.uid)).data.get('scopes', [])"))
  assert.ok(rules.includes('allow get, list: if reaches(resource.data.scope);'))
})

test('taking a page away takes its remarks away at once', () => {
  const panel = read('src/pages/admin/UsersPanel.jsx')
  assert.ok(panel.includes('if (next?.canView === false) deleteDoc(doc(db, NOTE_REACH, uid)).catch(() => {})'))
})

test('a listener opened before the record lands asks again before giving up', () => {
  const hook = read('src/hooks/useRowNotes.js')
  assert.ok(hook.includes("if (e?.code === 'permission-denied' && attempt < RETRIES) {"))
  assert.ok(hook.includes('RETRY_MS * 2 ** attempt'))
})
