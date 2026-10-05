import { Fragment, useEffect, useMemo, useState } from 'react'
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  EyeOff,
  Lightbulb,
  MousePointerClick,
  Radio,
  RefreshCw,
  ThumbsUp,
} from 'lucide-react'
import { db } from '../../firebase'
import { usePeople } from '../../hooks/useMessages'
import { USAGE, dayKey, daysBefore, shortDuration } from '../../lib/usage'
import { SEGMENTS, WEEKDAYS, analyseUsage, toCsv } from '../../lib/usageInsights'
import { normalizeControls } from '../../lib/pageControls'
import { ACTIVITY, lastPagesFromUsage, mergeLive } from '../../lib/liveActivity'
import { grantedSpacesByUser, peopleOfDashboard } from '../../lib/membership'
import { PRESENCE_COLLECTION, presenceOf, toMillis } from '../../lib/presence'
import { Btn, SectionTabs, Toggle } from './ui.jsx'

const RANGES = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
]

function ago(iso) {
  const t = Date.parse(iso || '')
  if (!Number.isFinite(t)) return 'never'
  const mins = Math.round((Date.now() - t) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  return days < 30 ? `${days}d ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

function download(name, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** "▲ 12%" against the period before, coloured by whether up is good. */
function Delta({ value }) {
  if (value === null || value === undefined) return <span className="text-[10px] text-slate-400">new</span>
  if (value === 0) return <span className="text-[10px] text-slate-400">no change</span>
  const up = value > 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`inline-flex items-center text-[10px] font-semibold ${up ? 'text-emerald-600' : 'text-rose-600'}`}>
      <Icon size={11} />
      {Math.abs(value)}%
    </span>
  )
}

const SEGMENT_TONE = {
  power: 'bg-emerald-50 text-emerald-700',
  regular: 'bg-sky-50 text-sky-700',
  occasional: 'bg-slate-100 text-slate-600',
  lapsed: 'bg-amber-50 text-amber-700',
  never: 'bg-rose-50 text-rose-600',
}

/**
 * Who uses this dashboard, how, when -- and what to do about it. See
 * lib/usage.js for what is recorded and lib/usageInsights.js for how it
 * is read.
 *
 * Read on demand, not live: it is a report, looked at now and then, and a
 * listener over months of everybody's records would be paying for every
 * minute somebody spends on a page. Two periods are read at once so every
 * number can say which way it is moving.
 */
export default function UsagePanel({ pages, allPages = pages, spaces = [], spaceId = 'main' }) {
  const { people: everybody, byId } = usePeople()

  // THIS dashboard's people only. Dashboards are run for different teams:
  // a report about TATA that listed HERO's people as "never opened it"
  // would be a report about the wrong people. Somebody belongs here if
  // they are placed here or hold a page here; an admin only where the
  // dashboard is shared with them. See peopleOfDashboard.
  const [grantsBySpace, setGrantsBySpace] = useState(null)
  useEffect(() => {
    let live = true
    getDocs(query(collection(db, 'access'), where('canView', '==', true)))
      .then((snap) => {
        if (!live) return
        setGrantsBySpace(grantedSpacesByUser(snap.docs.map((d) => ({ id: d.id, canView: true })), allPages))
      })
      .catch(() => live && setGrantsBySpace({}))
    return () => {
      live = false
    }
  }, [allPages])
  const people = useMemo(
    () => (grantsBySpace ? peopleOfDashboard(everybody, spaceId, (uid) => grantsBySpace[uid]) : []),
    [everybody, spaceId, grantsBySpace]
  )
  const memberIds = useMemo(() => new Set(people.map((p) => p.id)), [people])
  const [days, setDays] = useState(30)
  const [docs, setDocs] = useState(null)
  const [error, setError] = useState('')
  const [includeAdmins, setIncludeAdmins] = useState(false)
  const [open, setOpen] = useState(null)
  // Opens on who is here now -- the question most often asked of it.
  const [tab, setTab] = useState('live')
  // One person opened out in People, one widget's people in Pages.
  const [person, setPerson] = useState(null)
  const [widgetOpen, setWidgetOpen] = useState(null)

  // --- live: activity/{uid}, while the tab is open ----------------------
  // A listener only while somebody is looking at it; the records are one
  // per person and overwritten, so it is a handful of documents.
  const [liveDocs, setLiveDocs] = useState(null)
  // Presence too: who is online at all, which every version of the app has
  // reported for months. Somebody still on an older version writes no live
  // record until they reload, and must not vanish from this list for that.
  const [presenceDocs, setPresenceDocs] = useState([])
  // Today's usage records, live: the page each person last moved on, which
  // every version of the app writes about once a minute. It is how somebody
  // whose app is not yet on the version that writes a live record still
  // shows which page they are watching.
  const [todayUsage, setTodayUsage] = useState([])
  const [liveError, setLiveError] = useState('')
  const [liveEverywhere, setLiveEverywhere] = useState(false)
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    if (tab !== 'live') return undefined
    setLiveError('')
    const stop = onSnapshot(
      collection(db, ACTIVITY),
      (snap) =>
        setLiveDocs(
          snap.docs.map((d) => {
            const data = d.data()
            // Our own last write shows before the server has stamped it.
            const at = data.at?.toMillis?.() ?? Date.now()
            return { ...data, uid: data.uid || d.id, at }
          })
        ),
      (e) => {
        // Unreadable live records (rules not yet deployed) still leave
        // presence: say so, and show who is online anyway.
        setLiveError(e?.message || 'Who is here could not be read')
        setLiveDocs([])
      }
    )
    const stopUsage = onSnapshot(
      // Yesterday too, so a page opened before midnight is not lost at it.
      query(collection(db, USAGE), where('day', '>=', daysBefore(dayKey(), 1))),
      (snap) => setTodayUsage(snap.docs.map((d) => d.data())),
      () => setTodayUsage([])
    )
    const stopPresence = onSnapshot(
      collection(db, PRESENCE_COLLECTION),
      (snap) => setPresenceDocs(snap.docs.map((d) => ({ id: d.id, ...d.data(), lastSeenMs: toMillis(d.data().lastSeenAt) }))),
      () => setPresenceDocs([])
    )
    // "20s ago", and people dropping off once they have gone quiet.
    const timer = setInterval(() => setTick(Date.now()), 10000)
    return () => {
      stop()
      stopUsage()
      stopPresence()
      clearInterval(timer)
    }
  }, [tab])
  const pageIdSet = useMemo(() => new Set((pages || []).map((p) => p.id)), [pages])
  const everyone = useMemo(
    () =>
      mergeLive(liveDocs || [], presenceDocs, {
        now: tick,
        people: byId,
        includeAdmins,
        isOnline: (doc) => presenceOf(doc, tick).online,
        lastPages: lastPagesFromUsage(todayUsage),
        pageInfo: (id) => {
          const page = (allPages || []).find((p) => p.id === id)
          if (!page) return null
          const space = page.space || 'main'
          return { pageName: page.name || 'Page', space, spaceName: spaces.find((sp) => sp.id === space)?.name || '' }
        },
      }),
    [liveDocs, presenceDocs, todayUsage, tick, byId, includeAdmins, allPages, spaces]
  )
  // In this dashboard: those whose page is one of its pages -- and those
  // whose page is not known yet, who could be anywhere and are shown
  // rather than hidden.
  const live = useMemo(
    () =>
      liveEverywhere
        ? everyone
        : // On one of this dashboard's pages -- or, page not known, one of
          // its people. Someone from another team who is merely online is
          // not in this dashboard.
          everyone.filter((a) => (a.pageId ? pageIdSet.has(a.pageId) : memberIds.has(a.uid))),
    [everyone, liveEverywhere, pageIdSet, memberIds]
  )
  const elsewhere = everyone.length - live.length
  const [segment, setSegment] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let live = true
    setDocs(null)
    setError('')
    // This period and the one before it, in one read.
    const from = daysBefore(dayKey(), days * 2 - 1)
    getDocs(query(collection(db, USAGE), where('day', '>=', from)))
      .then((snap) => live && setDocs(snap.docs.map((d) => d.data())))
      .catch((e) => live && setError(e?.message || 'The usage record could not be read'))
    return () => {
      live = false
    }
  }, [days, nonce])

  const report = useMemo(
    () =>
      docs &&
      grantsBySpace &&
      analyseUsage(docs, {
        days,
        today: dayKey(),
        pages,
        people,
        includeAdmins,
        controlsOf: (p) => normalizeControls(p),
      }),
    // `people` is this dashboard's: see above.
    [docs, grantsBySpace, days, pages, people, includeAdmins]
  )

  const maxViews = report ? Math.max(1, ...report.daily.map((d) => d.views)) : 1
  const maxUsers = report ? Math.max(1, ...report.daily.map((d) => d.users)) : 1
  const maxHeat = report ? Math.max(1, ...report.heat.flat()) : 1

  const peopleShown = report ? report.people.filter((p) => !segment || p.segment === segment) : []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity size={15} className="text-indigo-500" /> Usage analytics
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
            Who uses this dashboard, when, on what, and what they do there — against the period before. Time counts
            only while a page is on screen and somebody is at it; editing and “view as” are never counted.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
            {RANGES.map((r) => (
              <button
                key={r.value}
                onClick={() => setDays(r.value)}
                className={`px-2.5 py-1 text-xs ${days === r.value ? 'bg-ink text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Btn onClick={() => setNonce((n) => n + 1)} title="Read it again">
            <RefreshCw size={12} />
          </Btn>
        </div>
      </div>

      <Toggle checked={includeAdmins} onChange={setIncludeAdmins} label="Include admins' own visits" />

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
      {!report && !error && <p className="py-10 text-center text-xs text-slate-400">Reading the record…</p>}

      {report && (
        <>
          {/* --- the headline, against the period before ------------------ */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            {[
              ['Page views', report.totals.views.toLocaleString('en-IN'), report.deltas.views],
              ['People active', `${report.totals.activeUsers}`, report.deltas.activeUsers],
              ['Time on pages', shortDuration(report.totals.seconds), report.deltas.seconds],
              ['Actions taken', report.totals.actions.toLocaleString('en-IN'), report.deltas.actions],
              ['Back on a typical day', `${report.totals.stickiness}%`, undefined],
              ['Avg. visit', shortDuration(report.totals.avgVisitSeconds), undefined],
            ].map(([label, value, delta]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
                <p className="mt-1 flex items-baseline gap-1.5 text-lg font-semibold tabular-nums text-ink">
                  {value}
                  {delta !== undefined && <Delta value={delta} />}
                </p>
              </div>
            ))}
          </div>

          {/* --- what to do about it ------------------------------------------ */}
          {report.insights.length > 0 && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
              <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                <Lightbulb size={12} /> Worth doing
              </p>
              <ul className="space-y-1">
                {report.insights.map((i) => (
                  <li key={i.text} className="flex items-start gap-1.5 text-xs text-slate-700">
                    {i.level === 'warn' ? (
                      <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-500" />
                    ) : i.level === 'good' ? (
                      <ThumbsUp size={12} className="mt-0.5 shrink-0 text-emerald-500" />
                    ) : (
                      <Lightbulb size={12} className="mt-0.5 shrink-0 text-indigo-400" />
                    )}
                    <span>{i.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!report.coverage.enough && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              Hours, screens, filter and button use, downloads, load times and which widgets are scrolled to are
              recorded from this update on — {report.coverage.days} of {report.coverage.of} days so far. Suggestions
              built on them appear after a week of it.
            </p>
          )}

          <SectionTabs
            active={tab}
            onPick={setTab}
            sections={[
              { key: 'live', label: 'Live now', badge: live.length || null, hint: 'Who is in the dashboard right now, and on what' },
              { key: 'overview', label: 'Overview', hint: 'The trend, the week, the screens' },
              { key: 'pages', label: 'Pages & widgets', badge: report.totals.unusedWidgets, hint: 'What is read and what is not' },
              { key: 'people', label: 'People', badge: report.segments.lapsed, hint: 'Who uses it, and who drifted away' },
              { key: 'actions', label: 'Interactions', badge: report.totals.actions, hint: 'Filters, buttons, clicks, downloads' },
              { key: 'speed', label: 'Speed', badge: report.speed.filter((s) => s.avgMs >= 4000).length, hint: 'How long each page takes to load' },
            ]}
          />

          {tab === 'live' && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
                <p className="flex flex-1 items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Radio size={12} className="text-emerald-500" /> In the dashboard right now — updates by itself
                </p>
                <Toggle checked={liveEverywhere} onChange={setLiveEverywhere} label="Every dashboard" />
              </div>
              {liveError && (
                <p className="border-b border-rose-100 bg-rose-50 px-3 py-2 text-[11px] text-rose-600">
                  {liveError}. If this says “permission”, deploy the updated firestore.rules — until then only who is
                  online is shown, not their page.
                </p>
              )}
              {liveDocs === null ? (
                <p className="px-3 py-6 text-center text-[11px] text-slate-400">Looking…</p>
              ) : live.length === 0 ? (
                <p className="px-3 py-6 text-center text-[11px] text-slate-400">
                  Nobody is in {liveEverywhere ? 'any dashboard' : 'this dashboard'} right now.
                  {elsewhere > 0 && ` ${elsewhere} ${elsewhere === 1 ? 'person is' : 'people are'} in another one.`}
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {live.map((a) => (
                    <button
                      key={a.uid}
                      onClick={() => {
                        setPerson(a.uid)
                        setSegment('')
                        setTab('people')
                      }}
                      title="See everything they used in this period"
                      className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          a.state === 'active'
                            ? 'bg-emerald-500'
                            : a.state === 'idle'
                              ? 'bg-amber-400'
                              : a.state === 'online'
                                ? 'bg-sky-400'
                                : 'bg-slate-300'
                        }`}
                        title={a.state === 'active' ? 'Active' : a.state === 'idle' ? 'Idle — page open, not moving' : 'Away — tab in the background'}
                      />
                      <span className="min-w-[9rem] font-medium text-slate-700">
                        {a.name}
                        {a.jobRole && <span className="font-normal text-[10px] text-slate-400"> · {a.jobRole}</span>}
                      </span>
                      <span className="min-w-[10rem] flex-1 truncate text-slate-600">
                        {liveEverywhere && a.spaceName ? <span className="text-slate-400">{a.spaceName} · </span> : null}
                        {a.unknown ? (
                          <span className="text-[11px] text-slate-400">
                            Online — the page shows once their app reloads onto the latest version
                          </span>
                        ) : (
                          a.pageName || 'A page'
                        )}
                        {a.widgetTitle && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                            <MousePointerClick size={9} /> {a.widgetTitle}
                          </span>
                        )}
                      </span>
                      {!a.unknown && a.mode !== 'viewing' && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-500">
                          {a.mode === 'view-as' ? 'viewing as someone' : 'editing'}
                        </span>
                      )}
                      <span className="w-28 text-right text-[10px] text-slate-400">
                        {a.fromUsage
                          ? a.state === 'active'
                            ? 'using it now'
                            : `last moved ${ago(new Date(a.lastActiveAt).toISOString())}`
                          : a.onPageFor !== null
                            ? `on page ${shortDuration(a.onPageFor)}`
                            : ''}
                      </span>
                      <span className="w-16 text-right text-[10px] text-slate-400">{ago(new Date(a.at).toISOString())}</span>
                    </button>
                  ))}
                </div>
              )}
              <p className="border-t border-slate-100 px-3 py-1.5 text-[10px] text-slate-400">
                Green: active · amber: page open, not moving for 2 minutes · grey: tab in the background · blue: online,
                page not known yet. The widget shown is
                the one they last clicked, or the one filling most of their screen. Press a person for everything they
                used in the period.
              </p>
            </div>
          )}

          {tab === 'overview' && (
            <>
              {/* Views and people per day. */}
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span className="font-medium">Per day</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-indigo-400" /> page views</span>
                  <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3 bg-emerald-500" /> people</span>
                </div>
                <div className="relative h-24">
                  <div className="absolute inset-0 flex items-end gap-px">
                    {report.daily.map((d) => (
                      <div
                        key={d.day}
                        title={`${d.day}: ${d.views} views · ${d.users} people · ${shortDuration(d.seconds)}`}
                        className="flex-1 rounded-t bg-indigo-400/80"
                        style={{ height: `${Math.max(2, (d.views / maxViews) * 100)}%`, opacity: d.views ? 1 : 0.25 }}
                      />
                    ))}
                  </div>
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${report.daily.length} 100`} preserveAspectRatio="none">
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                      points={report.daily.map((d, i) => `${i + 0.5},${100 - (d.users / maxUsers) * 95}`).join(' ')}
                    />
                  </svg>
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                {/* When in the week. */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-2">
                  <p className="mb-2 text-[11px] font-medium text-slate-500">
                    When people use it — active time by weekday and hour
                    {report.peak && (
                      <span className="text-slate-400">
                        {' '}· busiest {report.peak.weekday} {String(report.peak.hour).padStart(2, '0')}:00
                      </span>
                    )}
                  </p>
                  {report.hourCoverage.days === 0 ? (
                    <p className="py-6 text-center text-[11px] text-slate-400">
                      Hours are recorded from today on; this fills in as people use the dashboard.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="text-[9px] text-slate-400">
                        <tbody>
                          {report.heat.map((row, wd) => (
                            <tr key={WEEKDAYS[wd]}>
                              <td className="pr-1.5 text-right">{WEEKDAYS[wd]}</td>
                              {row.map((s, h) => (
                                <td key={h} className="p-px">
                                  <div
                                    title={`${WEEKDAYS[wd]} ${String(h).padStart(2, '0')}:00 — ${shortDuration(s)}`}
                                    className="h-4 w-4 rounded-sm"
                                    style={{ background: s ? `rgba(79,70,229,${0.12 + (s / maxHeat) * 0.88})` : '#f1f5f9' }}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                          <tr>
                            <td />
                            {Array.from({ length: 24 }, (_, h) => (
                              <td key={h} className="text-center">{h % 3 === 0 ? h : ''}</td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                      {report.hourCoverage.days < report.hourCoverage.of && (
                        <p className="mt-1 text-[10px] text-slate-400">
                          From {report.hourCoverage.days} of {report.hourCoverage.of} days — hours are recorded since this
                          report was upgraded.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* On what. */}
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="mb-2 text-[11px] font-medium text-slate-500">On what screen</p>
                  {report.deviceTotal === 0 ? (
                    <p className="py-6 text-center text-[11px] text-slate-400">Recorded from today on.</p>
                  ) : (
                    <div className="space-y-2">
                      {[
                        ['desktop', 'Computer'],
                        ['tablet', 'Tablet'],
                        ['phone', 'Phone'],
                      ].map(([k, label]) => {
                        const share = Math.round((report.devices[k] / report.deviceTotal) * 100)
                        return (
                          <div key={k}>
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>{label}</span>
                              <span className="tabular-nums">{share}%</span>
                            </div>
                            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-indigo-400" style={{ width: `${share}%` }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  <p className="mb-1.5 mt-4 text-[11px] font-medium text-slate-500">People this period</p>
                  <div className="flex flex-wrap gap-1">
                    {SEGMENTS.map((s) => (
                      <button
                        key={s.value}
                        title={s.hint}
                        onClick={() => {
                          setSegment(s.value)
                          setTab('people')
                        }}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${SEGMENT_TONE[s.value]}`}
                      >
                        {s.label} {report.segments[s.value] || 0}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {report.totals.newUsers} new this period, {report.totals.activeUsers - report.totals.newUsers} returning.
                  </p>
                </div>
              </div>
            </>
          )}

          {tab === 'pages' && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center border-b border-slate-100 px-3 py-2">
                <p className="flex-1 text-[11px] font-medium text-slate-500">Pages — press one for its widgets</p>
                <Btn
                  onClick={() =>
                    download(
                      `usage-pages-${dayKey()}.csv`,
                      toCsv(report.pages, [
                        { label: 'Page', value: (p) => p.name },
                        { label: 'Views', value: (p) => p.views },
                        { label: 'People', value: (p) => p.users },
                        { label: 'Avg seconds a visit', value: (p) => p.avgSeconds },
                        { label: 'Widgets never used', value: (p) => p.unusedWidgets.length },
                        { label: 'Widgets never seen', value: (p) => p.unseenWidgets.length },
                        { label: 'Last opened', value: (p) => p.lastAt },
                      ])
                    )
                  }
                >
                  <Download size={11} /> CSV
                </Btn>
              </div>
              <div className="divide-y divide-slate-100">
                {report.pages.map((p) => (
                  <div key={p.id}>
                    <button
                      onClick={() => setOpen(open === p.id ? null : p.id)}
                      className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      {open === p.id ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronRight size={13} className="text-slate-400" />}
                      <span className="min-w-[10rem] flex-1 truncate text-xs font-medium text-slate-700">
                        {p.icon} {p.name}
                      </span>
                      <span className="w-20 text-right text-xs tabular-nums text-slate-600">{p.views} views</span>
                      <span className="w-20 text-right text-xs tabular-nums text-slate-500">{p.users} people</span>
                      <span className="w-24 text-right text-xs tabular-nums text-slate-500">~{shortDuration(p.avgSeconds)} a visit</span>
                      <span className="w-24 text-right text-[11px] text-slate-400">{p.views ? ago(p.lastAt) : 'never opened'}</span>
                      {p.unusedWidgets.length > 0 && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                          {p.unusedWidgets.length} unused
                        </span>
                      )}
                    </button>
                    {open === p.id && (
                      <div className="bg-slate-50/60 px-3 py-2">
                        {p.widgets.length === 0 ? (
                          <p className="text-[11px] text-slate-400">No widgets on this page.</p>
                        ) : (
                          <table className="w-full text-[11px]">
                            <thead className="text-slate-400">
                              <tr>
                                <th className="py-1 text-left font-medium">Widget</th>
                                <th className="py-1 text-right font-medium">Seen</th>
                                <th className="py-1 text-right font-medium">Used</th>
                                <th className="py-1 text-right font-medium">Use rate</th>
                                <th className="py-1 text-right font-medium">By</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...p.widgets]
                                .sort((a, b) => a.used - b.used || a.seen - b.seen)
                                .map((w) => {
                                  const key = `${p.id}~${w.id}`
                                  const who = report.widgetPeople[key] || []
                                  return (
                                  <Fragment key={w.id}>
                                  <tr
                                    className={`border-t border-slate-100 ${who.length ? 'cursor-pointer hover:bg-white' : ''}`}
                                    onClick={() => who.length && setWidgetOpen(widgetOpen === key ? null : key)}
                                    title={who.length ? 'Who looked at it and used it' : undefined}
                                  >
                                    <td className="py-1 text-slate-600">
                                      {who.length > 0 && (
                                        <ChevronRight
                                          size={10}
                                          className={`mr-0.5 inline text-slate-400 transition-transform ${widgetOpen === key ? 'rotate-90' : ''}`}
                                        />
                                      )}
                                      {w.title}
                                      {w.seen === 0 && (
                                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-rose-50 px-1 text-[9px] font-semibold text-rose-600">
                                          <EyeOff size={8} /> never scrolled to
                                        </span>
                                      )}
                                      {w.seen > 0 && w.used === 0 && (
                                        <span className="ml-1.5 rounded bg-amber-50 px-1 text-[9px] font-semibold text-amber-700">
                                          looked at, never used
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1 text-right tabular-nums text-slate-500">{w.seen}</td>
                                    <td className="py-1 text-right tabular-nums text-slate-500">{w.used}</td>
                                    <td className="py-1 text-right tabular-nums text-slate-500">
                                      {w.seen ? `${Math.round((w.used / w.seen) * 100)}%` : '—'}
                                    </td>
                                    <td className="py-1 text-right tabular-nums text-slate-500">{w.users}</td>
                                  </tr>
                                  {widgetOpen === key && (
                                    <tr>
                                      <td colSpan={5} className="pb-2 pl-4">
                                        <div className="flex flex-wrap gap-1">
                                          {who.map((u) => (
                                            <button
                                              key={u.uid}
                                              onClick={() => {
                                                setPerson(u.uid)
                                                setSegment('')
                                                setTab('people')
                                              }}
                                              className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:border-indigo-300"
                                              title={`Last on ${u.lastDay}`}
                                            >
                                              {byId[u.uid]?.name || u.name} · seen {u.seen} · used {u.used}
                                            </button>
                                          ))}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                  </Fragment>
                                  )
                                })}
                            </tbody>
                          </table>
                        )}
                        <p className="mt-1.5 text-[10px] text-slate-400">
                          “Used” is a click, tap or typing inside the widget; “use rate” is used per time seen. A KPI that is
                          only ever read shows as seen but not used — that can be fine.
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'people' && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-3 py-2">
                <button
                  onClick={() => setSegment('')}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${!segment ? 'bg-ink text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  Everyone {report.people.length}
                </button>
                {SEGMENTS.map((s) => (
                  <button
                    key={s.value}
                    title={s.hint}
                    onClick={() => setSegment(segment === s.value ? '' : s.value)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      segment === s.value ? 'bg-ink text-white' : SEGMENT_TONE[s.value]
                    }`}
                  >
                    {s.label} {report.segments[s.value] || 0}
                  </button>
                ))}
                <span className="flex-1" />
                <Btn
                  onClick={() =>
                    download(
                      `usage-people-${dayKey()}.csv`,
                      toCsv(peopleShown, [
                        { label: 'Name', value: (u) => u.name },
                        { label: 'Email', value: (u) => u.email },
                        { label: 'Group', value: (u) => SEGMENTS.find((s) => s.value === u.segment)?.label || '' },
                        { label: 'Active days', value: (u) => u.activeDays },
                        { label: 'Views', value: (u) => u.views },
                        { label: 'Seconds', value: (u) => u.seconds },
                        { label: 'Opened most', value: (u) => u.topPage },
                        { label: 'Last seen', value: (u) => u.lastAt },
                      ])
                    )
                  }
                >
                  <Download size={11} /> CSV
                </Btn>
              </div>
              <div className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
                {peopleShown.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-slate-400">Nobody here.</p>}
                {peopleShown.map((u) => (
                  <div key={u.uid}>
                  <button
                    onClick={() => setPerson(person === u.uid ? null : u.uid)}
                    className={`flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-left text-xs hover:bg-slate-50 ${
                      person === u.uid ? 'bg-indigo-50/50' : ''
                    }`}
                  >
                    {person === u.uid ? (
                      <ChevronDown size={12} className="shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight size={12} className="shrink-0 text-slate-400" />
                    )}
                    <span className="min-w-[9rem] flex-1 truncate text-slate-700" title={u.email}>
                      {byId[u.uid]?.name || u.name}
                      {u.jobRole && <span className="text-[10px] text-slate-400"> · {u.jobRole}</span>}
                    </span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${SEGMENT_TONE[u.segment]}`}>
                      {SEGMENTS.find((s) => s.value === u.segment)?.label}
                    </span>
                    <span className="w-16 text-right tabular-nums text-slate-500" title="Days they opened it">
                      {u.activeDays}/{days} d
                    </span>
                    <span className="w-16 text-right tabular-nums text-slate-500">{u.views} views</span>
                    <span className="w-14 text-right tabular-nums text-slate-400">{shortDuration(u.seconds)}</span>
                    <span className="hidden w-28 truncate text-right text-[10px] text-slate-400 sm:inline" title="Opened most">
                      {u.topPage}
                    </span>
                    <span className="w-16 text-right text-[10px] text-slate-400">{u.lastAt ? ago(u.lastAt) : '—'}</span>
                  </button>
                  {person === u.uid && (
                    <PersonDetail
                      detail={report.byPerson[u.uid]}
                      days={days}
                      today={dayKey()}
                      now={live.find((a) => a.uid === u.uid) || null}
                    />
                  )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'actions' && (
            <div className="grid gap-3 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="mb-2 text-[11px] font-medium text-slate-500">What people do</p>
                {report.totals.actions === 0 ? (
                  <p className="py-4 text-center text-[11px] text-slate-400">Recorded from today on.</p>
                ) : (
                  <div className="space-y-1.5">
                    {Object.entries(report.actionTotals)
                      .sort((a, b) => b[1] - a[1])
                      .map(([kind, n]) => (
                        <div key={kind} className="flex items-center gap-2 text-xs">
                          <span className="flex-1 text-slate-600">{report.actions.find((a) => a.kind === kind)?.kindLabel || kind}</span>
                          <span className="tabular-nums text-slate-700">{n.toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                  </div>
                )}
                {report.idleControls.length > 0 && (
                  <>
                    <p className="mb-1 mt-4 text-[11px] font-medium text-slate-500">Filters nobody used</p>
                    <ul className="space-y-0.5 text-[11px] text-slate-500">
                      {report.idleControls.slice(0, 12).map((c) => (
                        <li key={`${c.page}-${c.name}`}>
                          {c.name} <span className="text-slate-400">· {c.page}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white lg:col-span-2">
                <p className="border-b border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-500">Most used</p>
                <div className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto">
                  {report.actions.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-slate-400">Nothing yet.</p>}
                  {report.actions.slice(0, 60).map((a, i) => (
                    <div key={`${a.kind}-${a.name}-${a.page}-${i}`} className="flex items-center gap-3 px-3 py-1.5 text-xs">
                      <span className="w-36 shrink-0 text-[10px] text-slate-400">{a.kindLabel}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-700">
                        {a.name} <span className="text-[10px] text-slate-400">· {a.page}</span>
                      </span>
                      <span className="tabular-nums text-slate-600">{a.count}</span>
                      <span className="w-16 text-right text-[10px] text-slate-400">{a.users} {a.users === 1 ? 'person' : 'people'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'speed' && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-500">
                How long each page takes to load its data, as people experienced it
              </p>
              {report.speed.length === 0 ? (
                <p className="px-3 py-6 text-center text-[11px] text-slate-400">Recorded from today on.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {report.speed.map((s) => {
                    const slow = s.avgMs >= 4000
                    return (
                      <div key={s.id} className="flex items-center gap-3 px-3 py-1.5 text-xs">
                        <span className="min-w-0 flex-1 truncate text-slate-700">{s.name}</span>
                        <div className="hidden h-1.5 w-40 overflow-hidden rounded-full bg-slate-100 sm:block">
                          <div
                            className={`h-full rounded-full ${slow ? 'bg-rose-400' : s.avgMs >= 2000 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                            style={{ width: `${Math.min(100, (s.avgMs / 8000) * 100)}%` }}
                          />
                        </div>
                        <span className={`w-14 text-right tabular-nums ${slow ? 'font-semibold text-rose-600' : 'text-slate-600'}`}>
                          {(s.avgMs / 1000).toFixed(1)}s
                        </span>
                        <span className="w-24 text-right text-[10px] text-slate-400">{s.slowShare}% over 5s</span>
                        <span className="w-16 text-right text-[10px] text-slate-400">{s.loads} loads</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/**
 * One person, opened out: where they are now, every page they opened and
 * every widget they looked at or worked in this period, the days they came
 * and the hours they work in.
 */
function PersonDetail({ detail, days, today, now }) {
  if (!detail) {
    return <p className="bg-slate-50/60 px-8 py-3 text-[11px] text-slate-400">Nothing in this period.</p>
  }
  const dayList = []
  for (let i = days - 1; i >= 0; i--) dayList.push(daysBefore(today, i))
  const came = new Set(detail.days)
  const maxHour = Math.max(1, ...detail.hours)
  return (
    <div className="space-y-3 bg-slate-50/60 px-4 py-3 sm:px-8">
      {now && (
        <p className="flex items-center gap-1.5 text-[11px] text-emerald-700">
          <Radio size={11} /> Now: {now.pageName || 'a page'}
          {now.widgetTitle ? ` → ${now.widgetTitle}` : ''} ({now.state})
        </p>
      )}
      <div>
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Days they came — {detail.days.length} of {days}
        </p>
        <div className="flex gap-px">
          {dayList.map((d) => (
            <span key={d} title={d} className={`h-3 flex-1 rounded-sm ${came.has(d) ? 'bg-indigo-500' : 'bg-slate-200'}`} />
          ))}
        </div>
      </div>
      {detail.hours.some((h) => h > 0) && (
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Hours they work in it</p>
          <div className="flex h-8 items-end gap-px">
            {detail.hours.map((sec, h) => (
              <span
                key={h}
                title={`${String(h).padStart(2, '0')}:00 — ${shortDuration(sec)}`}
                className="flex-1 rounded-t bg-emerald-400"
                style={{ height: `${Math.max(sec ? 8 : 2, (sec / maxHour) * 100)}%`, opacity: sec ? 1 : 0.2 }}
              />
            ))}
          </div>
          <div className="flex justify-between text-[9px] text-slate-400">
            <span>0</span>
            <span>6</span>
            <span>12</span>
            <span>18</span>
            <span>23</span>
          </div>
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Pages</p>
          <table className="w-full text-[11px]">
            <tbody>
              {detail.pages.map((p) => (
                <tr key={p.id} className="border-t border-slate-100">
                  <td className="py-1 text-slate-700">{p.name}</td>
                  <td className="py-1 text-right tabular-nums text-slate-500">{p.views} views</td>
                  <td className="py-1 text-right tabular-nums text-slate-400">{shortDuration(p.seconds)}</td>
                  <td className="py-1 text-right tabular-nums text-slate-400">{p.days} d</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Widgets</p>
          {detail.widgets.length === 0 ? (
            <p className="text-[11px] text-slate-400">No widget recorded yet.</p>
          ) : (
            <table className="w-full text-[11px]">
              <tbody>
                {detail.widgets.map((w) => (
                  <tr key={w.key} className="border-t border-slate-100">
                    <td className="py-1 text-slate-700">
                      {w.title} <span className="text-[10px] text-slate-400">· {w.page}</span>
                    </td>
                    <td className="py-1 text-right tabular-nums text-slate-500">seen {w.seen}</td>
                    <td className="py-1 text-right tabular-nums text-slate-500">used {w.used}</td>
                    <td className="py-1 text-right text-[10px] text-slate-400">{w.lastDay}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
