import { useMemo } from 'react'
import { formatNumber } from '../../lib/dataUtils'
import {
  WEEKDAY_SHORT,
  clockData,
  concentrationData,
  dayInput,
  divergingData,
  duplicatesData,
  freshnessData,
  groupCrossFilter,
  groupTargetsData,
  hoursText,
  lightsData,
  milestonesData,
  mixShiftData,
  mtdData,
  quadrantData,
  rankShiftData,
  recordData,
  repeatData,
  slaData,
  streakData,
  todayData,
  tornadoData,
  weekGridData,
  weekdayData,
} from '../../lib/moreVisuals'
import { VISUALS } from '../../lib/visualRegistry'
import Sparkline from './Sparkline.jsx'

// =====================================================================
// Twenty decision visuals -- see lib/moreVisuals.js for what each answers
// =====================================================================

const src = (w, rows, unfiltered) => (w.ignoreFilters ? unfiltered : rows)
const fmtOf = (w, p = '') => (n) => formatNumber(n, w[p ? `${p}Format` : 'format'] || 'comma', w[p ? `${p}Aggregation` : 'aggregation'])
const pct = (n, signed = false) =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : `${signed && n > 0 ? '+' : ''}${Math.abs(n) >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`
const accent = (w) => w.color || '#4F46E5'

/** The card every one of them is drawn in. */
export function Shell({ widget, caption, tabError, ready, need, empty, children }) {
  const spec = VISUALS[widget.type]
  return (
    <div className="card flex h-full flex-col">
      <div className="mb-2">
        <h2 className="widget-title">
          <span className="widget-icon">{spec?.icon}</span> {widget.title}
        </h2>
        {caption && (
          <p className="widget-caption text-[11px] text-slate-400">
            {caption}
            {widget.ignoreFilters && ' · unfiltered'}
          </p>
        )}
      </div>
      {tabError ? (
        <p className="py-10 text-center text-sm text-rose-500">Tab “{widget.tab}” could not be read</p>
      ) : !ready ? (
        <p className="empty-state">{need}</p>
      ) : empty ? (
        <p className="empty-state">{empty === true ? 'Nothing to show yet' : empty}</p>
      ) : (
        children
      )}
    </div>
  )
}

export function Stat({ value, label, tone = '', big = false }) {
  return (
    <div className="min-w-0">
      <p className={`widget-value font-bold leading-none tabular-nums ${big ? 'text-3xl' : 'text-xl'} ${tone || 'text-slate-800'}`}>{value}</p>
      <p className="widget-label mt-1 text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
    </div>
  )
}

export function Change({ value, good = 'up' }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="text-[10px] text-slate-400">—</span>
  const up = value > 0
  const tone = value === 0 ? 'bg-slate-100 text-slate-500' : up === (good === 'up') ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
  return (
    <span className={`inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${tone}`}>
      {value === 0 ? 'same' : `${up ? '▲' : '▼'} ${pct(Math.abs(value))}`}
    </span>
  )
}

const LIGHT = { green: '#16a34a', amber: '#f59e0b', red: '#dc2626', grey: '#cbd5e1', none: '#cbd5e1' }

function useData(fn, widget, rows, unfilteredRows, dateOrder) {
  const source = src(widget, rows, unfilteredRows)
  return useMemo(() => fn(widget, source, { dateOrder }), [fn, widget, source, dateOrder])
}

