import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { remember, reuseUnchanged } from './stableList.js'
import { mapTabFields } from './refs.js'

// ---------------------------------------------------------------------
// Typing in one widget recalculates that widget, not the page
// ---------------------------------------------------------------------
// The lag of saving-as-you-type was mostly this: every keystroke rebuilt
// every widget as a new object, and every chart, pivot and blend on the
// page took "a new widget" to mean "work it all out again".

const widgets = [
  { id: 'a', type: 'pivot', tab: 'src::Sales', title: 'Pivot' },
  { id: 'b', type: 'chart', tab: 'src::Sales', title: 'Chart' },
  { id: 'c', type: 'kpi', tab: 'src::Stock', title: 'KPI' },
]

test('an untouched widget comes back as the very same object', () => {
  const edited = [widgets[0], { ...widgets[1], title: 'Chart!' }, { ...widgets[2] }]
  const out = reuseUnchanged(widgets, edited)
  assert.equal(out[0], widgets[0])
  assert.equal(out[2], widgets[2], 'a copy with the same content is the old object')
  assert.notEqual(out[1], widgets[1], 'the edited one is new')
  assert.equal(out[1].title, 'Chart!')
})

test('when nothing changed, the very same list comes back', () => {
  // So a memo keyed on the list does not run at all.
  const copies = widgets.map((w) => ({ ...w }))
  assert.equal(reuseUnchanged(widgets, copies), widgets)
})

test('it survives the relabelling the page does on every rebuild', () => {
  // The real cause: tab names are swapped for labels by COPYING every
  // widget. Two relabellings of the same widgets are equal in content.
  const label = (ref) => ref.split('::')[1]
  const first = mapTabFields(widgets, label)
  const again = mapTabFields(widgets.map((w) => (w.id === 'b' ? { ...w, title: 'Edited' } : w)), label)
  const out = reuseUnchanged(first, again)
  assert.equal(out[0], first[0])
  assert.equal(out[2], first[2])
  assert.equal(out[1].title, 'Edited')
})

test('adding, removing and reordering are changes', () => {
  assert.notEqual(reuseUnchanged(widgets, widgets.slice(0, 2)), widgets)
  const reordered = [widgets[1], widgets[0], widgets[2]]
  const out = reuseUnchanged(widgets, reordered)
  assert.notEqual(out, widgets)
  assert.equal(out[0], widgets[1], 'but each widget is still its old object')
})

test('a first render has nothing to reuse', () => {
  assert.equal(reuseUnchanged(null, widgets), widgets)
  assert.equal(reuseUnchanged(widgets, null), null)
})

test('per-widget work is kept until one of its own inputs changes', () => {
  const cache = new WeakMap()
  const rows = [1, 2, 3]
  let made = 0
  const make = () => {
    made += 1
    return { joined: made }
  }
  const one = remember(cache, widgets[0], [rows, 'DMY'], make)
  const two = remember(cache, widgets[0], [rows, 'DMY'], make)
  assert.equal(one, two)
  assert.equal(made, 1, 'worked out once')
  remember(cache, widgets[0], [[1, 2, 3], 'DMY'], make)
  assert.equal(made, 2, 'new rows -- even equal ones -- are worked out again')
  remember(cache, widgets[1], [rows, 'DMY'], make)
  assert.equal(made, 3, 'each widget keeps its own')
})

// --- the wiring -------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the page keeps unchanged widgets and their work between keystrokes', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('const allowedWidgets = useStableList(allowedWidgetsFresh)'))
  assert.ok(dash.includes('const viewWidgets = useStableList(viewFresh.widgets)'))
  for (const cache of ['beforeCache', 'afterCache', 'blendCache', 'ruledCache', 'controlledCache', 'ownControlsCache']) {
    assert.ok(dash.includes(`remember(${cache}.current, w`) || dash.includes(`remember(${cache}.current, widget`), cache)
  }
})

test('saves made while typing are ordinary, ordered writes -- never a transaction', () => {
  // A retried transaction could land AFTER a newer save and put older
  // text back: deleted characters reappearing.
  const save = read('lib/pageSave.js')
  const at = save.indexOf('export async function writeListMerged')
  const body = save.slice(at, save.indexOf('export async function saveListMerged'))
  assert.ok(body.includes('await setDoc('))
  assert.equal(body.includes('runTransaction'), false)
})

test('the page controls editor types into a draft and saves after a pause', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('controlsTimer.current = setTimeout(() => flushControlsRef.current?.(), 600)'))
  // Leaving the editor saves what is waiting rather than losing it.
  assert.ok(dash.includes('if (editingControls) return undefined flushControlsRef.current?.()'))
})

test('a box that saves itself is not overwritten while somebody types in it', () => {
  const input = read('components/DraftInput.jsx')
  assert.ok(input.includes('if (!focused.current) setText(value ?? \'\')'))
  assert.ok(input.includes('timer.current = setTimeout(commit, delay)'))
  // An edit waiting in its timer when the box goes away is saved.
  assert.ok(input.includes('useEffect(() => () => commit(), [])'))
  for (const file of ['pages/SpacesHome.jsx', 'pages/admin/SpacesPanel.jsx']) {
    assert.equal(/onChange=\{\(e\) => (set|save)\(/.test(read(file)), false, `${file} still saves per keystroke`)
  }
})
