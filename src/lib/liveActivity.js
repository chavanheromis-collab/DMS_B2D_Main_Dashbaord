// ---------------------------------------------------------------------
// What each person is using right now
// ---------------------------------------------------------------------
// The usage record says what happened over days. This is the other
// question an admin asks: who is in the dashboard at this moment, on which
// page, looking at which widget.
//
// ONE DOCUMENT PER PERSON -- activity/{uid} -- overwritten, never added to,
// so it costs nothing to keep. Written only when something worth saying
// changes (the page, the widget in focus, active → idle → away) and
// otherwise once every 45 seconds so a quiet reader still reads as here.
// Readable by admins only (firestore.rules): where a colleague is looking
// is not something every colleague needs to see.
//
// "The widget in focus" is the one last clicked or typed into, for two
// minutes; after that, the one taking up most of the screen.
//
// Pure.

export const ACTIVITY = 'activity'

/** A heartbeat while nothing changes. */
export const ACTIVITY_BEAT_MS = 45 * 1000
/** The smallest gap between two writes, however much changes. */
export const ACTIVITY_MIN_GAP_MS = 4 * 1000
/** A click keeps its widget "in focus" for this long. */
export const FOCUS_HOLD_MS = 2 * 60 * 1000
/** No movement for this long is idle. */
export const ACTIVITY_IDLE_MS = 2 * 60 * 1000
/** A record older than this is somebody who has gone. */
export const ACTIVITY_STALE_MS = 3 * 60 * 1000

/**
 * The widget somebody is on: the one they last touched, while that is
 * recent, otherwise whichever fills most of the screen.
 * `visible` is Map(widgetId → pixels of it on screen).
 */
export function focusWidget(visible, lastUsed, now = Date.now()) {
  if (lastUsed?.id && now - lastUsed.at <= FOCUS_HOLD_MS) return lastUsed.id
  let best = ''
  let most = 0
  for (const [id, px] of visible || []) {
    if (px > most) {
      most = px
      best = id
    }
  }
  return best
}

/** active, idle (still, tab in front) or away (tab hidden). */
export function activityState({ hidden = false, lastActive = 0, now = Date.now() } = {}) {
  if (hidden) return 'away'
  return now - lastActive > ACTIVITY_IDLE_MS ? 'idle' : 'active'
}

