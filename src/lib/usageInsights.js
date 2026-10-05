// ---------------------------------------------------------------------
// Usage, read for decisions
// ---------------------------------------------------------------------
// lib/usage.js says what happened. This says what it MEANS: is use going
// up or down against the period before, when in the week people actually
// work in it, who has drifted away, which filters earn their place, which
// pages are slow enough to be abandoned -- and, at the end, a short list of
// things worth doing about it.
//
// Pure: day documents in, a report out. Two periods of documents are
// passed in together (this one and the one before it, equally long) so
// every number can say which way it is moving.

import { daysBefore, summariseUsage } from './usage.js'

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Monday-first weekday of a `YYYY-MM-DD` day. */
export function weekdayOf(day) {
  const [y, m, d] = String(day).split('-').map(Number)
  if (!y || !m || !d) return 0
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}

/** Percent change, or null when there is nothing to compare with. */
export function change(now, before) {
  const a = Number(now) || 0
  const b = Number(before) || 0
  if (b === 0) return a === 0 ? 0 : null
  return Math.round(((a - b) / b) * 100)
}

/** Who someone is, as a user of this dashboard. */
export const SEGMENTS = [
  { value: 'power', label: 'Power users', hint: 'In on at least half the days, or 15+' },
  { value: 'regular', label: 'Regulars', hint: '4 days or more' },
  { value: 'occasional', label: 'Occasional', hint: '1 to 3 days' },
  { value: 'lapsed', label: 'Drifted away', hint: 'Used it the period before, not this one' },
  { value: 'never', label: 'Never opened', hint: 'Not in either period' },
]

export function segmentOf(activeDays, activeBefore, days) {
  if (activeDays >= Math.min(15, Math.ceil(days / 2))) return 'power'
  if (activeDays >= 4) return 'regular'
  if (activeDays >= 1) return 'occasional'
  return activeBefore ? 'lapsed' : 'never'
}

const KIND_LABELS = {
  control: 'Filter changed',
  button: 'Button pressed',
  drill: 'Clicked into a chart',
  wcontrol: 'Widget control used',
  search: 'Searched',
  export: 'Downloaded',
}

/**
 * The whole report.
 *
 *   docs      day documents for BOTH periods (2 × days)
 *   days      how long one period is
 *   today     `YYYY-MM-DD`, the last day of the current period
 *   pages     this dashboard's pages, with widgets and controls
 *   people    everybody who may use it
 *   controlsOf(page)  that page's controls, for naming them
 */
