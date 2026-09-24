import { useEffect, useMemo, useState } from 'react'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { Activity, ChevronDown, ChevronRight, EyeOff, RefreshCw } from 'lucide-react'
import { db } from '../../firebase'
import { usePeople } from '../../hooks/useMessages'
import { USAGE, dayKey, daysBefore, shortDuration, summariseUsage } from '../../lib/usage'
import { Btn, Toggle } from './ui.jsx'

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

/**
 * Who opens which page, and which widgets nobody uses -- see lib/usage.js.
 *
 * Read on demand, not live: it is a report, looked at now and then, and a
 * listener over ninety days of everybody's records would be paying for
 * every minute somebody spends on a page.
 */
export default function UsagePanel({ pages }) {
  const { people, byId } = usePeople()
  const [days, setDays] = useState(30)
  const [docs, setDocs] = useState(null)
  const [error, setError] = useState('')
  const [includeAdmins, setIncludeAdmins] = useState(false)
  const [open, setOpen] = useState(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let live = true
    setDocs(null)
    setError('')
    const from = daysBefore(dayKey(), days - 1)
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
      summariseUsage(docs, {
        pages,
        // Everyone who may use this dashboard, so "never opened it" can be
        // said about the people who could have.
        people: includeAdmins ? people : people.filter((p) => p.role !== 'admin'),
        includeAdmins,
        // Narrowed by PAGE rather than by the record's dashboard: one
        // person's day can span two dashboards, and the page is the
        // unambiguous half.
      }),
    [docs, pages, people, includeAdmins]
  )

  const maxDay = report ? Math.max(1, ...Object.values(report.perDay)) : 1
  const dayList = useMemo(() => {
    const out = []
    for (let i = days - 1; i >= 0; i--) out.push(daysBefore(dayKey(), i))
    return out
  }, [days])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity size={15} className="text-indigo-500" /> Usage
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
            Who opens which page, for how long, and which widgets nobody uses. Time counts only while the page is on
            screen and somebody is at it; editing a page is not counted.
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
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            {[
              ['Page views', report.totals.views.toLocaleString()],
              ['People active', `${report.totals.activeUsers}`],
              ['Time on pages', shortDuration(report.totals.seconds)],
              ['Pages opened', `${report.totals.pagesOpened} of ${report.totals.pages}`],
              ['Widgets never used', `${report.totals.unusedWidgets} of ${report.totals.widgets}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{value}</p>
              </div>
            ))}
          </div>

          {/* Views per day: the shape of the month, at a glance. */}
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="mb-2 text-[11px] font-medium text-slate-500">Page views per day</p>
            <div className="flex h-16 items-end gap-px">
              {dayList.map((d) => (
                <div
                  key={d}
                  title={`${d}: ${report.perDay[d] || 0} views`}
                  className="flex-1 rounded-t bg-indigo-400/80"
                  style={{ height: `${Math.max(2, ((report.perDay[d] || 0) / maxDay) * 100)}%`, opacity: report.perDay[d] ? 1 : 0.25 }}
                />
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white">
            <p className="border-b border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-500">
              Pages — press one for its widgets
            </p>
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
                              <th className="py-1 text-right font-medium">By</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[...p.widgets]
                              .sort((a, b) => a.used - b.used || a.seen - b.seen)
                              .map((w) => (
                                <tr key={w.id} className="border-t border-slate-100">
                                  <td className="py-1 text-slate-600">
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
                                  <td className="py-1 text-right tabular-nums text-slate-500">{w.users}</td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      )}
                      <p className="mt-1.5 text-[10px] text-slate-400">
                        “Used” is a click, tap or typing inside the widget. A KPI that is only ever read will show as
                        seen but not used — that can be fine.
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-500">People</p>
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {report.users.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-slate-400">Nobody yet.</p>}
                {report.users.map((u) => (
                  <div key={u.uid} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                    <span className="min-w-0 flex-1 truncate text-slate-700" title={u.email}>
                      {byId[u.uid]?.name || u.name}
                    </span>
                    <span className="tabular-nums text-slate-500">{u.views} views</span>
                    <span className="w-14 text-right tabular-nums text-slate-400">{shortDuration(u.seconds)}</span>
                    <span className="hidden w-28 truncate text-right text-[10px] text-slate-400 sm:inline" title="Opened most">
                      {u.topPage}
                    </span>
                    <span className="w-16 text-right text-[10px] text-slate-400">{ago(u.lastAt)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-500">
                Didn&apos;t open anything in {days} days
              </p>
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {report.idle.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-slate-400">Everybody did.</p>}
                {report.idle.map((u) => (
                  <div key={u.uid} className="px-3 py-1.5 text-xs text-slate-600">
                    {u.name} {u.email && u.email !== u.name && <span className="text-[10px] text-slate-400">{u.email}</span>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
