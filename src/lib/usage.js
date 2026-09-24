// ---------------------------------------------------------------------
// Who opens what, and which widgets nobody uses
// ---------------------------------------------------------------------
// A dashboard grows. Every request adds a page or a widget and nothing ever
// takes one away, because nobody can tell which of them are read. This is
// the record that tells them.
//
// ONE DOCUMENT PER PERSON PER DAY -- usage/{uid}_{YYYY-MM-DD}. Not one per
// visit: a person who opens a page forty times a day would be forty
// documents, forty writes, and forty reads for every admin who looks. Each
// open tab keeps its counts in memory and adds them in with a single merge
// about once a minute.
//
// What is counted, per page and per widget:
//
//   A VIEW       -- the page was opened.
//   TIME         -- seconds it was on screen, in a visible tab, with
//                   somebody moving or typing in the last two minutes. A
//                   tab left open overnight is not eight hours of reading.
//   SEEN         -- the widget was on screen for a second or more, once per
//                   visit. A widget at the bottom of a page nobody scrolls
//                   to is not "used" because the page was opened.
//   USED         -- somebody clicked, tapped or typed inside it.
//
// Nothing is recorded while an admin is editing: arranging a page is not
// reading it, and would make every widget look popular.
//
// Pure: counts in, patches and summaries out. No Firestore, no React.

export const USAGE = 'usage'

/** How long a person may sit still before the time stops counting. */
export const IDLE_AFTER_MS = 2 * 60 * 1000

/** How often counts are written, at most. */
export const FLUSH_EVERY_MS = 60 * 1000

const pad = (n) => String(n).padStart(2, '0')

/** Today, in this browser's own calendar. */
export function dayKey(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function usageDocId(uid, day) {
  return `${uid}_${day}`
}

/** A day `n` days before `day`. */
export function daysBefore(day, n) {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d) - n * 86400000)
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/**
 * Widget keys are `${pageId}~${widgetId}`: one flat map, so a widget of
 * the same id on two pages -- a duplicated page -- counts separately.
 */
export const widgetKey = (pageId, widgetId) => `${pageId}~${widgetId}`
export const splitWidgetKey = (key) => {
  const at = String(key).indexOf('~')
  return at < 0 ? [String(key), ''] : [key.slice(0, at), key.slice(at + 1)]
}

/** An empty set of counts waiting to be written. */
export function emptyPending() {
  return { pages: {}, widgets: {} }
}

export function isEmptyPending(p) {
  return !p || (Object.keys(p.pages || {}).length === 0 && Object.keys(p.widgets || {}).length === 0)
}

/** Adds to one page's counts in place. */
export function notePage(pending, pageId, { views = 0, seconds = 0 } = {}) {
  if (!pageId) return pending
  const cur = pending.pages[pageId] || { views: 0, seconds: 0 }
  pending.pages[pageId] = { views: cur.views + views, seconds: cur.seconds + seconds }
  return pending
}

/** Adds to one widget's counts in place. */
export function noteWidget(pending, pageId, widgetId, { seen = 0, used = 0 } = {}) {
  if (!pageId || !widgetId) return pending
  const key = widgetKey(pageId, widgetId)
  const cur = pending.widgets[key] || { seen: 0, used: 0 }
  pending.widgets[key] = { seen: cur.seen + seen, used: cur.used + used }
  return pending
}

/**
 * The counts as a merge patch. `inc(n)` is Firestore's increment -- passed
 * in so this file never imports the SDK, and so a test can see the numbers.
 * Zeroes are left out: an increment by nothing is still a write of a field.
 */
export function usagePatch(pending, { uid, day, space, admin = false, now = new Date() }, inc = (n) => n) {
  const pages = {}
  for (const [id, c] of Object.entries(pending?.pages || {})) {
    const entry = { lastAt: now.toISOString() }
    if (c.views) entry.views = inc(c.views)
    if (c.seconds) entry.seconds = inc(Math.round(c.seconds))
    pages[id] = entry
  }
  const widgets = {}
  for (const [key, c] of Object.entries(pending?.widgets || {})) {
    const entry = {}
    if (c.seen) entry.seen = inc(c.seen)
    if (c.used) entry.used = inc(c.used)
    if (Object.keys(entry).length) widgets[key] = entry
  }
  return { uid, day, space: space || 'main', admin: admin === true, updatedAt: now.toISOString(), pages, widgets }
}

// --- reading it back --------------------------------------------------------

/**
 * Everything the admin screen shows, from a range of day documents.
 *
 * `pages` is this dashboard's pages (with their widgets), `people` the
 * user list. Pages and widgets that were never touched are listed too --
 * those are the answer to "what can we take away".
 */