// ---------------------------------------------------------------------
// 1. Today board
// ---------------------------------------------------------------------
export function TodayWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(todayData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell widget={widget} caption={`${widget.tab} · by ${widget.dateColumn || '—'}`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <Stat big value={fmt(d.today)} label="Today" />
          <div>
            <p className="widget-value text-lg font-semibold tabular-nums text-slate-700">{fmt(d.yesterday)}</p>
            <p className="widget-label flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
              Yesterday <Change value={d.vsYesterday} good={widget.good || 'up'} />
            </p>
          </div>
          <div>
            <p className="widget-value text-lg font-semibold tabular-nums text-slate-700">{fmt(d.lastWeek)}</p>
            <p className="widget-label flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
              Last {d.weekdayName} <Change value={d.vsLastWeek} good={widget.good || 'up'} />
            </p>
          </div>
        </div>
        <div>
          <Sparkline values={d.series} color={accent(widget)} width={260} height={36} />
          <p className="widget-caption text-[10px] text-slate-400">The last 14 days, today on the right</p>
        </div>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 2. Weekday rhythm
// ---------------------------------------------------------------------
export function WeekdayWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(weekdayData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const max = d.ready ? Math.max(1e-9, ...d.values) : 1
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${d.perDay ? 'average per day' : 'by weekday'}${Number(widget.weeks) > 0 ? ` · last ${widget.weeks} weeks` : ''}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the date column"
      empty={d.empty}
    >
      <div className="flex flex-1 items-end gap-1.5">
        {(d.values || []).map((v, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1">
            <span className="widget-value text-[10px] font-semibold tabular-nums text-slate-600">{fmt(v)}</span>
            <div
              className="w-full rounded-t-md"
              style={{
                height: `${Math.max(4, (v / max) * 120)}px`,
                background: i === d.best ? '#16a34a' : i === d.worst ? '#f97316' : accent(widget),
                opacity: i === d.best || i === d.worst ? 1 : 0.55,
              }}
              title={`${WEEKDAY_SHORT[i]}: ${fmt(v)}`}
            />
            <span className={`widget-label text-[10px] ${i >= 5 ? 'text-slate-400' : 'text-slate-600'}`}>{WEEKDAY_SHORT[i]}</span>
          </div>
        ))}
      </div>
      {d.best !== null && (
        <p className="widget-caption mt-2 text-[11px] text-slate-500">
          Busiest <strong className="text-emerald-700">{WEEKDAY_SHORT[d.best]}</strong> · quietest{' '}
          <strong className="text-orange-600">{WEEKDAY_SHORT[d.worst]}</strong>
        </p>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 3. 24-hour clock
// ---------------------------------------------------------------------
export function ClockWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(clockData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const max = d.ready ? Math.max(1e-9, ...d.values) : 1
  const R = 46
  const C = 60
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · by hour of ${widget.dateColumn || '—'}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick a column with dates and times"
      empty={d.timed === 0 ? (d.untimed ? 'These cells have dates but no times — pick a column with times in it' : true) : false}
    >
      <div className="flex flex-1 flex-wrap items-center justify-center gap-4">
        <svg viewBox="0 0 120 120" className="h-48 w-48">
          <circle cx={C} cy={C} r={R + 12} fill="none" stroke="#e2e8f0" />
          <circle cx={C} cy={C} r={R - 22} fill="none" stroke="#f1f5f9" />
          {(d.values || []).map((v, h) => {
            const a = ((h / 24) * 360 - 90) * (Math.PI / 180)
            const len = (v / max) * 34
            const r0 = R - 20
            return (
              <line
                key={h}
                x1={C + Math.cos(a) * r0}
                y1={C + Math.sin(a) * r0}
                x2={C + Math.cos(a) * (r0 + Math.max(1.5, len))}
                y2={C + Math.sin(a) * (r0 + Math.max(1.5, len))}
                stroke={h === d.peak ? '#16a34a' : accent(widget)}
                strokeOpacity={v ? (h === d.peak ? 1 : 0.65) : 0.15}
                strokeWidth="5"
                strokeLinecap="round"
              >
                <title>{`${String(h).padStart(2, '0')}:00 — ${fmt(v)}`}</title>
              </line>
            )
          })}
          {[0, 6, 12, 18].map((h) => {
            const a = ((h / 24) * 360 - 90) * (Math.PI / 180)
            return (
              <text key={h} x={C + Math.cos(a) * (R + 6)} y={C + Math.sin(a) * (R + 6) + 2} textAnchor="middle" className="fill-slate-400" style={{ fontSize: 6 }}>
                {h}
              </text>
            )
          })}
          <text x={C} y={C - 1} textAnchor="middle" className="fill-slate-800" style={{ fontSize: 11, fontWeight: 700 }}>
            {d.peak === null ? '—' : `${String(d.peak).padStart(2, '0')}:00`}
          </text>
          <text x={C} y={C + 8} textAnchor="middle" className="fill-slate-400" style={{ fontSize: 5.5 }}>
            busiest hour
          </text>
        </svg>
        <div className="space-y-2">
          <Stat value={d.peak === null ? '—' : fmt(d.values[d.peak])} label={`At ${String(d.peak ?? 0).padStart(2, '0')}:00`} />
          <Stat value={pct(d.inHours)} label="Between 10:00 and 19:00" />
          {d.untimed > 0 && <p className="widget-caption text-[10px] text-slate-400">{d.untimed} rows had no time</p>}
        </div>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 4. Streak tracker
// ---------------------------------------------------------------------
export function StreakWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(streakData, widget, rows, unfilteredRows, dateOrder)
  const DOT = { hit: '#16a34a', miss: '#fca5a5', rest: '#e2e8f0', pending: '#fde68a' }
  return (
    <Shell widget={widget} caption={`${widget.tab} · goal ${d.goal ?? '—'} a day`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-end gap-6">
          <Stat big value={`${d.current}🔥`} label="Days in a row now" tone={d.current ? 'text-orange-600' : 'text-slate-400'} />
          <Stat value={d.best} label="Best run" />
          <Stat value={pct(d.hitRate)} label="Last 30 days hit" />
        </div>
        <div className="flex flex-wrap gap-1">
          {(d.recent || []).map((x, i) => (
            <span
              key={i}
              className="h-3.5 w-3.5 rounded-sm"
              style={{ background: DOT[x.state] }}
              title={`${x.day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: ${x.value} (${x.state === 'rest' ? 'day off' : x.state})`}
            />
          ))}
        </div>
        <p className="widget-caption text-[10px] text-slate-400">Green: goal met · pink: missed · grey: day off · yellow: today, still open</p>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 5. Mix shift
// ---------------------------------------------------------------------
const MIX = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#94a3b8']
export function MixShiftWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(mixShiftData, widget, rows, unfilteredRows, dateOrder)
  const bar = (key) => (
    <div className="flex h-5 w-full overflow-hidden rounded-md">
      {(d.groups || []).map((g, i) => (
        <div key={g.name} style={{ width: `${g[key]}%`, background: MIX[i % MIX.length] }} title={`${g.name}: ${pct(g[key])}`} />
      ))}
    </div>
  )
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${widget.groupBy || '—'} · last ${d.days || 30} days vs the ${d.days || 30} before`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the date column and what to show the mix of"
      empty={d.ready && !d.totalNow && !d.totalBefore}
    >
      <div className="space-y-1.5">
        <p className="widget-label text-[10px] uppercase tracking-wide text-slate-500">Now</p>
        {bar('shareNow')}
        <p className="widget-label text-[10px] uppercase tracking-wide text-slate-500">Before</p>
        {bar('shareBefore')}
      </div>
      <div className="mt-2 divide-y divide-slate-100">
        {(d.groups || []).map((g, i) => (
          <button
            key={g.name}
            onClick={() => !g.other && onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, g.name))}
            className="flex w-full items-center gap-2 py-1 text-left text-xs"
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: MIX[i % MIX.length] }} />
            <span className="widget-label min-w-0 flex-1 truncate text-slate-700">{g.name}</span>
            <span className="widget-value w-12 text-right tabular-nums text-slate-700">{pct(g.shareNow)}</span>
            <span
              className={`w-16 text-right text-[11px] font-semibold tabular-nums ${g.points > 0.5 ? 'text-emerald-600' : g.points < -0.5 ? 'text-rose-600' : 'text-slate-400'}`}
            >
              {g.points > 0 ? '+' : ''}
              {g.points.toFixed(1)} pts
            </span>
          </button>
        ))}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 6. Milestone ladder
// ---------------------------------------------------------------------
export function MilestonesWidget({ widget, rows, unfilteredRows, tabError }) {
  const d = useData(milestonesData, widget, rows, unfilteredRows)
  const fmt = fmtOf(widget)
  return (
    <Shell widget={widget} caption={widget.tab} tabError={tabError} ready={d.ready} need="Type the milestones, e.g. 500, 1000, 2000">
      <div className="flex flex-1 gap-4">
        <div className="flex flex-col justify-between">
          <Stat big value={fmt(d.value)} label="So far" />
          <div className="mt-2">
            {d.next === null ? (
              <p className="text-sm font-bold text-emerald-600">🎉 Every milestone reached</p>
            ) : (
              <Stat value={fmt(d.toNext)} label={`To go for ${fmt(d.next)}`} tone="text-indigo-700" />
            )}
          </div>
        </div>
        <ol className="flex flex-1 flex-col-reverse justify-end gap-1.5">
          {(d.steps || []).map((s) => {
            const isNext = s.at === d.next
            return (
              <li
                key={s.at}
                className={`relative overflow-hidden rounded-lg border px-2 py-1.5 text-xs ${
                  s.reached ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : isNext ? 'border-indigo-200 bg-white text-slate-700' : 'border-slate-100 bg-white text-slate-400'
                }`}
              >
                {isNext && <span className="absolute inset-y-0 left-0 bg-indigo-100" style={{ width: `${Math.max(0, Math.min(100, d.progress))}%` }} />}
                <span className="relative flex items-center justify-between gap-2">
                  <span className="widget-value font-semibold tabular-nums">{fmt(s.at)}</span>
                  <span className="widget-label text-[10px]">{s.reached ? '✓ reached' : isNext ? `${pct(d.progress)} of the way` : 'ahead'}</span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 7. Response time
// ---------------------------------------------------------------------
export function SlaWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(slaData, widget, rows, unfilteredRows, dateOrder)
  const maxB = d.ready ? Math.max(1, ...d.buckets.map((b) => b.count)) : 1
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${widget.startColumn || '—'} → ${widget.endColumn || '—'} · promise ${d.promise ?? '—'} h`}
      tabError={tabError}
      ready={d.ready}
      need="Pick when it starts and when it is done"
      empty={d.ready && !d.done && !d.open}
    >
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
          <Stat big value={pct(d.withinPct)} label="Inside the promise" tone={d.withinPct >= 90 ? 'text-emerald-600' : d.withinPct >= 70 ? 'text-amber-600' : 'text-rose-600'} />
          <Stat value={hoursText(d.median)} label="Typical (median)" />
          <Stat value={hoursText(d.p90)} label="Slowest 10% over" />
          <Stat value={d.openLate} label={`Still open, past ${d.promise} h`} tone={d.openLate ? 'text-rose-600' : 'text-slate-800'} />
        </div>
        <div className="flex items-end gap-1.5">
          {(d.buckets || []).map((b) => (
            <div key={b.label} className="flex flex-1 flex-col items-center gap-0.5">
              <span className="text-[10px] tabular-nums text-slate-500">{b.count}</span>
              <div
                className="w-full rounded-t"
                style={{ height: `${Math.max(3, (b.count / maxB) * 70)}px`, background: b.max <= d.promise ? '#10b981' : '#f97316' }}
              />
              <span className="widget-label text-[10px] text-slate-500">{b.label}</span>
            </div>
          ))}
        </div>
        <p className="widget-caption text-[10px] text-slate-400">
          {d.done.toLocaleString('en-IN')} done · {d.open.toLocaleString('en-IN')} still open
        </p>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 8. Above / below average
// ---------------------------------------------------------------------
export function DivergingWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(divergingData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const baseName = widget.baseline === 'median' ? 'median' : widget.baseline === 'target' ? 'target' : 'average'
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · against the ${baseName}${d.ready ? ` (${fmt(d.base)})` : ''}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick what to make a bar for"
      empty={d.ready && !d.bars.length}
    >
      <div className="space-y-1">
        {(d.bars || []).map((b) => {
          const w = (Math.abs(b.diff) / d.spread) * 50
          const up = b.diff >= 0
          return (
            <button
              key={b.name}
              onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, b.name))}
              className="grid w-full grid-cols-[minmax(0,7rem)_1fr_4.5rem] items-center gap-2 text-left text-xs"
              title={`${b.name}: ${fmt(b.value)} (${b.diff >= 0 ? '+' : ''}${fmt(b.diff)})`}
            >
              <span className="widget-label truncate text-slate-600">{b.name}</span>
              <span className="relative h-3.5">
                <span className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
                <span
                  className="absolute inset-y-0.5 rounded"
                  style={{ [up ? 'left' : 'right']: '50%', width: `${w}%`, background: up ? '#10b981' : '#f87171' }}
                />
              </span>
              <span className={`widget-value text-right tabular-nums ${up ? 'text-emerald-700' : 'text-rose-600'}`}>
                {b.pct === null ? `${b.diff >= 0 ? '+' : ''}${fmt(b.diff)}` : pct(b.pct, true)}
              </span>
            </button>
          )
        })}
      </div>
      {d.hidden > 0 && <p className="widget-caption mt-1 text-[10px] text-slate-400">{d.hidden} in the middle not shown</p>}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 9. Rank shift
// ---------------------------------------------------------------------
export function RankShiftWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(rankShiftData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · last ${d.days || 30} days, against the ${d.days || 30} before`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the date column and what to rank"
      empty={d.ready && !d.rows.length}
    >
      <table className="w-full text-xs">
        <tbody>
          {(d.rows || []).map((r) => (
            <tr
              key={r.name}
              className="cursor-pointer border-t border-slate-50 hover:bg-slate-50"
              onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, r.name))}
            >
              <td className="w-8 py-1.5 font-bold tabular-nums text-slate-400">#{r.rank}</td>
              <td className="widget-label truncate py-1.5 text-slate-700">{r.name}</td>
              <td className="widget-value py-1.5 text-right tabular-nums text-slate-700">{fmt(r.value)}</td>
              <td className="w-20 py-1.5 text-right text-[11px] font-semibold">
                {r.moved === null ? (
                  <span className="rounded bg-indigo-50 px-1 text-indigo-600">new</span>
                ) : r.moved > 0 ? (
                  <span className="text-emerald-600">▲ {r.moved}</span>
                ) : r.moved < 0 ? (
                  <span className="text-rose-600">▼ {Math.abs(r.moved)}</span>
                ) : (
                  <span className="text-slate-300">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(d.hidden > 0 || d.dropped?.length > 0) && (
        <p className="widget-caption mt-1 text-[10px] text-slate-400">
          {d.hidden > 0 && `${d.hidden} more · `}
          {d.dropped?.length > 0 && `${d.dropped.length} not seen this period`}
        </p>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 10. Quadrant matrix
// ---------------------------------------------------------------------
export function QuadrantWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(quadrantData, widget, rows, unfilteredRows, dateOrder)
  const fmtX = fmtOf(widget)
  const fmtY = fmtOf(widget, 'y')
  const QC = ['#10b981', '#0ea5e9', '#f59e0b', '#ef4444']
  const W = 300
  const H = 200
  const x = (v) => 16 + ((v - d.minX) / (d.maxX - d.minX)) * (W - 32)
  const y = (v) => H - 14 - ((v - d.minY) / (d.maxY - d.minY)) * (H - 28)
  return (
    <Shell widget={widget} caption={`${widget.tab} · per ${widget.groupBy || '—'} · split at the middle`} tabError={tabError} ready={d.ready} need="Pick what to make a dot for" empty={d.ready && !d.dots.length}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full flex-1" style={{ maxHeight: 260 }}>
        <rect x={x(d.mx)} y="0" width={W - x(d.mx)} height={y(d.my)} fill={QC[0]} opacity="0.06" />
        <rect x="0" y="0" width={x(d.mx)} height={y(d.my)} fill={QC[1]} opacity="0.06" />
        <rect x={x(d.mx)} y={y(d.my)} width={W - x(d.mx)} height={H - y(d.my)} fill={QC[2]} opacity="0.06" />
        <rect x="0" y={y(d.my)} width={x(d.mx)} height={H - y(d.my)} fill={QC[3]} opacity="0.06" />
        <line x1={x(d.mx)} x2={x(d.mx)} y1="0" y2={H} stroke="#cbd5e1" strokeDasharray="3 3" />
        <line x1="0" x2={W} y1={y(d.my)} y2={y(d.my)} stroke="#cbd5e1" strokeDasharray="3 3" />
        {[
          [W - 4, 10, 'end', 0],
          [4, 10, 'start', 1],
          [W - 4, H - 4, 'end', 2],
          [4, H - 4, 'start', 3],
        ].map(([tx, ty, anchor, q]) => (
          <text key={q} x={tx} y={ty} textAnchor={anchor} style={{ fontSize: 8, fontWeight: 600 }} fill={QC[q]}>
            {d.names?.[q]} ({d.counts?.[q] ?? 0})
          </text>
        ))}
        {(d.dots || []).map((p) => (
          <g key={p.name} onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, p.name))} style={{ cursor: onCrossFilter ? 'pointer' : 'default' }}>
            <circle cx={x(p.x)} cy={y(p.y)} r="4.5" fill={QC[p.quadrant]} stroke="white" strokeWidth="1.2">
              <title>{`${p.name}: ${fmtX(p.x)} × ${fmtY(p.y)}`}</title>
            </circle>
            <text x={x(p.x) + 6} y={y(p.y) + 3} style={{ fontSize: 7 }} className="fill-slate-600">
              {String(p.name).slice(0, 14)}
            </text>
          </g>
        ))}
      </svg>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 11. Concentration
// ---------------------------------------------------------------------
export function ConcentrationWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(concentrationData, widget, rows, unfilteredRows, dateOrder)
  const W = 200
  const H = 100
  const pts = d.curve ? [[0, H], ...d.curve.map((c, i) => [((i + 1) / d.curve.length) * W, H - (c.cumulative / 100) * H])] : []
  return (
    <Shell widget={widget} caption={`${widget.tab} · across ${d.groups || 0} ${widget.groupBy || ''}`} tabError={tabError} ready={d.ready} need="Pick what to measure the share across" empty={d.empty}>
      <div className="flex flex-1 flex-wrap items-center gap-4">
        <div className="grid grid-cols-2 gap-x-5 gap-y-2">
          <Stat value={pct(d.top1)} label="From the top 1" />
          <Stat value={pct(d.top3)} label="From the top 3" />
          <Stat value={pct(d.top5)} label="From the top 5" />
          <Stat value={`${d.n80} of ${d.groups}`} label="Make up 80%" tone="text-indigo-700" />
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-28 min-w-[160px] flex-1" preserveAspectRatio="none">
          <path d={`M0,${H} L${W},0`} stroke="#cbd5e1" strokeDasharray="3 3" fill="none" vectorEffect="non-scaling-stroke" />
          <path d={`M${pts.map((p) => p.join(',')).join(' L')} L${W},${H} Z`} fill={accent(widget)} opacity="0.12" />
          <path d={`M${pts.map((p) => p.join(',')).join(' L')}`} stroke={accent(widget)} strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <p className="widget-caption mt-1 truncate text-[10px] text-slate-400">
        Leaders: {(d.leaders || []).map((l) => `${l.name} ${pct(l.share)}`).join(' · ')}
      </p>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 12. Data freshness
// ---------------------------------------------------------------------
export function FreshnessWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(freshnessData, widget, rows, unfilteredRows, dateOrder)
  return (
    <Shell widget={widget} caption={`${widget.tab} · last entry per ${widget.groupBy || '—'}`} tabError={tabError} ready={d.ready} need="Pick who to check and the entry date" empty={d.ready && !d.list.length}>
      <div className="mb-2 flex gap-3 text-[11px]">
        <span className="text-emerald-700">● {d.counts?.green} up to date</span>
        <span className="text-amber-600">● {d.counts?.amber} slipping</span>
        <span className="text-rose-600">● {d.counts?.red} gone quiet</span>
      </div>
      <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
        {(d.list || []).map((x) => (
          <button
            key={x.name}
            onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, x.name))}
            className="flex w-full items-center gap-2 py-1 text-left text-xs"
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: LIGHT[x.state] }} />
            <span className="widget-label min-w-0 flex-1 truncate text-slate-700">{x.name}</span>
            <span className="text-[10px] text-slate-400">{x.last ? x.last.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'never'}</span>
            <span className={`widget-value w-20 text-right font-semibold tabular-nums ${x.state === 'red' ? 'text-rose-600' : x.state === 'amber' ? 'text-amber-600' : 'text-slate-600'}`}>
              {x.days === null ? '—' : x.days === 0 ? 'today' : `${x.days} d ago`}
            </span>
          </button>
        ))}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 13. Group targets
// ---------------------------------------------------------------------
export function GroupTargetsWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(groupTargetsData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${d.achieved ?? 0} of ${d.list?.length ?? 0} at target${d.overall !== null && d.overall !== undefined ? ` · overall ${pct(d.overall)}` : ''}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick what to make a row for"
      empty={d.ready && !d.list.length}
    >
      <div className="max-h-72 space-y-1.5 overflow-y-auto">
        {(d.list || []).map((x) => {
          const p = x.pct === null ? 0 : Math.min(100, x.pct)
          const tone = x.pct === null ? '#cbd5e1' : x.pct >= 100 ? '#16a34a' : x.pct >= 75 ? '#f59e0b' : '#ef4444'
          return (
            <button key={x.name} onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, x.name))} className="block w-full text-left">
              <span className="flex items-baseline justify-between gap-2 text-xs">
                <span className="widget-label truncate text-slate-700">{x.name}</span>
                <span className="widget-value shrink-0 tabular-nums text-slate-600">
                  {fmt(x.actual)} <span className="text-slate-400">/ {x.target ? fmt(x.target) : '—'}</span>{' '}
                  <strong style={{ color: tone }}>{x.pct === null ? '' : pct(x.pct)}</strong>
                </span>
              </span>
              <span className="mt-0.5 block h-1.5 w-full rounded-full bg-slate-100">
                <span className="block h-full rounded-full" style={{ width: `${p}%`, background: tone }} />
              </span>
            </button>
          )
        })}
      </div>
      {d.missingTargets > 0 && <p className="widget-caption mt-1 text-[10px] text-slate-400">{d.missingTargets} without a target</p>}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 14. MTD vs last month
// ---------------------------------------------------------------------
export function MtdWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(mtdData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const W = 300
  const H = 110
  const days = Math.max(d.lenCur || 31, d.lenPrev || 31)
  const top = Math.max(1, ...(d.previous || []), ...(d.current || [])) * 1.05
  const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${((i + 0.5) / days) * W},${H - (v / top) * H}`).join(' ')
  return (
    <Shell widget={widget} caption={`${widget.tab} · day ${d.today ?? '—'} of the month`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <Stat big value={fmt(d.mtd)} label="This month so far" />
        <div>
          <p className="widget-value text-lg font-semibold tabular-nums text-slate-600">{fmt(d.lmtd)}</p>
          <p className="widget-label flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
            Last month by day {d.today} <Change value={d.change} />
          </p>
        </div>
        <Stat value={fmt(d.lastMonthTotal)} label="Last month, whole" />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-2 h-28 w-full">
        {d.previous?.length > 0 && <path d={path(d.previous)} stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 3" fill="none" vectorEffect="non-scaling-stroke" />}
        {d.current?.length > 0 && <path d={path(d.current)} stroke={accent(widget)} strokeWidth="2.5" fill="none" vectorEffect="non-scaling-stroke" />}
        {d.today && <line x1={((d.today - 0.5) / days) * W} x2={((d.today - 0.5) / days) * W} y1="0" y2={H} stroke="#e2e8f0" vectorEffect="non-scaling-stroke" />}
      </svg>
      <p className="widget-caption text-[10px] text-slate-400">Solid: this month · dashed: last month</p>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 15. Repeat customers
// ---------------------------------------------------------------------
export function RepeatWidget({ widget, rows, unfilteredRows, tabError, onCrossFilter }) {
  const d = useData(repeatData, widget, rows, unfilteredRows)
  const max = d.ready ? Math.max(1, ...d.byVisits.map((b) => b.count)) : 1
  return (
    <Shell widget={widget} caption={`${widget.tab} · by ${widget.keyColumn || '—'}`} tabError={tabError} ready={d.ready} need="Pick the column that says who it is" empty={d.ready && !d.people}>
      <div className="flex flex-1 flex-wrap gap-4">
        <div className="space-y-2">
          <Stat big value={pct(d.repeatRate)} label="Came back" tone="text-indigo-700" />
          <Stat value={d.repeat?.toLocaleString('en-IN')} label={`of ${d.people?.toLocaleString('en-IN')} people`} />
        </div>
        <div className="flex flex-1 items-end gap-2">
          {(d.byVisits || []).map((b) => (
            <div key={b.label} className="flex flex-1 flex-col items-center gap-0.5">
              <span className="text-[10px] tabular-nums text-slate-500">{b.count}</span>
              <div className="w-full rounded-t" style={{ height: `${Math.max(3, (b.count / max) * 80)}px`, background: b.label === '1' ? '#cbd5e1' : accent(widget) }} />
              <span className="widget-label text-[10px] text-slate-500">{b.label}×</span>
            </div>
          ))}
        </div>
      </div>
      {d.top?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {d.top.map((k) => (
            <button
              key={k.key}
              onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.keyColumn, k.sample))}
              className="rounded-full border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600 hover:border-indigo-300"
            >
              {k.label || k.sample} · {k.count}×
            </button>
          ))}
        </div>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 16. Duplicate finder
// ---------------------------------------------------------------------
export function DuplicatesWidget({ widget, rows, unfilteredRows, tabError, onCrossFilter }) {
  const d = useData(duplicatesData, widget, rows, unfilteredRows)
  return (
    <Shell widget={widget} caption={`${widget.tab} · ${widget.keyColumn || '—'} should be unique`} tabError={tabError} ready={d.ready} need="Pick the column that should be unique">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <Stat big value={d.dupes?.toLocaleString('en-IN')} label="Entered more than once" tone={d.dupes ? 'text-rose-600' : 'text-emerald-600'} />
        <Stat value={d.extraRows?.toLocaleString('en-IN')} label="Extra rows" />
        <Stat value={d.blank?.toLocaleString('en-IN')} label="Left blank" tone={d.blank ? 'text-amber-600' : 'text-slate-800'} />
      </div>
      {d.dupes === 0 ? (
        <p className="mt-3 text-sm font-semibold text-emerald-600">✓ Every {widget.keyColumn} is unique</p>
      ) : (
        <div className="mt-2 max-h-48 divide-y divide-slate-100 overflow-y-auto">
          {(d.top || []).map((k) => (
            <button
              key={k.key}
              onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.keyColumn, k.sample))}
              className="flex w-full items-center gap-2 py-1 text-left text-xs hover:bg-slate-50"
              title="Filter the page to these rows"
            >
              <span className="widget-label min-w-0 flex-1 truncate font-mono text-slate-700">{k.sample}</span>
              {k.label && <span className="truncate text-[10px] text-slate-400">{k.label}</span>}
              <span className="widget-value rounded bg-rose-50 px-1.5 font-semibold tabular-nums text-rose-600">{k.count}×</span>
            </button>
          ))}
        </div>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 17. Tornado
// ---------------------------------------------------------------------
export function TornadoWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(tornadoData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell widget={widget} caption={`${widget.tab} · ${widget.splitColumn || '—'} by ${widget.groupBy || '—'}`} tabError={tabError} ready={d.ready} need="Pick the categories and what splits them" empty={d.ready && !d.rows.length}>
      <div className="mb-1 grid grid-cols-[1fr_6rem_1fr] text-[11px] font-semibold">
        <span className="text-right text-indigo-600">{d.left} · {fmt(d.totals?.left)}</span>
        <span />
        <span className="text-teal-600">{d.right} · {fmt(d.totals?.right)}</span>
      </div>
      <div className="space-y-1">
        {(d.rows || []).map((r) => (
          <button
            key={r.name}
            onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, r.name))}
            className="grid w-full grid-cols-[1fr_6rem_1fr] items-center gap-1 text-xs"
          >
            <span className="flex items-center justify-end gap-1">
              <span className="widget-value text-[10px] tabular-nums text-slate-500">{fmt(r.left)}</span>
              <span className="h-3 rounded-l bg-indigo-500" style={{ width: `${(r.left / d.scale) * 100}%` }} />
            </span>
            <span className="widget-label truncate text-center text-slate-700">{r.name}</span>
            <span className="flex items-center gap-1">
              <span className="h-3 rounded-r bg-teal-500" style={{ width: `${(r.right / d.scale) * 100}%` }} />
              <span className="widget-value text-[10px] tabular-nums text-slate-500">{fmt(r.right)}</span>
            </span>
          </button>
        ))}
      </div>
      {d.hidden > 0 && <p className="widget-caption mt-1 text-[10px] text-slate-400">+{d.hidden} more</p>}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 18. Record watch
// ---------------------------------------------------------------------
export function RecordWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(recordData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const word = { day: 'today', week: 'this week', month: 'this month' }[d.grain || 'day']
  const when = (dt) =>
    !dt ? '' : d.grain === 'month' ? dt.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <Shell widget={widget} caption={`${widget.tab} · ${word} against every ${d.grain || 'day'} before`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <Stat big value={fmt(d.current)} label={word} tone={d.isRecord ? 'text-amber-500' : 'text-slate-800'} />
          <Stat value={d.best ? fmt(d.best.value) : '—'} label={d.best ? `Record · ${when(d.best.at)}` : 'No record yet'} />
          <Stat value={d.periods ? `#${d.rank}` : '—'} label={`of ${d.periods} ${d.grain}s`} />
        </div>
        {d.isRecord ? (
          <p className="text-sm font-bold text-amber-600">🏆 A new record</p>
        ) : d.ofRecord !== null ? (
          <div>
            <div className="h-2 w-full rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, d.ofRecord)}%` }} />
            </div>
            <p className="widget-caption mt-1 text-[10px] text-slate-500">
              {pct(d.ofRecord)} of the record{d.average !== null ? ` · usual ${fmt(d.average)}` : ''}
            </p>
          </div>
        ) : null}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 19. Traffic lights
// ---------------------------------------------------------------------
export function LightsWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(lightsData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${d.counts?.red ?? 0} red · ${d.counts?.amber ?? 0} amber · ${d.counts?.green ?? 0} green`}
      tabError={tabError}
      ready={d.ready}
      need="Pick what to make a light for"
      empty={d.ready && !d.list.length}
    >
      {d.needsThresholds && <p className="mb-1 text-[10px] text-amber-600">Set “Green from” in the editor to light them up.</p>}
      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
        {(d.list || []).map((x) => (
          <button
            key={x.name}
            onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, x.name))}
            className="flex items-center gap-2 rounded-lg border border-slate-100 px-2 py-1.5 text-left hover:bg-slate-50"
          >
            <span className="h-4 w-4 shrink-0 rounded-full shadow-inner" style={{ background: LIGHT[x.light], boxShadow: `0 0 8px ${LIGHT[x.light]}88` }} />
            <span className="min-w-0">
              <span className="widget-label block truncate text-[11px] text-slate-600">{x.name}</span>
              <span className="widget-value block text-sm font-bold tabular-nums text-slate-800">{fmt(x.value)}</span>
            </span>
          </button>
        ))}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 20. Week grid
// ---------------------------------------------------------------------
export function WeekGridWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(weekGridData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const color = accent(widget)
  const pickDay = (day) =>
    onCrossFilter?.({
      id: `weekgrid_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: 'all',
      value: dayInput(day),
      conditions: [{ tab: widget.tab, column: widget.dateColumn, operator: 'date_between', value: dayInput(day), value2: dayInput(day) }],
      label: `${widget.dateColumn}: ${day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`,
    })
  return (
    <Shell widget={widget} caption={`${widget.tab} · last ${d.grid?.length || 0} weeks by weekday`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="overflow-x-auto">
        <table className="w-full border-separate text-[10px]" style={{ borderSpacing: 3 }}>
          <thead>
            <tr>
              <th />
              {WEEKDAY_SHORT.map((w) => (
                <th key={w} className="font-medium text-slate-400">
                  {w}
                </th>
              ))}
              <th className="font-medium text-slate-400">Week</th>
            </tr>
          </thead>
          <tbody>
            {(d.grid || []).map((week) => (
              <tr key={week.monday.getTime()}>
                <td className="whitespace-nowrap pr-1 text-slate-400">{week.monday.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</td>
                {week.cells.map((c) => (
                  <td
                    key={c.day.getTime()}
                    onClick={() => c.value && pickDay(c.day)}
                    className={`h-6 rounded text-center tabular-nums ${c.value ? 'cursor-pointer' : ''}`}
                    style={{
                      background: c.value === null ? 'transparent' : c.value ? `${color}${Math.round(25 + (c.value / d.max) * 200).toString(16).padStart(2, '0')}` : '#f1f5f9',
                      color: c.value && c.value / d.max > 0.55 ? 'white' : '#475569',
                    }}
                    title={`${c.day.toLocaleDateString()}: ${c.value === null ? 'ahead' : fmt(c.value)}`}
                  >
                    {c.value ? fmt(c.value) : ''}
                  </td>
                ))}
                <td className="widget-value pl-1 text-right font-semibold tabular-nums text-slate-600">{week.total === null ? '' : fmt(week.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  )
}