export function analyseUsage(docs, { days = 30, today, pages = [], people = [], includeAdmins = false, controlsOf = (p) => p?.controls || [] } = {}) {
  const from = daysBefore(today, days - 1)
  const prevFrom = daysBefore(today, days * 2 - 1)
  const isAdminDoc = (d) => {
    const person = people.find((p) => p.id === d.uid)
    return d.admin === true || person?.role === 'admin'
  }
  const pageIds = new Set(pages.map((p) => p.id))
  // An admin's visits count only where this dashboard is shared with them:
  // `people` is the dashboard's own, and an admin of the account who is not
  // one of them is not one of its users, whatever pages they opened.
  const memberIds = new Set(people.map((p) => p.id))
  const usable = (docs || []).filter(
    (d) => d && d.day && (includeAdmins ? !isAdminDoc(d) || memberIds.has(d.uid) : !isAdminDoc(d))
  )
  const current = usable.filter((d) => d.day >= from && d.day <= today)
  const previous = usable.filter((d) => d.day >= prevFrom && d.day < from)
  // A doc is about this dashboard if it touched one of its pages.
  const touches = (d) => Object.keys(d.pages || {}).some((id) => !pageIds.size || pageIds.has(id))

  const opts = { pages, people: includeAdmins ? people : people.filter((p) => p.role !== 'admin'), includeAdmins }
  const now = summariseUsage(current, opts)
  const before = summariseUsage(previous, opts)

  // --- day by day: views, people, time --------------------------------
  const daily = {}
  for (let i = days - 1; i >= 0; i--) daily[daysBefore(today, i)] = { views: 0, users: new Set(), seconds: 0 }
  for (const d of current) {
    if (!daily[d.day] || !touches(d)) continue
    for (const [id, c] of Object.entries(d.pages || {})) {
      if (pageIds.size && !pageIds.has(id)) continue
      daily[d.day].views += Number(c?.views) || 0
      daily[d.day].seconds += Number(c?.seconds) || 0
      daily[d.day].users.add(d.uid)
    }
  }
  const dailyRows = Object.entries(daily).map(([day, v]) => ({ day, views: v.views, users: v.users.size, seconds: v.seconds }))
  const avgDaily = dailyRows.length ? dailyRows.reduce((s, r) => s + r.users, 0) / dailyRows.length : 0
  // How many of the period's people come back on a typical day.
  const stickiness = now.totals.activeUsers ? Math.round((avgDaily / now.totals.activeUsers) * 100) : 0

  // --- when in the week -----------------------------------------------
  // Active seconds by weekday and hour. Only days recorded since hours were
  // counted have them; `hourCoverage` says how many of the period's days.
  const heat = WEEKDAYS.map(() => Array(24).fill(0))
  let hourDays = 0
  const seenDays = new Set()
  for (const d of current) {
    if (!touches(d) || !d.hours) continue
    const wd = weekdayOf(d.day)
    for (const [h, s] of Object.entries(d.hours)) {
      const hour = Number(h)
      if (hour >= 0 && hour < 24) heat[wd][hour] += Number(s) || 0
    }
    if (!seenDays.has(d.day)) {
      seenDays.add(d.day)
      hourDays += 1
    }
  }
  let peak = null
  heat.forEach((row, wd) =>
    row.forEach((s, h) => {
      if (s > 0 && (!peak || s > peak.seconds)) peak = { weekday: WEEKDAYS[wd], hour: h, seconds: s }
    })
  )
  // The busiest stretch of the working day, summed across the week.
  const byHour = Array(24).fill(0)
  heat.forEach((row) => row.forEach((s, h) => (byHour[h] += s)))

  // --- devices ----------------------------------------------------------
  const devices = { desktop: 0, tablet: 0, phone: 0 }
  for (const d of current) {
    if (!touches(d)) continue
    for (const [k, n] of Object.entries(d.devices || {})) if (k in devices) devices[k] += Number(n) || 0
  }
  const deviceTotal = devices.desktop + devices.tablet + devices.phone

  // --- what people do -----------------------------------------------------
  const pageById = Object.fromEntries(pages.map((p) => [p.id, p]))
  const controlName = {}
  const widgetName = {}
  for (const p of pages) {
    for (const c of controlsOf(p) || []) if (c?.id) controlName[c.id] = c.label || c.column || 'Filter'
    for (const w of p.widgets || []) if (w?.id) widgetName[w.id] = w.title || w.type || 'Widget'
  }
  const nameFor = (kind, id) => {
    if (kind === 'control' || kind === 'button') return controlName[id] || 'A control since removed'
    if (kind === 'wcontrol') return widgetName[id] || 'A widget since removed'
    if (kind === 'drill') {
      // A drill's id is `<type>_<widgetId>` (or a stage's, longer).
      const hit = Object.keys(widgetName).find((wid) => id === wid || id.endsWith(`_${wid}`) || id.includes(`_${wid}_`))
      return hit ? widgetName[hit] : 'A widget'
    }
    if (kind === 'search') return 'Page search'
    return id.replace(/_/g, ' ') || 'Download'
  }
  const actionTotals = {}
  const actionRows = {}
  for (const d of current) {
    for (const [key, n] of Object.entries(d.actions || {})) {
      const [pageId, kind, id = ''] = key.split('~')
      if (pageIds.size && !pageIds.has(pageId)) continue
      const count = Number(n) || 0
      actionTotals[kind] = (actionTotals[kind] || 0) + count
      const k = `${pageId}~${kind}~${id}`
      const row = (actionRows[k] ||= { pageId, kind, id, count: 0, users: new Set() })
      row.count += count
      row.users.add(d.uid)
    }
  }
  const actions = Object.values(actionRows)
    .map((r) => ({
      kind: r.kind,
      kindLabel: KIND_LABELS[r.kind] || r.kind,
      name: nameFor(r.kind, r.id),
      page: pageById[r.pageId]?.name || 'Page',
      count: r.count,
      users: r.users.size,
    }))
    .sort((a, b) => b.count - a.count)
  // Page controls nobody touched, per page that was opened.
  const touchedControls = new Set(Object.values(actionRows).filter((r) => r.kind === 'control' || r.kind === 'button').map((r) => r.id))
  const idleControls = pages.flatMap((p) => {
    const opened = now.pages.find((x) => x.id === p.id)?.views || 0
    if (!opened) return []
    return (controlsOf(p) || [])
      .filter((c) => c?.id && !c.hidden && c.mode !== 'fixed' && !touchedControls.has(c.id))
      .map((c) => ({ page: p.name || 'Page', name: c.label || c.column || 'Control', views: opened }))
  })

  // --- speed -------------------------------------------------------------
  const loadAcc = {}
  for (const d of current) {
    for (const [id, c] of Object.entries(d.loads || {})) {
      if (pageIds.size && !pageIds.has(id)) continue
      const a = (loadAcc[id] ||= { n: 0, ms: 0, slow: 0 })
      a.n += Number(c?.n) || 0
      a.ms += Number(c?.ms) || 0
      a.slow += Number(c?.slow) || 0
    }
  }
  const speed = Object.entries(loadAcc)
    .filter(([, a]) => a.n > 0)
    .map(([id, a]) => ({
      id,
      name: pageById[id]?.name || 'Page',
      loads: a.n,
      avgMs: Math.round(a.ms / a.n),
      slowShare: Math.round((a.slow / a.n) * 100),
    }))
    .sort((a, b) => b.avgMs - a.avgMs)

  // --- who used what ------------------------------------------------------
  // Per person: every page they opened and every widget they looked at or
  // worked in, with when. Per widget: the people who used it. The answer to
  // "who used which page and widget", both ways round.
  const personAcc = {}
  const widgetAcc = {}
  const widgetTitle = {}
  for (const p of pages) for (const w of p.widgets || []) if (w?.id) widgetTitle[`${p.id}~${w.id}`] = { page: p.name || 'Page', title: w.title || w.type || 'Widget' }
  for (const d of current) {
    const acc = (personAcc[d.uid] ||= { pages: {}, widgets: {}, days: new Set(), hours: Array(24).fill(0) })
    let touched = false
    for (const [id, c] of Object.entries(d.pages || {})) {
      if (pageIds.size && !pageIds.has(id)) continue
      touched = true
      const pg = (acc.pages[id] ||= { views: 0, seconds: 0, lastAt: '', days: 0 })
      pg.views += Number(c?.views) || 0
      pg.seconds += Number(c?.seconds) || 0
      pg.days += 1
      if ((c?.lastAt || '') > pg.lastAt) pg.lastAt = c.lastAt
    }
    for (const [key, c] of Object.entries(d.widgets || {})) {
      if (!widgetTitle[key]) continue
      const w = (acc.widgets[key] ||= { seen: 0, used: 0, lastDay: '' })
      w.seen += Number(c?.seen) || 0
      w.used += Number(c?.used) || 0
      if (d.day > w.lastDay) w.lastDay = d.day
      const by = ((widgetAcc[key] ||= {})[d.uid] ||= { seen: 0, used: 0, lastDay: '' })
      by.seen += Number(c?.seen) || 0
      by.used += Number(c?.used) || 0
      if (d.day > by.lastDay) by.lastDay = d.day
    }
    if (touched) acc.days.add(d.day)
    for (const [h, sec] of Object.entries(d.hours || {})) if (Number(h) >= 0 && Number(h) < 24) acc.hours[Number(h)] += Number(sec) || 0
  }
  const personName = (uid) => {
    const p = people.find((x) => x.id === uid)
    return p?.name || p?.email || 'Someone'
  }
  const byPerson = Object.fromEntries(
    Object.entries(personAcc).map(([uid, a]) => [
      uid,
      {
        pages: Object.entries(a.pages)
          .map(([id, v]) => ({ id, name: pageById[id]?.name || 'Page', ...v }))
          .sort((x, y) => y.views - x.views),
        widgets: Object.entries(a.widgets)
          .map(([key, v]) => ({ key, ...widgetTitle[key], ...v }))
          .sort((x, y) => y.used - x.used || y.seen - x.seen),
        days: [...a.days].sort(),
        hours: a.hours,
      },
    ])
  )
  const widgetPeople = Object.fromEntries(
    Object.entries(widgetAcc).map(([key, map]) => [
      key,
      Object.entries(map)
        .map(([uid, v]) => ({ uid, name: personName(uid), ...v }))
        .sort((x, y) => y.used - x.used || y.seen - x.seen),
    ])
  )

  // --- people, in groups -----------------------------------------------
  const activeBefore = new Set(before.users.map((u) => u.uid))
  const nowById = Object.fromEntries(now.users.map((u) => [u.uid, u]))
  const everyone = (includeAdmins ? people : people.filter((p) => p.role !== 'admin')).map((p) => {
    const u = nowById[p.id]
    const activeDays = u?.activeDays || 0
    return {
      uid: p.id,
      name: p.name || p.email || 'Someone',
      email: p.email || '',
      jobRole: p.jobRole || '',
      views: u?.views || 0,
      seconds: u?.seconds || 0,
      activeDays,
      lastAt: u?.lastAt || '',
      topPage: u?.topPage || '',
      segment: segmentOf(activeDays, activeBefore.has(p.id), days),
      returning: Boolean(u && activeBefore.has(p.id)),
    }
  })
  // People seen in the record who are not in the list (removed since).
  for (const u of now.users) {
    if (!everyone.some((e) => e.uid === u.uid)) {
      everyone.push({ ...u, jobRole: '', segment: segmentOf(u.activeDays, activeBefore.has(u.uid), days), returning: activeBefore.has(u.uid) })
    }
  }
  const segments = Object.fromEntries(SEGMENTS.map((s) => [s.value, everyone.filter((e) => e.segment === s.value).length]))
  const newUsers = now.users.filter((u) => !activeBefore.has(u.uid)).length

  // --- the comparison ----------------------------------------------------
  const totals = {
    ...now.totals,
    avgVisitSeconds: now.totals.views ? Math.round(now.totals.seconds / now.totals.views) : 0,
    actions: Object.values(actionTotals).reduce((s, n) => s + n, 0),
    stickiness,
    newUsers,
  }
  const prevActions = previous.reduce(
    (s, d) => s + Object.entries(d.actions || {}).reduce((t, [k, n]) => t + (pageIds.has(k.split('~')[0]) ? Number(n) || 0 : 0), 0),
    0
  )
  const deltas = {
    views: change(now.totals.views, before.totals.views),
    activeUsers: change(now.totals.activeUsers, before.totals.activeUsers),
    seconds: change(now.totals.seconds, before.totals.seconds),
    actions: change(totals.actions, prevActions),
  }

  // --- how much of the period the fuller record covers ----------------------
  // Hours, screens, actions and load times -- and a working "seen" -- are
  // recorded from the upgrade on. A conclusion drawn from them ("this filter
  // is never used", "this widget is never scrolled to") is only fair once
  // there is enough of it: a filter unused on the first morning is not
  // unused.
  const fuller = new Set(current.filter((d) => d.hours || d.devices || d.actions || d.loads).map((d) => d.day))
  const coverage = { days: fuller.size, of: days, enough: fuller.size >= Math.min(7, days) }

  // --- what to do about it ---------------------------------------------------
  const insights = []
  const say = (level, text) => insights.push({ level, text })
  const neverOpened = now.pages.filter((p) => p.views === 0)
  if (neverOpened.length) {
    say('warn', `${neverOpened.length} page${neverOpened.length === 1 ? ' was' : 's were'} not opened by anyone in ${days} days: ${neverOpened.slice(0, 4).map((p) => p.name).join(', ')}${neverOpened.length > 4 ? '…' : ''}. Merge, hide or retire ${neverOpened.length === 1 ? 'it' : 'them'}.`)
  }
  for (const p of coverage.enough ? now.pages : []) {
    if (p.views < 5) continue
    const unseen = p.unseenWidgets.length
    if (unseen >= 2 || (unseen && unseen / Math.max(1, p.widgets.length) > 0.25)) {
      say('info', `On “${p.name}” (${p.views} views), ${unseen} widget${unseen === 1 ? ' is' : 's are'} never scrolled to — ${p.unseenWidgets.slice(0, 3).map((w) => w.title).join(', ')}. Move ${unseen === 1 ? 'it' : 'them'} up, or remove.`)
    }
  }
  for (const s of speed) {
    if (s.avgMs >= 4000 || s.slowShare >= 25) {
      say('warn', `“${s.name}” takes ${(s.avgMs / 1000).toFixed(1)}s to load on average${s.slowShare ? ` (${s.slowShare}% of loads over 5s)` : ''}. Fewer tabs, or a lighter first page, will help.`)
    }
  }
  if (segments.lapsed) say('warn', `${segments.lapsed} ${segments.lapsed === 1 ? 'person' : 'people'} used it in the period before and not in this one. A nudge in the message centre may bring them back.`)
  if (segments.never && segments.never >= 3) say('info', `${segments.never} people with access have not opened it in ${days * 2} days. Check they still need it — or remove their access.`)
  if (deltas.views !== null && deltas.views <= -20 && before.totals.views >= 20) say('warn', `Page views are down ${Math.abs(deltas.views)}% on the period before.`)
  if (deltas.views !== null && deltas.views >= 20 && now.totals.views >= 20) say('good', `Page views are up ${deltas.views}% on the period before.`)
  if (deviceTotal >= 20 && devices.phone / deviceTotal >= 0.3) say('info', `${Math.round((devices.phone / deviceTotal) * 100)}% of visits are on phones. Check the most opened pages in Phone preview.`)
  if (peak) say('info', `Busiest on ${peak.weekday} around ${String(peak.hour).padStart(2, '0')}:00. Make sure the sheets are fresh before then.`)
  if (coverage.enough && idleControls.length >= 3) say('info', `${idleControls.length} filters on opened pages were never used — ${idleControls.slice(0, 3).map((c) => c.name).join(', ')}. Fewer controls make the bar easier to read.`)
  if (stickiness >= 40 && now.totals.activeUsers >= 3) say('good', `${stickiness}% of this period's users are in on a typical day — a dashboard people rely on.`)

  return {
    totals,
    deltas,
    previousTotals: before.totals,
    daily: dailyRows,
    heat,
    byHour,
    hourCoverage: { days: hourDays, of: days },
    coverage,
    peak,
    devices,
    deviceTotal,
    actionTotals,
    actions,
    idleControls,
    speed,
    people: everyone.sort((a, b) => b.activeDays - a.activeDays || b.views - a.views || a.name.localeCompare(b.name)),
    segments,
    byPerson,
    widgetPeople,
    pages: now.pages,
    insights,
  }
}

/** A table as CSV text, for "download this report". */
export function toCsv(rows, columns) {
  const cell = (v) => {
    const s = String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [columns.map((c) => cell(c.label)).join(','), ...rows.map((r) => columns.map((c) => cell(c.value(r))).join(','))].join('\n')
}

