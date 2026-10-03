// The usage report, read for decisions -- see lib/usageInsights.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  deviceKind,
  emptyPending,
  isEmptyPending,
  keyPart,
  noteAction,
  noteDevice,
  noteHour,
  noteLoad,
  usagePatch,
} from './usage.js'
import { analyseUsage, change, segmentOf, toCsv, weekdayOf } from './usageInsights.js'

const TODAY = '2026-10-03' // a Saturday

// --- what is recorded ----------------------------------------------------------

test('the richer counts ride in the same day document, only where non-zero', () => {
  const p = emptyPending()
  assert.equal(isEmptyPending(p), true)
  noteHour(p, 5, new Date(2026, 9, 3, 9, 30))
  noteHour(p, 5, new Date(2026, 9, 3, 9, 59))
  noteDevice(p, 'phone')
  noteAction(p, 'page1', 'control', 'f_branch')
  noteAction(p, 'page1', 'control', 'f_branch')
  noteAction(p, 'page1', 'nonsense', 'x')
  noteLoad(p, 'page1', 6200)
  noteLoad(p, 'page1', 1800)
  assert.equal(isEmptyPending(p), false)
  const patch = usagePatch(p, { uid: 'u', day: TODAY })
  assert.deepEqual(patch.hours, { '09': 10 })
  assert.deepEqual(patch.devices, { phone: 1 })
  assert.deepEqual(patch.actions, { 'page1~control~f_branch': 2 }, 'an unknown kind is not counted')
  assert.deepEqual(patch.loads, { page1: { n: 2, ms: 8000, slow: 1 } })
  // Nothing to say, nothing written.
  const bare = usagePatch({ pages: { a: { views: 1, seconds: 0 } }, widgets: {} }, { uid: 'u', day: TODAY })
  assert.equal('hours' in bare || 'actions' in bare || 'loads' in bare, false)
})

test('keys are safe whatever they were made of', () => {
  assert.equal(keyPart('Sales report.csv / Pune'), 'Sales_report_csv___Pune')
  assert.equal(keyPart(''), '_')
  assert.equal(deviceKind(390), 'phone')
  assert.equal(deviceKind(900, true), 'tablet')
  assert.equal(deviceKind(1440, true), 'desktop')
  // An absurd load time is a sleeping laptop, not a slow page.
  const p = emptyPending()
  noteLoad(p, 'x', 60 * 60 * 1000)
  assert.deepEqual(p.loads, {})
})

// --- reading it -------------------------------------------------------------------

test('weekdays are Monday-first, and changes are percentages or "new"', () => {
  assert.equal(weekdayOf('2026-10-03'), 5) // Saturday
  assert.equal(weekdayOf('2026-09-28'), 0) // Monday
  assert.equal(change(120, 100), 20)
  assert.equal(change(80, 100), -20)
  assert.equal(change(5, 0), null)
  assert.equal(change(0, 0), 0)
})

test('people fall into groups by how often they come', () => {
  assert.equal(segmentOf(16, false, 30), 'power')
  assert.equal(segmentOf(4, false, 7), 'power', 'half of a week')
  assert.equal(segmentOf(5, false, 30), 'regular')
  assert.equal(segmentOf(2, false, 30), 'occasional')
  assert.equal(segmentOf(0, true, 30), 'lapsed')
  assert.equal(segmentOf(0, false, 30), 'never')
})

const pages = [
  {
    id: 'p1',
    name: 'Sales',
    widgets: [{ id: 'w1', title: 'Total' }, { id: 'w2', title: 'Deep table' }, { id: 'w3', title: 'Old chart' }],
    controls: [
      { id: 'f1', kind: 'select', label: 'Branch' },
      { id: 'f2', kind: 'select', label: 'Model' },
      { id: 'f3', label: 'Colour' },
      { id: 'f4', label: 'Year' },
    ],
  },
  { id: 'p2', name: 'Forgotten', widgets: [] },
]
const people = [
  { id: 'a', name: 'Asha' },
  { id: 'b', name: 'Bala' },
  { id: 'c', name: 'Chitra' },
  { id: 'adm', name: 'Admin', role: 'admin' },
]

