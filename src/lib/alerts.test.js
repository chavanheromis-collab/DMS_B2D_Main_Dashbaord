import test from 'node:test'
import assert from 'node:assert/strict'

import {
  addDays,
  alertMessage,
  alertProblem,
  describeAlert,
  emptyAlert,
  evaluateAlert,
  isDue,
  nextState,
  periodRange,
  todayIn,
} from './alerts.js'

const base = (patch = {}) => ({ ...emptyAlert('main'), name: 'Pending', ref: 's::Leads', to: ['u1'], ...patch })

const leads = [
  { Status: 'Pending', Amount: '100', Date: '10/06/2026' },
  { Status: 'Pending', Amount: '200', Date: '11/06/2026' },
  { Status: 'Done', Amount: '300', Date: '11/06/2026' },
  { Status: 'Pending', Amount: '50', Date: '12/06/2026' },
]
// Noon in India on 12 June 2026.
const now = new Date('2026-06-12T06:30:00Z')

test('a threshold on a count, narrowed by conditions', () => {
  const alert = base({
    conditions: [{ column: 'Status', operator: 'equals', value: 'Pending' }],
    op: '>',
    threshold: 2,
  })
  const r = evaluateAlert(alert, leads, { now })
  assert.equal(r.value, 3)
  assert.equal(r.tripped, true)
  assert.match(r.text, /^Pending: 3 — is above 2/)
})

test('a threshold on a sum that is not crossed', () => {
  const r = evaluateAlert(base({ measure: 'sum', column: 'Amount', op: '>=', threshold: 1000 }), leads, { now })
  assert.equal(r.value, 650)
  assert.equal(r.tripped, false)
})

test('"down 20% vs yesterday" compares today with yesterday', () => {
  const alert = base({ name: 'Sales', kind: 'change', measure: 'sum', column: 'Amount', period: 'today', dateColumn: 'Date', pct: 20 })
  const r = evaluateAlert(alert, leads, { now })
  assert.equal(r.value, 50)
  assert.equal(r.previous, 500)
  assert.equal(Math.round(r.changePct), -90)
  assert.equal(r.tripped, true)
  assert.match(r.text, /down 90% vs yesterday \(500\)/)
  assert.equal(r.periodKey, 'today:2026-06-12')
})

test('a rise does not trip a "down" alert; "either" catches both', () => {
  const rows = [{ Amount: '100', Date: '11/06/2026' }, { Amount: '300', Date: '12/06/2026' }]
  const down = base({ kind: 'change', measure: 'sum', column: 'Amount', period: 'today', dateColumn: 'Date', pct: 20 })
  assert.equal(evaluateAlert(down, rows, { now }).tripped, false)
  assert.equal(evaluateAlert({ ...down, direction: 'up' }, rows, { now }).tripped, true)
  assert.equal(evaluateAlert({ ...down, direction: 'either' }, rows, { now }).tripped, true)
})

test('nothing to compare with never trips', () => {
  const rows = [{ Amount: '100', Date: '12/06/2026' }]
  const alert = base({ kind: 'change', measure: 'sum', column: 'Amount', period: 'today', dateColumn: 'Date', direction: 'either', pct: 1 })
  const r = evaluateAlert(alert, rows, { now })
  assert.equal(r.changePct, null)
  assert.equal(r.tripped, false)
})

test('"today" is the business\'s day, not the server\'s', () => {
  // 20:00 UTC on the 11th is already the 12th in India.
  assert.equal(todayIn('Asia/Kolkata', new Date('2026-06-11T20:00:00Z')), '2026-06-12')
})

test('periods compare like with like', () => {
  assert.deepEqual(periodRange('yesterday', '2026-06-12'), { current: ['2026-06-11', '2026-06-11'], previous: ['2026-06-10', '2026-06-10'] })
  // 12 June 2026 is a Friday: Monday the 8th to today, against the 1st to the 5th.
  assert.deepEqual(periodRange('week', '2026-06-12'), { current: ['2026-06-08', '2026-06-12'], previous: ['2026-06-01', '2026-06-05'] })
  // 31 March against the last day February has.
  assert.deepEqual(periodRange('month', '2026-03-31'), { current: ['2026-03-01', '2026-03-31'], previous: ['2026-02-01', '2026-02-28'] })
  assert.deepEqual(periodRange('month', '2026-01-15').previous, ['2025-12-01', '2025-12-15'])
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
})

