import test from 'node:test'
import assert from 'node:assert/strict'

import {
  dayKey,
  daysBefore,
  emptyPending,
  isEmptyPending,
  notePage,
  noteWidget,
  shortDuration,
  splitWidgetKey,
  summariseUsage,
  usageDocId,
  usagePatch,
  widgetKey,
} from './usage.js'

test('one document per person per day', () => {
  assert.equal(dayKey(new Date(2026, 5, 3)), '2026-06-03')
  assert.equal(usageDocId('u1', '2026-06-03'), 'u1_2026-06-03')
  assert.equal(daysBefore('2026-03-01', 1), '2026-02-28')
})

test('counts add up in memory before one write', () => {
  const p = emptyPending()
  assert.equal(isEmptyPending(p), true)
  notePage(p, 'pg', { views: 1 })
  notePage(p, 'pg', { seconds: 30 })
  noteWidget(p, 'pg', 'w1', { seen: 1 })
  noteWidget(p, 'pg', 'w1', { used: 2 })
  assert.deepEqual(p.pages.pg, { views: 1, seconds: 30 })
  assert.deepEqual(p.widgets[widgetKey('pg', 'w1')], { seen: 1, used: 2 })
  assert.deepEqual(splitWidgetKey('pg~w~1'), ['pg', 'w~1'])
})

test('the patch increments, and leaves zeroes out', () => {
  const p = emptyPending()
  notePage(p, 'pg', { seconds: 12.4 })
  noteWidget(p, 'pg', 'w1', { seen: 1 })
  const patch = usagePatch(p, { uid: 'u1', day: '2026-06-03', space: 'main' }, (n) => ({ inc: n }))
  assert.deepEqual(patch.pages.pg.seconds, { inc: 12 })
  assert.equal('views' in patch.pages.pg, false)
  assert.deepEqual(patch.widgets['pg~w1'], { seen: { inc: 1 } })
  assert.equal(patch.uid, 'u1')
  assert.equal(patch.admin, false)
})

const pages = [
  { id: 'a', name: 'Sales', widgets: [{ id: 'k1', title: 'Total' }, { id: 't1', title: 'Table' }, { id: 'x1', title: 'Old chart' }] },
  { id: 'b', name: 'Stock', widgets: [{ id: 'k2', title: 'Units' }] },
]
const people = [
  { id: 'u1', name: 'Ravi' },
  { id: 'u2', name: 'Asha' },
  { id: 'u3', name: 'Idle Ian' },
  { id: 'ad', name: 'Boss', role: 'admin' },
]
const docs = [
  { uid: 'u1', day: '2026-06-01', space: 'main', pages: { a: { views: 3, seconds: 300, lastAt: '2026-06-01T10:00:00Z' } }, widgets: { 'a~k1': { seen: 3, used: 2 }, 'a~t1': { seen: 1 } } },
  { uid: 'u2', day: '2026-06-02', space: 'main', pages: { a: { views: 1, seconds: 60, lastAt: '2026-06-02T09:00:00Z' } }, widgets: { 'a~t1': { seen: 1, used: 1 } } },
  { uid: 'u1', day: '2026-06-02', space: 'main', pages: { a: { views: 1, seconds: 40, lastAt: '2026-06-02T11:00:00Z' } } },
  { uid: 'ad', day: '2026-06-02', space: 'main', admin: true, pages: { b: { views: 9, seconds: 900 } }, widgets: { 'b~k2': { seen: 9, used: 9 } } },
]

test('pages: views, people, time and when last opened', () => {
  const s = summariseUsage(docs, { pages, people })
  const sales = s.pages.find((p) => p.id === 'a')
  assert.deepEqual([sales.views, sales.users, sales.seconds, sales.avgSeconds], [5, 2, 400, 80])
  assert.equal(sales.lastAt, '2026-06-02T11:00:00Z')
  const stock = s.pages.find((p) => p.id === 'b')
  assert.equal(stock.views, 0, "an admin's own visits are left out")
  assert.deepEqual(s.totals, { views: 5, seconds: 400, activeUsers: 2, pagesOpened: 1, pages: 2, unusedWidgets: 2, widgets: 4 })
})

test('widgets nobody used, and ones nobody even scrolled to', () => {
  const s = summariseUsage(docs, { pages, people })
  const sales = s.pages.find((p) => p.id === 'a')
  assert.deepEqual(sales.unusedWidgets.map((w) => w.id), ['x1'])
  assert.deepEqual(sales.unseenWidgets.map((w) => w.id), ['x1'])
  assert.deepEqual(sales.widgets.find((w) => w.id === 't1'), { id: 't1', title: 'Table', type: undefined, seen: 2, used: 1, users: 1 })
})

test('people: last seen, top page, and who never came', () => {
  const s = summariseUsage(docs, { pages, people })
  assert.deepEqual(s.users.map((u) => [u.name, u.views, u.activeDays, u.topPage]), [
    ['Ravi', 4, 2, 'Sales'],
    ['Asha', 1, 1, 'Sales'],
  ])
  assert.deepEqual(s.idle.map((u) => u.name), ['Idle Ian'])
})

test('admins can be included on request', () => {
  const s = summariseUsage(docs, { pages, people, includeAdmins: true })
  assert.equal(s.pages.find((p) => p.id === 'b').views, 9)
})

test('durations read short', () => {
  assert.deepEqual([shortDuration(35), shortDuration(240), shortDuration(12000)], ['35s', '4m', '3h 20m'])
})

import fs from 'node:fs'
import path from 'node:path'

test('nothing is recorded while a page is being worked on', () => {
  const dash = fs.readFileSync(path.join(process.cwd(), 'src/pages/Dashboard.jsx'), 'utf8')
  assert.ok(dash.includes('enabled: !editing && !arranging && !designing && !phonePreview'))
  // A callback ref: the tracker must hear when the canvas mounts.
  assert.ok(dash.includes('ref={setUsageRoot}'))
  assert.ok(dash.includes('root: usageRoot,'))
})

test('the usage record is admins-only to read, and each person writes only their own', () => {
  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8')
  assert.ok(rules.includes('match /usage/{docId}'))
  assert.ok(rules.includes("docId.matches(request.auth.uid + '_[0-9]{4}-[0-9]{2}-[0-9]{2}')"))
})