// Asha comes every day; Bala came last period only; Chitra never.
const day = (n) => new Date(Date.UTC(2026, 9, 3 - n)).toISOString().slice(0, 10)
const docs = []
for (let n = 0; n < 14; n++) {
  docs.push({
    uid: 'a',
    day: day(n),
    pages: { p1: { views: 3, seconds: 120, lastAt: `${day(n)}T10:00:00Z` } },
    widgets: { 'p1~w1': { seen: 3, used: 1 } },
    hours: { 10: 100, 11: 20 },
    devices: { phone: 2, desktop: 1 },
    actions: { 'p1~control~f1': 2, 'p1~drill~chart_w1': 1 },
    loads: { p1: { n: 3, ms: 15000, slow: 1 } },
  })
}
for (let n = 14; n < 20; n++) docs.push({ uid: 'b', day: day(n), pages: { p1: { views: 1, seconds: 30 } } })
docs.push({ uid: 'adm', day: day(0), admin: true, pages: { p1: { views: 50, seconds: 999 } } })
const report = analyseUsage(docs, { days: 14, today: TODAY, pages, people })

test('totals, against the period before, without the admins', () => {
  assert.equal(report.totals.views, 42)
  assert.equal(report.previousTotals.views, 6)
  assert.equal(report.deltas.views, 600)
  assert.equal(report.totals.activeUsers, 1)
  assert.equal(report.totals.stickiness, 100, 'Asha is in every day')
})

test('the week, the screens, the people', () => {
  assert.equal(report.peak.hour, 10)
  assert.ok(report.heat.flat().some((s) => s > 0))
  assert.equal(report.devices.phone, 28)
  assert.equal(report.segments.power, 1)
  assert.equal(report.segments.lapsed, 1, 'Bala')
  assert.equal(report.segments.never, 1, 'Chitra')
  assert.equal(report.people.find((p) => p.uid === 'adm'), undefined)
})

test('actions are named after what was touched', () => {
  const branch = report.actions.find((a) => a.kind === 'control')
  assert.equal(branch.name, 'Branch')
  assert.equal(branch.count, 28)
  const drill = report.actions.find((a) => a.kind === 'drill')
  assert.equal(drill.name, 'Total', 'a drill id is traced back to its widget')
  assert.ok(report.idleControls.some((c) => c.name === 'Model'))
})

test('speed, and the things worth doing', () => {
  assert.equal(report.speed[0].avgMs, 5000)
  assert.equal(report.speed[0].slowShare, 33)
  const text = report.insights.map((i) => i.text).join('\n')
  assert.match(text, /Forgotten/)
  assert.match(text, /takes 5\.0s to load/)
  assert.match(text, /used it in the period before and not in this one/)
  assert.match(text, /visits are on phones/)
  assert.match(text, /Busiest on/)
  assert.match(text, /filters on opened pages were never used/)
  assert.equal(report.coverage.enough, true)
})

test('conclusions from the fuller record wait until there is a week of it', () => {
  const thin = docs.map((d, i) => (i > 2 ? { ...d, hours: undefined, devices: undefined, actions: undefined, loads: undefined } : d))
  const early = analyseUsage(thin, { days: 14, today: TODAY, pages, people })
  assert.equal(early.coverage.enough, false)
  const text = early.insights.map((i) => i.text).join('\n')
  assert.doesNotMatch(text, /never used/)
  assert.doesNotMatch(text, /never scrolled to/)
})

test('a report downloads as CSV', () => {
  const csv = toCsv([{ n: 'Pune, West', v: 3 }], [
    { label: 'Name', value: (r) => r.n },
    { label: 'Views', value: (r) => r.v },
  ])
  assert.equal(csv, 'Name,Views\n"Pune, West",3')
})

// --- the page wires it up ---------------------------------------------------------

test('the page announces what people do, and the tracker listens', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  for (const kind of ['control', 'button', 'drill', 'wcontrol', 'search', 'load']) {
    assert.ok(dash.includes(`reportUsage('${kind}'`), kind)
  }
  assert.ok(read('../components/ExportButton.jsx').includes("reportUsage('export', name)"))
  const tracker = read('../hooks/useUsageTracker.js')
  assert.ok(tracker.includes('window.addEventListener(USAGE_EVENT, heard)'))
  // Widgets drawn after the page are watched too, and a tall one can be seen.
  assert.ok(tracker.includes('new MutationObserver('))
  assert.ok(tracker.includes('entry.intersectionRect.height >= view * 0.4'))
})
