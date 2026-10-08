// The twenty decision visuals -- see lib/moreVisuals.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as V from './moreVisuals.js'
import { applyFilters } from './filterEngine.js'
import { makeWidget } from './newWidget.js'
import { toDate } from './dataUtils.js'
import { WIDGET_TYPES } from './config.js'

const NOW = new Date(2026, 9, 15, 18, 0) // Thursday 15 Oct 2026, 6 pm
const pad = (n) => String(n).padStart(2, '0')
const at = (daysAgo, h = 10, m = 0) => {
  const d = new Date(2026, 9, 15 - daysAgo, h, m)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const w = (o) => ({ id: 'w', tab: 'T', aggregation: 'count', ...o })
const o = { now: NOW }

test('every one is on the list, named, described, and fills itself in', () => {
  const listed = new Set(WIDGET_TYPES.map((t) => t.value))
  assert.equal(V.MORE_VISUAL_TYPES.length, 20)
  for (const type of V.MORE_VISUAL_TYPES) {
    assert.ok(listed.has(type), type)
    const made = makeWidget({ type, tab: 'S::Leads', name: 'Leads', cols: ['Enquiry Date', 'First Call Date', 'Branch', 'Mobile No', 'Amount'] })
    for (const f of V.MORE_VISUALS[type].fields) {
      if (f.kind === 'date') assert.match(made[f.key], /Date$/, `${type}.${f.key}`)
      if (f.kind === 'group') assert.equal(made[f.key], 'Branch', `${type}.${f.key}`)
      if (f.pick === 'key') assert.equal(made[f.key], 'Mobile No', `${type}: a key is a phone, never a date`)
    }
  }
  const sla = makeWidget({ type: 'sla', tab: 'S::L', name: 'L', cols: ['Enquiry Date', 'First Call Date'] })
  assert.deepEqual([sla.startColumn, sla.endColumn], ['Enquiry Date', 'First Call Date'])
})

test('an afternoon time is the afternoon', () => {
  assert.equal(toDate('05/10/2026 2:35 PM', 'DMY').getHours(), 14)
  assert.equal(toDate('05/10/2026 12:10 AM', 'DMY').getHours(), 0)
  assert.equal(toDate('05/10/2026 12:10 PM', 'DMY').getHours(), 12)
  assert.equal(toDate('05/10/2026 14:35', 'DMY').getHours(), 14)
})

test('1 today, against yesterday and the same day last week', () => {
  const rows = [at(0), at(0), at(0), at(1), at(1), at(7)].map((d) => ({ D: d }))
  const d = V.todayData(w({ dateColumn: 'D' }), rows, o)
  assert.deepEqual([d.today, d.yesterday, d.lastWeek, Math.round(d.vsYesterday)], [3, 2, 1, 50])
  assert.equal(d.series.length, 14)
  assert.equal(d.series[13], 3)
})

test('2 weekdays averaged per occurrence, so five Mondays do not win', () => {
  // Two weeks back from Thursday 15th: Mondays 5th and 12th.
  const rows = [at(10), at(3), at(3), at(3), at(0)].map((d) => ({ D: d }))
  const d = V.weekdayData(w({ dateColumn: 'D', weeks: 2 }), rows, o)
  assert.equal(d.values[0], 2, 'Mondays: 4 rows over 2 Mondays')
  assert.equal(WEEKDAY(d.best), 'Mon')
})
const WEEKDAY = (i) => V.WEEKDAY_SHORT[i]

test('3 hours of the day, and untimed cells said so', () => {
  const rows = [{ D: at(0, 14) }, { D: at(1, 14) }, { D: at(2, 9) }, { D: '05/10/2026' }]
  const d = V.clockData(w({ dateColumn: 'D' }), rows)
  assert.equal(d.values[14], 2)
  assert.equal(d.peak, 14)
  assert.equal(d.untimed, 1)
})

test('4 a streak: today not yet done does not break it; a missed day does', () => {
  const rows = []
  for (let i = 1; i <= 5; i++) for (let k = 0; k < 3; k++) rows.push({ D: at(i) })
  for (let k = 0; k < 3; k++) rows.push({ D: at(7) }) // day 6 missed, day 7 hit
  const d = V.streakData(w({ dateColumn: 'D', goal: 3, skipSundays: false }), rows, o)
  assert.equal(d.current, 5)
  assert.equal(d.best, 5)
  assert.equal(d.recent.at(-1).state, 'pending')
})

test('5 the mix now against before, in points', () => {
  const rows = [
    ...Array(3).fill({ D: at(1), M: 'A' }),
    { D: at(1), M: 'B' },
    { D: at(40), M: 'A' },
    { D: at(40), M: 'B' },
  ]
  const d = V.mixShiftData(w({ dateColumn: 'D', groupBy: 'M', days: 30 }), rows, o)
  const a = d.groups.find((g) => g.name === 'A')
  assert.deepEqual([a.shareNow, a.shareBefore, a.points], [75, 50, 25])
})

test('6 milestones: reached, next, and the way to it', () => {
  const d = V.milestonesData(w({ milestones: '10, 5, 20' }), Array(12).fill({}))
  assert.deepEqual(d.steps.map((s) => s.reached), [true, true, false])
  assert.deepEqual([d.next, d.toNext, d.progress], [20, 8, 20])
  assert.equal(V.milestonesData(w({ milestones: '' }), []).ready, false)
})

test('7 response time against a promise, with what is still open and late', () => {
  const rows = [
    { A: at(1, 10), B: at(1, 11) }, // 1 h
    { A: at(2, 10), B: at(1, 12) }, // 26 h
    { A: at(3, 10), B: '' }, // open, 3 days
    { A: at(0, 17), B: '' }, // open, 1 h
  ]
  const d = V.slaData(w({ startColumn: 'A', endColumn: 'B', slaHours: 24 }), rows, o)
  assert.deepEqual([d.done, d.within, d.open, d.openLate], [2, 1, 2, 1])
  assert.equal(d.withinPct, 50)
  assert.equal(V.hoursText(0.5), '30 min')
  assert.equal(V.hoursText(26), '26 h')
  assert.equal(V.hoursText(72), '3.0 d')
})

const branches = [...'PPPPNNNSW'].map((b) => ({ B: b, Amt: { P: '100', N: '300', S: '50', W: '10' }[b], T: { P: '4', N: '2', S: '2', W: '4' }[b] }))

test('8 each group from the average', () => {
  const d = V.divergingData(w({ groupBy: 'B' }), branches)
  assert.equal(d.base, 9 / 4)
  assert.equal(d.bars[0].name, 'P')
  assert.ok(d.bars.at(-1).diff < 0)
  assert.equal(V.divergingData(w({ groupBy: 'B', baseline: 'target', target: 3 }), branches).base, 3)
})

test('9 rank now against rank before', () => {
  const rows = [
    ...Array(3).fill({ D: at(1), B: 'X' }),
    { D: at(1), B: 'Y' },
    { D: at(40), B: 'X' },
    ...Array(2).fill({ D: at(40), B: 'Y' }),
    { D: at(1), B: 'Z' },
  ]
  const d = V.rankShiftData(w({ dateColumn: 'D', groupBy: 'B', days: 30 }), rows, o)
  const by = Object.fromEntries(d.rows.map((r) => [r.name, r]))
  assert.equal(by.X.moved, 1, 'from 2nd to 1st')
  assert.equal(by.Y.moved, -1)
  assert.equal(by.Z.moved, null, 'new this period')
})

test('10 quadrants split at the medians', () => {
  const d = V.quadrantData(w({ groupBy: 'B', yAggregation: 'sum', yColumn: 'Amt' }), branches)
  const q = Object.fromEntries(d.dots.map((x) => [x.name, x.quadrant]))
  assert.equal(q.P, 0, 'many rows and a big sum: a star')
  assert.equal(q.W, 3)
  assert.ok(d.minY < 10 && d.maxY > 900, 'the axis spans the figures, padded')
})

test('11 how much rides on the top few', () => {
  const d = V.concentrationData(w({ groupBy: 'B' }), branches)
  assert.equal(Math.round(d.top1), 44)
  assert.equal(d.n80, 3)
})

test('12 freshness: when each last added a row', () => {
  const rows = [{ B: 'P', D: at(0) }, { B: 'N', D: at(3) }, { B: 'S', D: at(9) }, { B: 'S', D: at(20) }]
  const d = V.freshnessData(w({ groupBy: 'B', dateColumn: 'D', warnDays: 2, alarmDays: 7 }), rows, o)
  assert.deepEqual(d.list.map((x) => [x.name, x.days, x.state]), [['S', 9, 'red'], ['N', 3, 'amber'], ['P', 0, 'green']])
})

test('13 each group against its own target, from a column or one number', () => {
  const d = V.groupTargetsData(w({ groupBy: 'B', targetColumn: 'T' }), branches)
  const by = Object.fromEntries(d.list.map((x) => [x.name, x.pct]))
  assert.deepEqual([by.P, by.N, by.S, by.W], [100, 150, 50, 25])
  assert.equal(d.achieved, 2)
  assert.equal(V.groupTargetsData(w({ groupBy: 'B', target: 2 }), branches).list.find((x) => x.name === 'P').pct, 200)
})

test('14 this month against last month on the same day', () => {
  const rows = [at(0), at(1), at(10), at(20), at(25), at(40)].map((d) => ({ D: d })) // 15,14,5 Oct; 25,20 Sep; 5 Sep
  const d = V.mtdData(w({ dateColumn: 'D' }), rows, o)
  assert.equal(d.mtd, 3)
  assert.equal(d.lmtd, 1, 'last month up to the 15th: the 5th')
  assert.equal(d.lastMonthTotal, 3)
  assert.equal(d.current.length, 15)
})

test('15 & 16 people who came back, and keys entered twice -- a phone written three ways is one', () => {
  const rows = [{ P: '98765 43210' }, { P: '+91-9876543210' }, { P: '9876543210' }, { P: '9000000001' }, { P: '' }]
  const r = V.repeatData(w({ keyColumn: 'P' }), rows)
  assert.deepEqual([r.people, r.repeat, r.once], [2, 1, 1])
  const d = V.duplicatesData(w({ keyColumn: 'P' }), rows)
  assert.deepEqual([d.dupes, d.extraRows, d.blank], [1, 2, 1])
})

test('17 two sides across categories, the commonest two by default', () => {
  const rows = [
    ...Array(3).fill({ M: 'Splendor', F: 'Petrol' }),
    { M: 'Splendor', F: 'CNG' },
    { M: 'Glamour', F: 'CNG' },
    { M: 'Glamour', F: 'Petrol' },
    { M: 'Glamour', F: 'EV' },
  ]
  const d = V.tornadoData(w({ groupBy: 'M', splitColumn: 'F' }), rows)
  assert.deepEqual([d.left, d.right], ['Petrol', 'CNG'])
  assert.deepEqual(d.rows.map((r) => [r.name, r.left, r.right]), [['Splendor', 3, 1], ['Glamour', 1, 1]])
})

test('18 this period against the best ever', () => {
  const rows = [...Array(4).fill({ D: at(0) }), ...Array(3).fill({ D: at(2) }), { D: at(5) }]
  const d = V.recordData(w({ dateColumn: 'D' }), rows, o)
  assert.equal(d.isRecord, true)
  assert.equal(d.rank, 1)
  const weekly = V.recordData(w({ dateColumn: 'D', grain: 'week' }), rows, o)
  assert.equal(weekly.current, 7, 'Mon 12 – today')
})

test('19 lights from thresholds, either way round', () => {
  // P has 4 rows, N 3, S and W 1 each.
  const up = V.lightsData(w({ groupBy: 'B', good: 4, warn: 3 }), branches)
  assert.deepEqual(up.list.map((x) => [x.name, x.light]), [['S', 'red'], ['W', 'red'], ['N', 'amber'], ['P', 'green']], 'reds first')
  const down = V.lightsData(w({ groupBy: 'B', highIsGood: false, good: 1, warn: 2 }), branches)
  assert.equal(down.list.find((x) => x.name === 'P').light, 'red', 'pending: 4 is bad')
  assert.equal(V.lightsData(w({ groupBy: 'B' }), branches).needsThresholds, true)
})

test('20 weeks by weekday, the future left blank', () => {
  const d = V.weekGridData(w({ dateColumn: 'D', weeks: 2 }), [{ D: at(0) }, { D: at(3) }, { D: at(7) }], o)
  assert.deepEqual(d.grid[0].cells.map((c) => c.value), [1, 0, 0, 1, null, null, null])
  assert.equal(d.grid[1].cells[3].value, 1)
})

test('a click filters the page to exactly what was clicked', () => {
  const cf = V.groupCrossFilter(w({ groupBy: 'B', type: 'lights' }), 'B', 'N')
  assert.equal(cf.id, 'lights_w')
  assert.equal(applyFilters(branches, { tab: 'T', crossFilters: [cf] }).length, 3)
})

test('drawn and edited, every one', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  const panel = read('../pages/admin/WidgetsPanel.jsx')
  for (const t of V.MORE_VISUAL_TYPES) {
    assert.ok(dash.includes(`widget.type === '${t}'`), t)
    assert.ok(panel.includes(`{widget.type === '${t}' && <SchemaEditor`), t)
  }
  assert.ok(dash.includes('if (VISUALS[type]) return VISUALS[type].height'))
})
