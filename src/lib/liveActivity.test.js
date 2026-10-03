// Who is using what right now -- see lib/liveActivity.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  ACTIVITY_BEAT_MS,
  ACTIVITY_IDLE_MS,
  ACTIVITY_MIN_GAP_MS,
  ACTIVITY_STALE_MS,
  FOCUS_HOLD_MS,
  activityState,
  focusWidget,
  liveList,
  plainTitle,
  shouldWriteActivity,
} from './liveActivity.js'
import { analyseUsage } from './usageInsights.js'

const NOW = 1_800_000_000_000

test('the widget in focus: last touched while recent, else the biggest on screen', () => {
  const visible = new Map([
    ['kpi', 20000],
    ['table', 300000],
  ])
  assert.equal(focusWidget(visible, null, NOW), 'table')
  assert.equal(focusWidget(visible, { id: 'kpi', at: NOW - 1000 }, NOW), 'kpi')
  assert.equal(focusWidget(visible, { id: 'kpi', at: NOW - FOCUS_HOLD_MS - 1 }, NOW), 'table')
  assert.equal(focusWidget(new Map(), null, NOW), '')
})

test('active, idle, away', () => {
  assert.equal(activityState({ lastActive: NOW - 1000, now: NOW }), 'active')
  assert.equal(activityState({ lastActive: NOW - ACTIVITY_IDLE_MS - 1, now: NOW }), 'idle')
  assert.equal(activityState({ hidden: true, lastActive: NOW, now: NOW }), 'away')
})

test('written on a change, at most every few seconds, and on a slow beat otherwise', () => {
  const at = (rec, ms) => ({ ...rec, at: NOW - ms })
  const rec = { space: 'main', pageId: 'p1', widgetId: 'w1', state: 'active', mode: 'viewing' }
  assert.equal(shouldWriteActivity(rec, null, NOW), true, 'first write')
  assert.equal(shouldWriteActivity({ ...rec, widgetId: 'w2' }, at(rec, 1000), NOW), false, 'too soon')
  assert.equal(shouldWriteActivity({ ...rec, widgetId: 'w2' }, at(rec, ACTIVITY_MIN_GAP_MS), NOW), true, 'a change')
  assert.equal(shouldWriteActivity(rec, at(rec, 20000), NOW), false, 'nothing new')
  assert.equal(shouldWriteActivity(rec, at(rec, ACTIVITY_BEAT_MS), NOW), true, 'the beat')
  assert.equal(shouldWriteActivity({ ...rec, pageId: '' }, null, NOW), false, 'no page, nothing to say')
})

test('a live title is shown without its formulas', () => {
  assert.equal(plainTitle('Pending ({COUNT()})'), 'Pending')
  assert.equal(plainTitle('Sales {SUM([Amount]) | lakh} today'), 'Sales today')
  assert.equal(plainTitle('Plain'), 'Plain')
})

test('the live list: here now, gone people dropped, admins only on request', () => {
  const people = { a: { name: 'Asha', jobRole: 'DSE' }, b: { name: 'Bala' }, z: { name: 'Admin', role: 'admin' } }
  const docs = [
    { uid: 'a', state: 'idle', at: NOW - 10_000, pageSince: NOW - 600_000, pageName: 'HERO' },
    { uid: 'b', state: 'active', at: NOW - 5_000, pageName: 'Sales' },
    { uid: 'c', state: 'active', at: NOW - ACTIVITY_STALE_MS - 1 },
    { uid: 'd', state: 'closed', at: NOW - 1000 },
    { uid: 'z', state: 'active', at: NOW, admin: true },
  ]
  const list = liveList(docs, { now: NOW, people })
  assert.deepEqual(list.map((x) => x.uid), ['b', 'a'], 'active first; gone and closed dropped; no admin')
  assert.equal(list[1].name, 'Asha')
  assert.equal(list[1].jobRole, 'DSE')
  assert.equal(list[1].onPageFor, 600)
  assert.equal(liveList(docs, { now: NOW, people, includeAdmins: true }).length, 3)
})

