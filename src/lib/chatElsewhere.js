// ---------------------------------------------------------------------
// Messages waiting in your OTHER dashboards
// ---------------------------------------------------------------------
// Each dashboard has its own chats (see `messageHere` in lib/membership.js).
// Somebody who works in two of them must still hear about a message in the
// one they are not looking at -- otherwise a question in Sales waits until
// they happen to wander over there.
//
// So: a count per other dashboard they may open, and a way to get there
// with the chat already open. The way there crosses a navigation -- the
// page, the sidebar and the message centre are all rebuilt for the new
// dashboard -- so the request to open the chat is handed over through
// sessionStorage and picked up by the message centre that arrives.
//
// Pure apart from the storage it is handed.

import { messageSpace } from './membership.js'
import { addressedTo, isRead, needsReplyFrom } from './messages.js'

/**
 * `[{ spaceId, name, count, owed, latestAt }]` -- one per OTHER dashboard
 * this person may open that has something waiting for them, busiest first.
 *
 * WAITING means the same as on the bell: not opened yet, or a question
 * opened and not answered. Dashboards they cannot open are left out: a
 * message there is not one they can act on, and naming the dashboard would
 * be telling them it exists.
 */
export function elsewhereFor(messages, uid, spaceId, spaces = []) {
  if (!uid) return []
  const here = spaceId || 'main'
  const names = new Map((spaces || []).map((s) => [s.id, s.name || 'Dashboard']))
  const by = new Map()
  for (const m of messages || []) {
    const space = messageSpace(m)
    if (space === here || !names.has(space)) continue
    if (!addressedTo(m, uid) || m.from === uid) continue
    const owed = needsReplyFrom(m, uid)
    if (isRead(m, uid) && !owed) continue
    const row = by.get(space) || { spaceId: space, name: names.get(space), count: 0, owed: 0, latestAt: '' }
    row.count += 1
    if (owed) row.owed += 1
    if (String(m.createdAt || '') > row.latestAt) row.latestAt = String(m.createdAt || '')
    by.set(space, row)
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.latestAt.localeCompare(a.latestAt))
}

/** Every waiting message elsewhere, added up -- for the bell's second badge. */
export function elsewhereTotal(rows) {
  return (rows || []).reduce((n, r) => n + r.count, 0)
}

// --- handing "open the chat" across a navigation ------------------------------

export const CHAT_HANDOFF_KEY = 'dash_open_chat'
/** A request not picked up within this long is stale -- a back button, a crash. */
export const HANDOFF_TTL_MS = 2 * 60 * 1000

const store = (storage) => {
  if (storage) return storage
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

/** Asks the message centre in `spaceId` to open, on this conversation if given. */
export function requestChat(spaceId, conversationId = null, { storage, now = Date.now() } = {}) {
  try {
    store(storage)?.setItem(CHAT_HANDOFF_KEY, JSON.stringify({ spaceId, conversationId, at: now }))
  } catch {
    // Without storage the dashboard still opens; the chat is one press away.
  }
}

/**
 * The request for this dashboard, if there is one -- taken, so it is
 * honoured once. A request for another dashboard is left for that one.
 */
export function takeChat(spaceId, { storage, now = Date.now() } = {}) {
  const s = store(storage)
  if (!s) return null
  let req = null
  try {
    req = JSON.parse(s.getItem(CHAT_HANDOFF_KEY) || 'null')
  } catch {
    req = null
  }
  if (!req) return null
  if (!(now - Number(req.at) < HANDOFF_TTL_MS)) {
    try {
      s.removeItem(CHAT_HANDOFF_KEY)
    } catch {}
    return null
  }
  if (req.spaceId !== (spaceId || 'main')) return null
  try {
    s.removeItem(CHAT_HANDOFF_KEY)
  } catch {}
  return { conversationId: req.conversationId || null }
}
