import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { CHAT_HANDOFF_KEY, elsewhereFor, elsewhereTotal, requestChat, takeChat } from './chatElsewhere.js'
import { notificationFor } from './notify.js'

const spaces = [
  { id: 'main', name: 'Main' },
  { id: 'sales', name: 'Sales' },
  { id: 'ops', name: 'Ops' },
]
const msg = (id, patch) => ({ id, from: 'u2', audience: 'people', to: ['u2', 'me'], readBy: [], dismissedBy: [], replies: [], createdAt: `2026-06-0${id.length}T10:00:00Z`, ...patch })

test('counts what is waiting in the other dashboards this person may open', () => {
  const messages = [
    msg('a', { space: 'sales' }),
    msg('bb', { space: 'sales', tone: 'ask' }),
    msg('ccc', { space: 'sales', readBy: ['me'] }), // read, asked nothing: not waiting
    msg('dddd', { space: 'ops', readBy: ['me'], tone: 'ask' }), // read but unanswered: waiting
    msg('e', { space: 'main' }), // the one on screen: the bell's business
    msg('f', { space: 'secret' }), // a dashboard they cannot open
    msg('g', { space: 'sales', from: 'me' }), // their own
    { id: 'h', from: 'u2', audience: 'all', space: 'ops', readBy: [], replies: [], createdAt: '2026-06-09T00:00:00Z' },
  ]
  const rows = elsewhereFor(messages, 'me', 'main', spaces)
  assert.deepEqual(
    rows.map((r) => [r.spaceId, r.name, r.count, r.owed]),
    [
      // Level on count, so the one with the newest message first.
      ['ops', 'Ops', 2, 1],
      ['sales', 'Sales', 2, 1],
    ]
  )
  assert.equal(elsewhereTotal(rows), 4)
  assert.deepEqual(elsewhereFor(messages, 'me', 'sales', spaces).map((r) => r.spaceId), ['ops', 'main'])
})

test('a message from before dashboards had chats counts as the first dashboard\'s', () => {
  const rows = elsewhereFor([msg('a', {})], 'me', 'sales', spaces)
  assert.deepEqual(rows.map((r) => r.spaceId), ['main'])
})

function memory() {
  const bag = {}
  return {
    getItem: (k) => (k in bag ? bag[k] : null),
    setItem: (k, v) => {
      bag[k] = String(v)
    },
    removeItem: (k) => {
      delete bag[k]
    },
    bag,
  }
}

test('"open that chat" survives the switch, once, and only in that dashboard', () => {
  const storage = memory()
  requestChat('sales', 'u2', { storage, now: 1000 })
  assert.equal(takeChat('ops', { storage, now: 1500 }), null, 'another dashboard leaves it alone')
  assert.deepEqual(takeChat('sales', { storage, now: 2000 }), { conversationId: 'u2' })
  assert.equal(takeChat('sales', { storage, now: 2100 }), null, 'honoured once')
  requestChat('sales', null, { storage, now: 0 })
  assert.equal(takeChat('sales', { storage, now: 10 * 60 * 1000 }), null, 'a stale request is dropped')
  assert.equal(CHAT_HANDOFF_KEY in storage.bag, false)
})

test('a notification from another dashboard says which', () => {
  const { title } = notificationFor({ id: 'm', from: 'u2', fromName: 'Ravi', to: ['me', 'u2'], body: 'hi' }, {}, { uid: 'me', dashboard: 'Sales' })
  assert.equal(title, 'Ravi — in Sales')
})

test('the message centre is told which dashboards may be opened, and goes there chat open', () => {
  const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
  const shell = read('src/components/AppShell.jsx')
  assert.ok(shell.includes('<MessageCenter spaces={spaces} />'))
  const centre = read('src/components/MessageCenter.jsx')
  assert.ok(centre.includes('requestChat(targetSpace, conversationId)'))
  assert.ok(centre.includes('navigate(`/s/${targetSpace}`)'))
  assert.ok(centre.includes('const request = takeChat(spaceId)'))
  assert.ok(centre.includes('openElsewhere(from, conversationIdOf(event.message, uid))'), 'a notification click goes there')
  const chat = read('src/components/Conversations.jsx')
  assert.ok(chat.includes('const [openId, setOpenId] = useState(initialId)'))
})