export function summariseUsage(docs, { pages = [], people = [], includeAdmins = false, space = null } = {}) {
  const peopleById = Object.fromEntries((people || []).map((p) => [p.id, p]))
  const pageIds = new Set(pages.map((p) => p.id))
  const perPage = {}
  const perUser = {}
  const perWidget = {}
  const perDay = {}
  let totalViews = 0
  let totalSeconds = 0

  for (const d of docs || []) {
    if (!d) continue
    if (!includeAdmins && (d.admin === true || peopleById[d.uid]?.role === 'admin')) continue
    if (space && (d.space || 'main') !== space) continue
    const uid = d.uid
    for (const [pageId, c] of Object.entries(d.pages || {})) {
      if (pageIds.size && !pageIds.has(pageId)) continue
      const views = Number(c?.views) || 0
      const seconds = Number(c?.seconds) || 0
      const p = (perPage[pageId] ||= { views: 0, seconds: 0, users: new Set(), lastAt: '' })
      p.views += views
      p.seconds += seconds
      p.users.add(uid)
      if ((c?.lastAt || '') > p.lastAt) p.lastAt = c.lastAt
      const u = (perUser[uid] ||= { views: 0, seconds: 0, pages: {}, lastAt: '', days: new Set() })
      u.views += views
      u.seconds += seconds
      u.pages[pageId] = (u.pages[pageId] || 0) + views
      u.days.add(d.day)
      if ((c?.lastAt || '') > u.lastAt) u.lastAt = c.lastAt
      perDay[d.day] = (perDay[d.day] || 0) + views
      totalViews += views
      totalSeconds += seconds
    }
    for (const [key, c] of Object.entries(d.widgets || {})) {
      const w = (perWidget[key] ||= { seen: 0, used: 0, users: new Set() })
      w.seen += Number(c?.seen) || 0
      w.used += Number(c?.used) || 0
      if ((Number(c?.used) || 0) > 0) w.users.add(uid)
    }
  }

  const pageRows = pages
    .map((page) => {
      const p = perPage[page.id]
      const widgets = (page.widgets || [])
        .filter((w) => w && w.id)
        .map((w) => {
          const c = perWidget[widgetKey(page.id, w.id)] || { seen: 0, used: 0, users: new Set() }
          return {
            id: w.id,
            title: w.title || w.type || 'Widget',
            type: w.type,
            seen: c.seen,
            used: c.used,
            users: c.users.size,
          }
        })
      return {
        id: page.id,
        name: page.name || 'Page',
        icon: page.icon || '📊',
        views: p?.views || 0,
        seconds: p?.seconds || 0,
        users: p ? p.users.size : 0,
        lastAt: p?.lastAt || '',
        avgSeconds: p?.views ? Math.round(p.seconds / p.views) : 0,
        widgets,
        unusedWidgets: widgets.filter((w) => w.used === 0),
        unseenWidgets: widgets.filter((w) => w.seen === 0),
      }
    })
    .sort((a, b) => b.views - a.views || a.name.localeCompare(b.name))

  const pageName = Object.fromEntries(pages.map((p) => [p.id, p.name || 'Page']))
  const userRows = Object.entries(perUser)
    .map(([uid, u]) => {
      const top = Object.entries(u.pages).sort((a, b) => b[1] - a[1])[0]
      const person = peopleById[uid]
      return {
        uid,
        name: person?.name || person?.email || 'Someone',
        email: person?.email || '',
        views: u.views,
        seconds: u.seconds,
        activeDays: u.days.size,
        lastAt: u.lastAt,
        topPage: top ? pageName[top[0]] || 'Page' : '',
      }
    })
    .sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)))

  // People who could have and did not: everybody listed who never appears.
  const idle = (people || [])
    .filter((p) => (includeAdmins || p.role !== 'admin') && !perUser[p.id])
    .map((p) => ({ uid: p.id, name: p.name || p.email || 'Someone', email: p.email || '' }))

  return {
    totals: {
      views: totalViews,
      seconds: totalSeconds,
      activeUsers: Object.keys(perUser).length,
      pagesOpened: pageRows.filter((p) => p.views > 0).length,
      pages: pageRows.length,
      unusedWidgets: pageRows.reduce((n, p) => n + p.unusedWidgets.length, 0),
      widgets: pageRows.reduce((n, p) => n + p.widgets.length, 0),
    },
    pages: pageRows,
    users: userRows,
    idle,
    perDay,
  }
}

/** Seconds as "3h 20m", "4m", "35s". */
export function shortDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h}h ${rest}m` : `${h}h`
}
