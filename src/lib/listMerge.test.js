import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { conflictNames, mergeById, mergeLayout, mergeValue, sameContent } from './listMerge.js'

// ---------------------------------------------------------------------
// Two admins, one page, and nobody's work thrown away
// ---------------------------------------------------------------------
// base = what my edit started from, mine = what I am saving, theirs =
// what the page holds now. Every rule below is about whose work survives,
// so each outcome is pinned.

const w = (id, extra = {}) => ({ id, title: id.toUpperCase(), ...extra })
const ids = (list) => list.map((x) => x.id)

const BASE = [w('a'), w('b'), w('c')]

test('nobody else saved: what I save is what is written', () => {
  const mine = [w('a', { size: 2 }), w('b'), w('c')]
  const { list, conflicts } = mergeById(BASE, mine, BASE)
  assert.deepEqual(list, mine)
  assert.deepEqual(conflicts, [])
})

test('I changed one widget, they changed another: both survive', () => {
  const mine = [w('a', { size: 2 }), w('b'), w('c')]
  const theirs = [w('a'), w('b', { color: 'red' }), w('c')]
  const { list, conflicts } = mergeById(BASE, mine, theirs)
  assert.deepEqual(list, [w('a', { size: 2 }), w('b', { color: 'red' }), w('c')])
  assert.deepEqual(conflicts, [])
})

test('we both changed the same widget: mine is kept, and it is said', () => {
  const mine = [w('a', { size: 2 }), w('b'), w('c')]
  const theirs = [w('a', { size: 9 }), w('b'), w('c')]
  const { list, conflicts } = mergeById(BASE, mine, theirs)
  assert.deepEqual(list[0], w('a', { size: 2 }))
  assert.deepEqual(conflicts, ['a'])
})

test('we made the same change: no conflict to report', () => {
  const same = [w('a', { size: 2 }), w('b'), w('c')]
  assert.deepEqual(mergeById(BASE, same, same).conflicts, [])
})

test('they added a widget: it survives, next to where they put it', () => {
  const theirs = [w('a'), w('new'), w('b'), w('c')]
  assert.deepEqual(ids(mergeById(BASE, BASE, theirs).list), ['a', 'new', 'b', 'c'])
})

test('I added a widget: it survives, next to where I put it', () => {
  const mine = [w('a'), w('b'), w('mine'), w('c')]
  const theirs = [w('a'), w('b', { color: 'red' }), w('c')]
  const { list } = mergeById(BASE, mine, theirs)
  assert.deepEqual(ids(list), ['a', 'b', 'mine', 'c'])
  assert.deepEqual(list[1], w('b', { color: 'red' }), 'and their change is kept')
})

test('we both added widgets: every one survives', () => {
  const mine = [w('a'), w('b'), w('c'), w('m1')]
  const theirs = [w('t1'), w('a'), w('b'), w('c')]
  assert.deepEqual(ids(mergeById(BASE, mine, theirs).list).sort(), ['a', 'b', 'c', 'm1', 't1'])
})

test('I deleted a widget nobody touched: it is gone', () => {
  const { list, conflicts } = mergeById(BASE, [w('a'), w('c')], BASE)
  assert.deepEqual(ids(list), ['a', 'c'])
  assert.deepEqual(conflicts, [])
})

test('I deleted a widget they changed: my deletion stands, and it is said', () => {
  const theirs = [w('a'), w('b', { color: 'red' }), w('c')]
  const { list, conflicts } = mergeById(BASE, [w('a'), w('c')], theirs)
  assert.deepEqual(ids(list), ['a', 'c'])
  assert.deepEqual(conflicts, ['b'])
})

test('they deleted a widget I did not touch: it is gone', () => {
  const { list } = mergeById(BASE, BASE, [w('a'), w('c')])
  assert.deepEqual(ids(list), ['a', 'c'])
})

test('they deleted a widget I changed: my version is kept, and it is said', () => {
  const mine = [w('a'), w('b', { size: 3 }), w('c')]
  const { list, conflicts } = mergeById(BASE, mine, [w('a'), w('c')])
  assert.ok(ids(list).includes('b'))
  assert.deepEqual(conflicts, ['b'])
})