test('fires once per crossing, re-arms when it comes back, and each new period', () => {
  const tripped = { tripped: true, periodKey: 'all', value: 60 }
  const first = nextState(null, tripped, now)
  assert.equal(first.fire, true)
  assert.equal(nextState(first.state, tripped, now).fire, false, 'still over: no second message')
  const back = nextState(first.state, { tripped: false, periodKey: 'all', value: 40 }, now)
  assert.equal(back.fire, false)
  assert.equal(nextState(back.state, tripped, now).fire, true, 'crossed again')
  const today = nextState(null, { tripped: true, periodKey: 'today:2026-06-11' }, now)
  assert.equal(nextState(today.state, { tripped: true, periodKey: 'today:2026-06-12' }, now).fire, true, 'a new day')
})

test('an alert that cannot be checked says why and never fires', () => {
  assert.equal(alertProblem(base({ ref: '' })), 'Pick the tab it watches')
  assert.match(alertProblem(base({ kind: 'change' })), /period/)
  assert.match(alertProblem(base({ measure: 'sum', column: '' })), /column/)
  assert.match(alertProblem(base({ to: [] })), /who/)
  assert.equal(alertProblem(base({ audience: 'all', to: [] })), '')
  const r = evaluateAlert(base({ ref: '' }), leads, { now })
  assert.equal(r.tripped, false)
  assert.equal(nextState(null, r, now).fire, false)
})

test('due by its own interval, never when switched off', () => {
  const t = Date.parse('2026-06-12T06:30:00Z')
  assert.equal(isDue(base(), t), true)
  assert.equal(isDue(base({ state: { checkedAt: '2026-06-12T06:25:00Z' } }), t), false)
  assert.equal(isDue(base({ state: { checkedAt: '2026-06-12T06:14:00Z' } }), t), true)
  assert.equal(isDue(base({ enabled: false }), t), false)
})

test('the message is shaped like a person\'s and lands in the right inboxes', () => {
  const m = alertMessage(base({ to: ['u1', 'u1', 'u2'] }), { text: 'Pending: 3', value: 3 }, now)
  assert.equal(m.from, 'alerts')
  assert.deepEqual(m.to, ['u1', 'u2'])
  assert.equal(m.audience, 'people')
  assert.equal(m.tone, 'seen')
  assert.deepEqual([m.readBy, m.dismissedBy, m.replies], [[], [], []])
  const all = alertMessage(base({ audience: 'all', space: 'sp2' }), { text: 'x', value: 1 }, now)
  assert.deepEqual([all.to, all.space], [[], 'sp2'])
})

test('described in one line', () => {
  assert.equal(describeAlert(base({ op: '>', threshold: 50 }), () => 'Leads'), 'Leads · Number of rows is above 50')
})

// --- where they land, and who checks them -----------------------------------

import fs from 'node:fs'
import path from 'node:path'
import { ALERTS, conversationIdOf, conversationsFor, kindOf, membersOf, titleOf } from './conversations.js'

test('alerts get their own read-only thread in the chat', () => {
  const m = { ...alertMessage(base({ to: ['u1', 'u2'] }), { text: 'Pending: 3', value: 3 }, now), id: 'm1' }
  assert.equal(conversationIdOf(m, 'u1'), ALERTS, 'not a conversation between u1 and u2')
  assert.equal(kindOf(ALERTS), 'alerts')
  assert.deepEqual(membersOf(ALERTS), [])
  assert.equal(titleOf(ALERTS), '🔔 Alerts')
  assert.equal(conversationsFor([m], 'u1')[0].unread, 1)
  const chat = fs.readFileSync(path.join(process.cwd(), 'src/components/Conversations.jsx'), 'utf8')
  assert.ok(chat.includes('{id === ALERTS ? ('), 'no box to type into')
})

test('the server claims an alert before checking it, so many tabs send one message', () => {
  const api = fs.readFileSync(path.join(process.cwd(), 'api/alerts.js'), 'utf8')
  assert.ok(api.includes('adminDb.runTransaction'))
  assert.ok(api.includes('if (!isDue(alert, now.getTime())) return null'))
  assert.ok(api.includes("requireApproved(req)"), 'only people who have been let in may ask')
  assert.ok(api.includes("if (!isAdmin) return res.status(403)"), 'testing is for admins')
  const shell = fs.readFileSync(path.join(process.cwd(), 'src/components/AppShell.jsx'), 'utf8')
  assert.ok(shell.includes('useAlertPulse()'))
})
