// "View as" belongs to the dashboard it is opened on: it offers only the
// people that dashboard is for, and never moves the admin to another one.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseAccessId, uidsWithAccess, viewAsChoices } from './viewAs.js'

const people = [
  { id: 'admin1', role: 'admin', name: 'Me' },
  { id: 'adminB', role: 'admin', name: 'Other admin' },
  { id: 'ravi', name: 'Ravi', email: 'ravi@x' },
  { id: 'asha', name: 'Asha', email: 'asha@x', jobRole: 'DSE' },
  { id: 'kiran', name: 'Kiran' },
]
const grants = [
  { id: 'ravi_hero_p1', canView: true },
  { id: 'asha_tata_p1', canView: true },
  { id: 'asha_hero_p1', canView: true },
  { id: 'kiran_tata_p2', canView: false },
]
const HERO = ['hero_p1', 'hero_p2']
const TATA = ['tata_p1', 'tata_p2']

test('a grant id is split at the first underscore, since page ids can hold one', () => {
  assert.deepEqual(parseAccessId('ravi_hero_p1'), { uid: 'ravi', pageId: 'hero_p1' })
  assert.equal(parseAccessId('nounderscore'), null)
  assert.equal(parseAccessId('_p1'), null)
  assert.equal(parseAccessId('ravi_'), null)
})

test('only people granted a page of THIS dashboard are offered', () => {
  const onTata = viewAsChoices(people, { selfUid: 'admin1', allowed: uidsWithAccess(grants, TATA) }).map((p) => p.id)
  assert.deepEqual(onTata, ['asha'], 'Ravi can only open HERO; Kiran’s TATA grant is switched off')
  const onHero = viewAsChoices(people, { selfUid: 'admin1', allowed: uidsWithAccess(grants, HERO) }).map((p) => p.id)
  assert.deepEqual(onHero, ['ravi', 'asha'])
})

test('never yourself or another admin, and nobody on a guess', () => {
  const allowed = new Set(['admin1', 'adminB', 'ravi'])
  assert.deepEqual(viewAsChoices(people, { selfUid: 'admin1', allowed }).map((p) => p.id), ['ravi'])
  assert.deepEqual(viewAsChoices(people, { selfUid: 'admin1', allowed: null }), [], 'grants not read yet')
})

test('searching narrows within the allowed', () => {
  const allowed = uidsWithAccess(grants, HERO)
  assert.deepEqual(viewAsChoices(people, { allowed, query: 'dse' }).map((p) => p.id), ['asha'])
  assert.deepEqual(viewAsChoices(people, { allowed, query: 'kiran' }), [])
})

test('the page keeps the admin on their dashboard while viewing, and the picker is told which one', () => {
  const dash = fs.readFileSync(new URL('../pages/Dashboard.jsx', import.meta.url), 'utf8')
  assert.ok(dash.includes('(viewing ? spacesForUser(spaces, allPages, null, realAdmin) : allowedSpaces)'))
  assert.ok(dash.includes('const next = activeSpace(asked, choosableSpaces)'))
  assert.ok(dash.includes('pageIds={pages.map((p) => p.id)}'))
  assert.ok(dash.includes('dashboard at all — no page in'))
  const bar = fs.readFileSync(new URL('../components/ViewAsBar.jsx', import.meta.url), 'utf8')
  assert.ok(bar.includes("where('canView', '==', true)"))
  assert.ok(bar.includes('viewAsChoices(people, { selfUid, allowed, query })'))
})