test('order follows whoever reordered', () => {
  const reorderedByMe = [w('c'), w('a'), w('b')]
  assert.deepEqual(ids(mergeById(BASE, reorderedByMe, [w('a'), w('b', { x: 1 }), w('c')]).list), ['c', 'a', 'b'])
  const reorderedByThem = [w('b'), w('c'), w('a')]
  assert.deepEqual(ids(mergeById(BASE, [w('a', { x: 1 }), w('b'), w('c')], reorderedByThem).list), ['b', 'c', 'a'])
})

test('key order from the database is not a change', () => {
  // Firestore does not promise to hand a map back in the order it was
  // written. Counted as a change, an untouched widget could overwrite a
  // colleague's edit to it.
  const stored = [{ title: 'A', id: 'a', style: { y: 2, x: 1 } }]
  const edited = [{ id: 'a', title: 'A', style: { x: 1, y: 2 } }]
  assert.equal(sameContent(stored, edited), true)
  const theirs = [{ id: 'a', title: 'A', style: { x: 1, y: 2 }, color: 'red' }]
  const { list, conflicts } = mergeById(stored, edited, theirs)
  assert.deepEqual(list, theirs, 'their edit is not overwritten by my untouched copy')
  assert.deepEqual(conflicts, [])
})

test('a list with items it cannot match is saved exactly as before', () => {
  const mine = [{ title: 'no id' }]
  assert.deepEqual(mergeById([], mine, [w('a')]).list, mine)
})

test('plain settings: mine if I changed it, otherwise theirs', () => {
  assert.equal(mergeValue(false, true, false), true)
  assert.equal(mergeValue(false, false, true), true)
  assert.equal(mergeValue(false, false, false), false)
})

test('the admin panel draft keeps its half-built widget when the page changes under it', () => {
  // The bug: any change to the page replaced the draft whole.
  const base = { widgets: BASE, controls: [], views: [], hideSearch: false }
  const draft = { ...base, widgets: [...BASE, w('halfBuilt', { title: 'Draft' })] }
  const live = { ...base, widgets: [w('a', { size: 4 }), w('b'), w('c')] } // a colleague resized A
  const { layout, conflicts } = mergeLayout(base, draft, live)
  assert.deepEqual(ids(layout.widgets), ['a', 'b', 'c', 'halfBuilt'])
  assert.deepEqual(layout.widgets[0], w('a', { size: 4 }), 'and the colleague resize is in it')
  assert.deepEqual(conflicts, {})
})

test('a clash is named by the widget title, for the notice', () => {
  const lists = { widgets: [w('a', { title: 'Sales chart' })] }
  assert.deepEqual(conflictNames({ widgets: ['a'] }, lists), ['Sales chart'])
  assert.deepEqual(conflictNames({ widgets: ['zz'] }, lists), ['zz'], 'an id when the title is gone')
})

// --- the wiring -------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('a page change merges into the admin draft instead of replacing it', () => {
  const admin = read('pages/Admin.jsx')
  assert.ok(admin.includes('const { layout, conflicts } = mergeLayout(base.layout, draftRef.current, liveLayout)'))
  assert.equal(admin.includes('useEffect(() => { setDraft(liveLayout) }, [pageId, liveLayout])'), false)
})

test('publishing merges against the page at the moment of writing', () => {
  const admin = read('pages/Admin.jsx')
  assert.ok(admin.includes('await saveLayoutMerged(page.id, baseRef.current.layout, draft, layoutOf, {'))
  const save = read('lib/pageSave.js')
  assert.ok(save.includes('return runTransaction(db, async (tx) => {'))
})

test('every widget and control list the page writes is merged, never written whole', () => {
  // Merged against the latest copy the listener holds, and written as an
  // ORDINARY write: saves made while typing must stay in order and show at
  // once, which a transaction does neither of. See lib/pageSave.js.
  const dash = read('pages/Dashboard.jsx')
  assert.equal((dash.match(/writeList\( ?'widgets', page\.widgets \|\| \[\]/g) || []).length, 3)
  assert.ok(dash.includes("await writeList('controls', page.controls || [], controls)"))
  assert.ok(dash.includes('writeListMerged(page.id, field, base, mine, latestPage.current?.[field] || [])'))
  assert.equal(dash.includes('saveListMerged'), false, 'no transaction on the typing path')
  assert.equal(/stripUndefined\(\{ widgets(: next)? \}\)/.test(dash), false)
  assert.equal(/stripUndefined\(\{ controls \}\)/.test(dash), false)
})