test('who used which page and widget -- both ways round', () => {
  const pages = [{ id: 'p1', name: 'Sales', widgets: [{ id: 'w1', title: 'Total' }, { id: 'w2', title: 'Table' }] }]
  const people = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bala' }]
  const docs = [
    { uid: 'a', day: '2026-10-02', pages: { p1: { views: 2, seconds: 60 } }, widgets: { 'p1~w1': { seen: 2, used: 1 } }, hours: { 9: 60 } },
    { uid: 'a', day: '2026-10-03', pages: { p1: { views: 1, seconds: 30 } }, widgets: { 'p1~w2': { seen: 1, used: 3 } } },
    { uid: 'b', day: '2026-10-03', pages: { p1: { views: 1, seconds: 10 } }, widgets: { 'p1~w2': { seen: 1, used: 0 } } },
  ]
  const r = analyseUsage(docs, { days: 7, today: '2026-10-03', pages, people })
  const asha = r.byPerson.a
  assert.deepEqual(asha.pages.map((p) => [p.name, p.views, p.days]), [['Sales', 3, 2]])
  assert.deepEqual(asha.widgets.map((w) => [w.title, w.seen, w.used, w.lastDay]), [
    ['Table', 1, 3, '2026-10-03'],
    ['Total', 2, 1, '2026-10-02'],
  ])
  assert.deepEqual(asha.days, ['2026-10-02', '2026-10-03'])
  assert.equal(asha.hours[9], 60)
  assert.deepEqual(r.widgetPeople['p1~w2'].map((u) => [u.name, u.used]), [['Asha', 3], ['Bala', 0]])
})

test('it is wired in, admin-only to read, and goes with the person', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  assert.ok(dash.includes('useLiveActivity({'))
  assert.ok(dash.includes("mode: viewing ? 'view-as' : editing || arranging || designing ? 'editing' : 'viewing'"))
  const rules = read('../../firestore.rules')
  const block = rules.slice(rules.indexOf('match /activity/{userId}'), rules.indexOf('match /activity/{userId}') + 400)
  assert.ok(block.includes('allow get, list: if isAdmin();'))
  assert.ok(block.includes('isSelf(userId)'))
  assert.ok(block.includes('request.resource.data.at == request.time'))
  assert.ok(read('./purge.js').includes('`activity/${uid}`'))
  const panel = read('../pages/admin/UsagePanel.jsx')
  assert.ok(panel.includes("{ key: 'live', label: 'Live now'"))
  assert.ok(panel.includes('<PersonDetail'))
  assert.ok(panel.includes('report.widgetPeople[key]'))
})

test('everybody online is listed, page or not', async () => {
  const { mergeLive } = await import('./liveActivity.js')
  const people = { a: { name: 'Asha' }, b: { name: 'Bala' }, z: { name: 'Admin', role: 'admin' }, off: { name: 'Off' } }
  const activity = [{ uid: 'a', state: 'active', at: NOW - 1000, pageId: 'p1', pageName: 'Sales' }]
  const presence = [
    { id: 'a', presenceState: 'open' },
    { id: 'b', presenceState: 'open' },
    { id: 'z', presenceState: 'open' },
    { id: 'off', presenceState: 'closed' },
  ]
  const list = mergeLive(activity, presence, { now: NOW, people, isOnline: (p) => p.presenceState === 'open' })
  assert.deepEqual(list.map((x) => [x.uid, x.state, Boolean(x.unknown)]), [
    ['a', 'active', false],
    ['b', 'online', true],
  ])
  assert.equal(list[1].name, 'Bala')
  // Nothing written by anyone yet -- the case that showed "no one" with six online.
  assert.equal(mergeLive([], presence, { now: NOW, people, isOnline: (p) => p.presenceState === 'open' }).length, 2)
})

test('somebody on an older app still shows their page, from the usage record', async () => {
  const { mergeLive, lastPagesFromUsage, USAGE_ACTIVE_MS } = await import('./liveActivity.js')
  const iso = (ms) => new Date(ms).toISOString()
  const usage = [
    { uid: 'n', day: '2026-10-03', pages: { hero: { lastAt: iso(NOW - 60_000) }, sales: { lastAt: iso(NOW - 3_600_000) } } },
    { uid: 'p', day: '2026-10-03', pages: { sales: { lastAt: iso(NOW - USAGE_ACTIVE_MS - 60_000) } } },
  ]
  const last = lastPagesFromUsage(usage)
  assert.equal(last.n.pageId, 'hero', 'the newest page wins')
  const names = { hero: 'HERO', sales: 'Sales Trend Analysis' }
  const list = mergeLive([], [{ id: 'n', presenceState: 'open' }, { id: 'p', presenceState: 'open' }, { id: 'q', presenceState: 'open' }], {
    now: NOW,
    people: { n: { name: 'Nagesh' }, p: { name: 'Purushottam' }, q: { name: 'Quiet' } },
    isOnline: () => true,
    lastPages: last,
    pageInfo: (id) => ({ pageName: names[id], space: 'main', spaceName: 'Chavan - HERO' }),
  })
  assert.deepEqual(list.map((x) => [x.name, x.state, x.pageName || null]), [
    ['Nagesh', 'active', 'HERO'],
    ['Purushottam', 'idle', 'Sales Trend Analysis'],
    ['Quiet', 'online', null],
  ])
})
