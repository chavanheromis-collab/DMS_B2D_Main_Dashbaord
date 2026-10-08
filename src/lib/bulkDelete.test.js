import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { selectionKeyAction } from './freeLayout.js'

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const key = (k, extra = {}) => ({ key: k, target: { tagName: 'DIV' }, ...extra })

test('Delete and Backspace remove what is chosen -- and only when something is', () => {
  assert.equal(selectionKeyAction(key('Delete'), 3), 'delete')
  assert.equal(selectionKeyAction(key('Backspace'), 1), 'delete')
  assert.equal(selectionKeyAction(key('Delete'), 0), null, 'nothing chosen, nothing to delete')
  assert.equal(selectionKeyAction(key('Delete', { ctrlKey: true }), 3), null)
  assert.equal(selectionKeyAction(key('Backspace', { altKey: true }), 3), null)
})

test('Ctrl/Cmd+A chooses everything, Escape lets go', () => {
  assert.equal(selectionKeyAction(key('a', { ctrlKey: true })), 'all')
  assert.equal(selectionKeyAction(key('A', { metaKey: true })), 'all')
  assert.equal(selectionKeyAction(key('a')), null, 'a plain "a" is just a letter')
  assert.equal(selectionKeyAction(key('a', { ctrlKey: true, shiftKey: true })), null)
  assert.equal(selectionKeyAction(key('Escape'), 2), 'clear')
})

test('never while somebody is typing', () => {
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
    assert.equal(selectionKeyAction(key('Backspace', { target: { tagName } }), 5), null, tagName)
    assert.equal(selectionKeyAction(key('a', { ctrlKey: true, target: { tagName } })), null, tagName)
  }
  assert.equal(selectionKeyAction(key('Delete', { target: { tagName: 'DIV', isContentEditable: true } }), 5), null)
})

test('the canvas offers it, and the page asks once and writes once', () => {
  const canvas = read('components/WidgetCanvas.jsx')
  assert.ok(canvas.includes('onDeleteMany'))
  assert.ok(canvas.includes('selectionKeyAction(event, selectionRef.current.size)'))
  assert.ok(canvas.includes('role="toolbar"'))
  // Not mid-drag: the hand is still holding them.
  assert.ok(canvas.includes('if (dragRef.current) return'))

  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('onDeleteMany={isAdmin && arranging ? deleteWidgets : undefined}'))
  const fn = dash.slice(dash.indexOf('function deleteWidgets('), dash.indexOf('function deleteWidgets(') + 1400)
  assert.ok(fn.includes('window.confirm('))
  assert.equal(fn.match(/writeWidgets\(/g).length, 1, 'one write, so one undo step')
  assert.ok(fn.includes('setEditTarget(null)'), 'an editor open on a removed widget closes')
})
