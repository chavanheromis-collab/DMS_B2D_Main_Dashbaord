// A person shared with several dashboards lands in the one they picked --
// not in the first one whose grant happened to be read first.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { activeSpace, spacesForUser } from './spaces.js'

const spaces = [
  { id: 'main', name: 'HERO', order: 0 },
  { id: 'tata', name: 'TATA', order: 1 },
  { id: 'vida', name: 'VIDA', order: 2 },
]
const pages = [{ id: 'h1' }, { id: 't1', space: 'tata' }, { id: 'v1', space: 'vida' }]

test('why waiting matters: half the grants reads as one dashboard', () => {
  const partial = { h1: { canView: true } } // TATA's and VIDA's not answered yet
  const all = { h1: { canView: true }, t1: { canView: true }, v1: { canView: true } }
  // Picked TATA -- with half the grants it is "not allowed", and they are sent to HERO.
  assert.equal(activeSpace('tata', spacesForUser(spaces, pages, partial, false)), 'main')
  // With every grant in, TATA is where they stay.
  assert.equal(activeSpace('tata', spacesForUser(spaces, pages, all, false)), 'tata')
})

test('the dashboard choice and the first-page redirect wait for every grant', () => {
  const dash = fs.readFileSync(new URL('../pages/Dashboard.jsx', import.meta.url), 'utf8')
  assert.ok(dash.includes('const { accessByPage, accessLoaded } = useMyAccess(viewerUid, allPages.map((p) => p.id))'))
  assert.ok(dash.includes('if (!viewing && !accessLoaded) return'))
  assert.ok(dash.includes('if (!isAdmin && !accessLoaded) return'))
})

test('"loaded" means every page asked about has answered', () => {
  const hook = fs.readFileSync(new URL('../hooks/useWorkspace.js', import.meta.url), 'utf8')
  assert.ok(hook.includes("ids.every((id) => Object.prototype.hasOwnProperty.call(byPage, id))"))
})