/** A title fit to show: a live title's formulas taken out. */
export function plainTitle(title) {
  return String(title || '')
    .replace(/\{\{|\}\}/g, '')
    .replace(/\{[^{}]*\}/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** What changing means: a different page, widget, state or mode. */
export const activitySignature = (a) =>
  [a?.space, a?.pageId, a?.widgetId, a?.state, a?.mode].map((v) => v ?? '').join('|')

/**
 * Should this be written now? On a change (but never twice within the
 * minimum gap), or when the heartbeat is due.
 */
export function shouldWriteActivity(next, last, now = Date.now()) {
  if (!next?.pageId) return false
  if (!last) return true
  const gap = now - (last.at || 0)
  if (gap < ACTIVITY_MIN_GAP_MS) return false
  if (activitySignature(next) !== activitySignature(last)) return true
  return gap >= ACTIVITY_BEAT_MS
}

/**
 * The live list for the admin: who is here, freshest first, with gone
 * people dropped. `docs` are activity records with `at` as a millisecond
 * time (the page converts the server's timestamp).
 */
export function liveList(docs, { now = Date.now(), people = {}, includeAdmins = false } = {}) {
  return (docs || [])
    .filter((d) => d && d.uid && d.state !== 'closed' && Number.isFinite(d.at) && now - d.at <= ACTIVITY_STALE_MS)
    .filter((d) => includeAdmins || !(d.admin || people[d.uid]?.role === 'admin'))
    .map((d) => ({
      ...d,
      name: people[d.uid]?.name || people[d.uid]?.email || d.name || 'Someone',
      jobRole: people[d.uid]?.jobRole || '',
      // Seconds on this page, from when it was opened.
      onPageFor: Number.isFinite(d.pageSince) ? Math.max(0, Math.round((now - d.pageSince) / 1000)) : null,
    }))
    .sort((a, b) => {
      const order = { active: 0, idle: 1, away: 2 }
      return (order[a.state] ?? 3) - (order[b.state] ?? 3) || b.at - a.at
    })
}

/**
 * Everybody online, with what they are using where it is known.
 *
 * The live record is written by the app itself, so somebody whose open tab
 * is still running an older version of it -- most people, right after an
 * update, until they reload -- writes none. They are online all the same
 * (presence says so: it has been written for months), so they are listed,
 * marked as not yet saying which page. An empty "Live now" while six
 * people are plainly online is a screen telling the admin something false.
 *
 * `presence` docs are `{ id, presenceState, lastSeenAt }`; `isOnline(doc)`
 * is lib/presence.js's rule, passed in so this file stays free of it.
 */
/**
 * The page each person was last active on, from the usage record.
 *
 * Every version of the app writes usage/{uid}_{day} about once a minute
 * while somebody is active on a page, stamping that page's `lastAt`. So
 * for somebody whose app writes no live record yet, the newest `lastAt`
 * IS the page they are on -- and how old it is says how long since they
 * last moved on it. Returns `{ uid: { pageId, at } }`, `at` in ms.
 */
export function lastPagesFromUsage(usageDocs) {
  const out = {}
  for (const d of usageDocs || []) {
    if (!d?.uid) continue
    for (const [pageId, c] of Object.entries(d.pages || {})) {
      const at = Date.parse(c?.lastAt || '')
      if (!Number.isFinite(at)) continue
      if (!out[d.uid] || at > out[d.uid].at) out[d.uid] = { pageId, at }
    }
  }
  return out
}

/** Active within this long, by the usage record: they are using it now. */
export const USAGE_ACTIVE_MS = 3 * 60 * 1000

export function mergeLive(
  activityDocs,
  presenceDocs,
  { now = Date.now(), people = {}, includeAdmins = false, isOnline, lastPages = {}, pageInfo = () => null } = {}
) {
  const known = liveList(activityDocs, { now, people, includeAdmins })
  const have = new Set(known.map((a) => a.uid))
  const extra = []
  for (const p of presenceDocs || []) {
    const uid = p?.uid || p?.id
    if (!uid || have.has(uid)) continue
    if (!(isOnline ? isOnline(p) : p.presenceState === 'open')) continue
    if (!includeAdmins && people[uid]?.role === 'admin') continue
    const base = {
      uid,
      name: people[uid]?.name || people[uid]?.email || 'Someone',
      jobRole: people[uid]?.jobRole || '',
      at: p.lastSeenMs || now,
      onPageFor: null,
    }
    // Their page from the usage record, if today has one.
    const last = lastPages[uid]
    const info = last ? pageInfo(last.pageId) : null
    if (last) {
      const quiet = now - last.at
      extra.push({
        ...base,
        fromUsage: true,
        pageId: last.pageId,
        pageName: info?.pageName || 'A page',
        spaceName: info?.spaceName || '',
        space: info?.space || '',
        // Moving on it in the last few minutes is using it; otherwise the
        // tab is open and they have stepped away from it.
        state: quiet <= USAGE_ACTIVE_MS ? 'active' : 'idle',
        lastActiveAt: last.at,
        widgetTitle: '',
        mode: 'viewing',
      })
    } else {
      extra.push({ ...base, unknown: true, state: 'online' })
    }
  }
  const order = { active: 0, idle: 1, away: 2, online: 3 }
  return [...known, ...extra].sort(
    (a, b) => (order[a.state] ?? 4) - (order[b.state] ?? 4) || (b.lastActiveAt || b.at || 0) - (a.lastActiveAt || a.at || 0)
  )
}
