import { useMemo, useState } from 'react'
import { formatNumber } from '../../lib/dataUtils'
import { WEEKDAY_SHORT, dayInput, groupCrossFilter } from '../../lib/moreVisuals'
import {
  DUE_BUCKETS,
  anniversaryData,
  anomaliesData,
  bridgeData,
  chaseData,
  controlData,
  dueConditions,
  dueData,
  forecastData,
  journeyData,
  marimekkoData,
  momentumData,
  monthCalData,
  newcomersData,
  percentilesData,
  podiumData,
  punchcardData,
  seasonalData,
  stageTimeData,
  statusAgeConditions,
  statusAgeData,
  vennConditions,
  vennData,
  yoyData,
} from '../../lib/extraVisuals'
import { Change, Shell, Stat } from './MoreVisuals.jsx'
import Sparkline from './Sparkline.jsx'

// =====================================================================
// Twenty more decision visuals -- see lib/extraVisuals.js for what each answers
// =====================================================================

const src = (w, rows, unfiltered) => (w.ignoreFilters ? unfiltered : rows)
const fmtOf = (w) => (n) => formatNumber(n, w.format || 'comma', w.aggregation)
const pct = (n, signed = false) =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : `${signed && n > 0 ? '+' : ''}${Math.abs(n) >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`
const accent = (w) => w.color || '#4F46E5'
const days = (n) => (n === null || n === undefined ? '—' : `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10} d`)
const shortDay = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const PALETTE = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#94A3B8']
/** A colour at some strength, as #rrggbbaa. */
const tint = (hex, k) => `${hex}${Math.round(20 + Math.max(0, Math.min(1, k)) * 210).toString(16).padStart(2, '0')}`

function useData(fn, widget, rows, unfilteredRows, dateOrder, extra) {
  const source = src(widget, rows, unfilteredRows)
  return useMemo(() => fn(widget, source, { dateOrder, ...extra }), [fn, widget, source, dateOrder, extra])
}

/** "Filter the page to these conditions" -- for clicks that mean more than one group. */
const condFilter = (w, value, conditions, label) => ({ id: `${w.type}_${w.id}`, kind: 'conditions', tab: w.tab, match: 'all', value: String(value), conditions, label })
const dayFilter = (w, column, from, to, label) =>
  condFilter(w, `${dayInput(from)}~${dayInput(to)}`, [{ tab: w.tab, column, operator: 'date_between', value: dayInput(from), value2: dayInput(to) }], label)

/** A plain line through some values, for the SVG charts below. */
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

// ---------------------------------------------------------------------
// 1. Lead time by group
// ---------------------------------------------------------------------
export function StageTimeWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(stageTimeData, widget, rows, unfilteredRows, dateOrder)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${widget.startColumn || '—'} → ${widget.endColumn || '—'} · median, with the slowest tenth`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the two dates and what to compare"
      empty={d.ready && !d.list.length && 'No rows have both dates yet'}
    >
      <div className="mb-2 flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat big value={days(d.overall)} label="Typical, overall" />
        {d.target !== null && (
          <Stat value={`${d.over ?? 0} of ${d.total}`} label={`Took over ${d.target} d`} tone={d.over ? 'text-rose-600' : 'text-emerald-600'} />
        )}
      </div>
      <div className="space-y-1">
        {(d.list || []).slice(0, 12).map((g) => {
          const late = d.target !== null && g.median > d.target
          return (
            <button
              key={g.name}
              onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, g.name))}
              className="grid w-full grid-cols-[minmax(0,7rem)_1fr_3.5rem] items-center gap-2 text-left text-xs"
              title={`${g.name}: median ${days(g.median)}, slowest tenth ${days(g.p90)}, average ${days(g.avg)} · ${g.count} rows`}
            >
              <span className="widget-label truncate text-slate-600">{g.name}</span>
              <span className="relative h-3.5 rounded bg-slate-50">
                <span className="absolute inset-y-[5px] rounded bg-slate-200" style={{ left: 0, width: `${((g.p90 ?? g.median) / d.max) * 100}%` }} />
                <span className="absolute inset-y-0.5 rounded" style={{ left: 0, width: `${(g.median / d.max) * 100}%`, background: late ? '#f87171' : accent(widget) }} />
                {d.target !== null && <span className="absolute inset-y-0 w-0.5 bg-rose-400" style={{ left: `${(d.target / d.max) * 100}%` }} />}
              </span>
              <span className={`widget-value text-right tabular-nums ${late ? 'text-rose-600' : 'text-slate-700'}`}>{days(g.median)}</span>
            </button>
          )
        })}
      </div>
      {d.list?.length > 12 && <p className="widget-caption mt-1 text-[10px] text-slate-400">{d.list.length - 12} more, quicker ones not shown</p>}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 2. Status × age
// ---------------------------------------------------------------------
export function StatusAgeWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(statusAgeData, widget, rows, unfilteredRows, dateOrder)
  const pick = (status, band) =>
    onCrossFilter?.(condFilter(widget, `${status}|${band.label}`, statusAgeConditions(widget, status, band), `${status} · ${band.label}`))
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${widget.statusColumn || '—'} by days since ${widget.dateColumn || '—'}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the status column and the date to age from"
      empty={d.ready && !d.matrix.length}
    >
      <div className="overflow-x-auto">
        <table className="w-full border-separate text-[11px]" style={{ borderSpacing: 2 }}>
          <thead>
            <tr>
              <th />
              {d.bands?.map((b) => (
                <th key={b.label} className="whitespace-nowrap px-1 font-medium text-slate-400">
                  {b.label}
                </th>
              ))}
              <th className="font-medium text-slate-400">All</th>
            </tr>
          </thead>
          <tbody>
            {d.matrix?.slice(0, 12).map((m) => (
              <tr key={m.status}>
                <td className="widget-label max-w-[8rem] truncate pr-1 text-slate-600" title={m.status}>
                  {m.status}
                </td>
                {m.counts.map((n, i) => (
                  <td
                    key={d.bands[i].label}
                    onClick={() => n && pick(m.status, d.bands[i])}
                    className={`h-6 rounded text-center tabular-nums ${n ? 'cursor-pointer font-semibold' : 'text-slate-300'}`}
                    style={{ background: n ? tint(d.bands[i].color.slice(0, 7), n / d.max) : '#f8fafc', color: n && n / d.max > 0.6 ? 'white' : undefined }}
                    title={`${m.status}, ${d.bands[i].label}: ${n}`}
                  >
                    {n || '·'}
                  </td>
                ))}
                <td className="widget-value pl-1 text-right font-semibold tabular-nums text-slate-700">{m.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.matrix?.length > 12 && <p className="widget-caption mt-1 text-[10px] text-slate-400">{d.matrix.length - 12} smaller statuses not shown</p>}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 3. Trend forecast
// ---------------------------------------------------------------------
export function ForecastWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(forecastData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const W = 320
  const H = 130
  const all = d.ready ? [...d.history, ...d.ahead] : []
  const top = Math.max(1, ...all.map((p) => p.high ?? p.value))
  const x = (i) => 4 + (i / Math.max(1, all.length - 1)) * (W - 8)
  const y = (v) => H - 6 - (v / top) * (H - 14)
  const n = d.history?.length || 0
  const band = d.ready ? [...d.ahead.map((p, k) => [x(n + k), y(p.high)]), ...[...d.ahead].reverse().map((p, k) => [x(n + d.ahead.length - 1 - k), y(p.low)])] : []
  const arrow = { up: ['▲ rising', 'text-emerald-600'], down: ['▼ falling', 'text-rose-600'], flat: ['◆ steady', 'text-slate-500'] }[d.direction || 'flat']
  return (
    <Shell widget={widget} caption={`${widget.tab} · learnt from the last ${n} days`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="mb-1 flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat big value={fmt(d.nextTotal)} label={`Next ${d.ahead?.length || 0} days, likely`} />
        <Stat value={<span className={arrow[1]}>{arrow[0]}</span>} label={`${d.perWeek >= 0 ? '+' : ''}${fmt(d.perWeek)} a day, each week`} />
      </div>
      {d.ready && (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full flex-1" style={{ maxHeight: 200 }}>
          <path d={`${path(band)} Z`} fill={accent(widget)} opacity="0.1" />
          <line x1={x(n - 0.5)} x2={x(n - 0.5)} y1="0" y2={H} stroke="#e2e8f0" strokeDasharray="2 3" />
          <path d={path(d.history.map((p, i) => [x(i), y(p.value)]))} fill="none" stroke="#94a3b8" strokeWidth="1.2" />
          <path d={path([[x(n - 1), y(d.history[n - 1]?.value || 0)], ...d.ahead.map((p, k) => [x(n + k), y(p.value)])])} fill="none" stroke={accent(widget)} strokeWidth="2" strokeDasharray="4 3" />
          <text x={x(n - 0.5) + 3} y="9" style={{ fontSize: 8 }} className="fill-slate-400">
            forecast →
          </text>
        </svg>
      )}
      <p className="widget-caption text-[10px] text-slate-400">The straight-line trend so far; the shaded band is where 95 days in 100 would fall.</p>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 4. Month-of-year pattern
// ---------------------------------------------------------------------
export function SeasonalWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(seasonalData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const spread = d.ready ? Math.max(20, ...d.index.filter((v) => v !== null).map((v) => Math.abs(v - 100))) : 1
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${d.years || 0} year${d.years === 1 ? '' : 's'} averaged · 100 = a normal month`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the date column"
      empty={d.ready && !d.months}
    >
      {d.ready && d.best !== null && (
        <p className="widget-caption mb-2 text-[11px] text-slate-500">
          Busiest <b className="text-emerald-600">{d.MONTH[d.best]}</b> · quietest <b className="text-rose-600">{d.MONTH[d.worst]}</b>
        </p>
      )}
      <div className="flex items-stretch gap-1" style={{ height: 130 }}>
        {(d.index || []).map((v, i) => {
          const up = v !== null && v >= 100
          const h = v === null ? 0 : (Math.abs(v - 100) / spread) * 50
          return (
            <div key={d.MONTH[i]} className="flex flex-1 flex-col items-center" title={v === null ? `${d.MONTH[i]}: no data` : `${d.MONTH[i]}: ${Math.round(v)} · a usual ${d.MONTH[i]} is ${fmt(d.avg[i])}`}>
              <div className="relative w-full flex-1">
                <span className="absolute inset-x-0 top-1/2 h-px bg-slate-300" />
                {v !== null && (
                  <span
                    className="absolute inset-x-[15%] rounded-sm"
                    style={{ [up ? 'bottom' : 'top']: '50%', height: `${Math.max(1, h)}%`, background: up ? '#10b981' : '#f87171' }}
                  />
                )}
              </div>
              <span className="widget-value text-[9px] tabular-nums text-slate-500">{v === null ? '' : Math.round(v)}</span>
              <span className="widget-label text-[9px] text-slate-400">{d.MONTH[i][0]}</span>
            </div>
          )
        })}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 5. This year vs last
// ---------------------------------------------------------------------
export function YoyWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(yoyData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell widget={widget} caption={`${widget.tab} · ${d.label || ''} against the year before`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="mb-2 flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat big value={fmt(d.ytd)} label="This year so far" />
        <div>
          <p className="widget-value text-lg font-semibold tabular-nums text-slate-600">{fmt(d.lytd)}</p>
          <p className="widget-label flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
            Same stretch last year <Change value={d.change} good={widget.good || 'up'} />
          </p>
        </div>
      </div>
      <div className="flex items-end gap-1" style={{ height: 130 }}>
        {(d.months || []).map((m) => (
          <div key={m.label} className="flex h-full flex-1 flex-col items-center justify-end" title={`${m.label}: ${m.now === null ? 'ahead' : fmt(m.now)} · last year ${fmt(m.before)}${m.change === null ? '' : ` (${pct(m.change, true)})`}`}>
            <div className="flex w-full flex-1 items-end justify-center gap-px">
              <span className="w-[40%] rounded-t-sm bg-slate-200" style={{ height: `${(m.before / d.max) * 100}%` }} />
              <span className="w-[40%] rounded-t-sm" style={{ height: `${((m.now || 0) / d.max) * 100}%`, background: m.change !== null && m.change < 0 ? '#f87171' : accent(widget) }} />
            </div>
            <span className="widget-label mt-0.5 text-[9px] text-slate-400">{m.label[0]}</span>
          </div>
        ))}
      </div>
      <p className="widget-caption mt-1 flex gap-3 text-[10px] text-slate-400">
        <span>
          <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-slate-200" />
          Last year
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: accent(widget) }} />
          This year
        </span>
      </p>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 6. Change explained
// ---------------------------------------------------------------------
export function BridgeWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(bridgeData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const H = 150
  const y = (v) => H - 18 - (v / (d.top || 1)) * (H - 30)
  const cols = d.ready ? [{ name: 'Before', total: d.start }, ...d.bars, { name: 'Now', total: d.end }] : []
  const W = Math.max(300, cols.length * 38)
  const bw = W / cols.length
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · last ${d.days || 30} days against the ${d.days || 30} before, by ${widget.groupBy || '—'}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the date column and what explains the change"
      empty={d.ready && !d.start && !d.end}
    >
      {d.ready && !d.additive && <p className="widget-caption mb-1 text-[10px] text-amber-600">Steps of an average do not add up exactly — read them as direction.</p>}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full flex-1" style={{ maxHeight: 240 }}>
        {cols.map((c, i) => {
          const total = c.total !== undefined
          const lo = total ? 0 : Math.min(c.from, c.to)
          const hi = total ? c.total : Math.max(c.from, c.to)
          const fill = total ? '#64748b' : c.delta > 0 ? '#10b981' : '#f87171'
          return (
            <g
              key={c.name}
              onClick={() => !total && !c.other && onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, c.name))}
              style={{ cursor: !total && !c.other && onCrossFilter ? 'pointer' : 'default' }}
            >
              <rect x={i * bw + bw * 0.15} width={bw * 0.7} y={y(hi)} height={Math.max(1, y(lo) - y(hi))} rx="2" fill={fill}>
                <title>{total ? `${c.name}: ${fmt(c.total)}` : `${c.name}: ${c.delta > 0 ? '+' : ''}${fmt(c.delta)}`}</title>
              </rect>
              <text x={i * bw + bw / 2} y={y(hi) - 3} textAnchor="middle" style={{ fontSize: 8, fontWeight: 600 }} fill={fill}>
                {total ? fmt(c.total) : `${c.delta > 0 ? '+' : '−'}${fmt(Math.abs(c.delta))}`}
              </text>
              <text x={i * bw + bw / 2} y={H - 5} textAnchor="middle" style={{ fontSize: 7.5 }} className="fill-slate-500">
                {String(c.name).slice(0, 9)}
              </text>
            </g>
          )
        })}
      </svg>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 7. Overlap
// ---------------------------------------------------------------------
export function VennWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(vennData, widget, rows, unfilteredRows, dateOrder)
  const pick = (part, label) => onCrossFilter?.(condFilter(widget, part, vennConditions(widget, part), label))
  const area = (key, n, label) => ({ onClick: () => n && pick(key, label), style: { cursor: n && onCrossFilter ? 'pointer' : 'default' } })
  return (
    <Shell widget={widget} caption={`${widget.tab} · ${(d.total || 0).toLocaleString('en-IN')} rows`} tabError={tabError} ready={d.ready} need="Pick the two things to overlap" empty={d.ready && !d.total}>
      {d.ready && (
        <>
          <svg viewBox="0 0 300 140" className="w-full flex-1" style={{ maxHeight: 200 }}>
            <circle cx="115" cy="70" r="58" fill="#4F46E5" opacity="0.16" stroke="#4F46E5" strokeOpacity="0.4" />
            <circle cx="185" cy="70" r="58" fill="#0EA5E9" opacity="0.16" stroke="#0EA5E9" strokeOpacity="0.4" />
            <g {...area('onlyA', d.onlyA, `Only ${d.aName}`)}>
              <rect x="57" y="30" width="60" height="80" fill="transparent" />
              <text x="88" y="74" textAnchor="middle" style={{ fontSize: 17, fontWeight: 700 }} fill="#4338ca">
                {d.onlyA.toLocaleString('en-IN')}
              </text>
              <text x="88" y="88" textAnchor="middle" style={{ fontSize: 7.5 }} className="fill-slate-500">
                only
              </text>
            </g>
            <g {...area('both', d.both, `${d.aName} and ${d.bName}`)}>
              <rect x="128" y="30" width="44" height="80" fill="transparent" />
              <text x="150" y="74" textAnchor="middle" style={{ fontSize: 17, fontWeight: 800 }} fill="#0f172a">
                {d.both.toLocaleString('en-IN')}
              </text>
              <text x="150" y="88" textAnchor="middle" style={{ fontSize: 7.5 }} className="fill-slate-500">
                both
              </text>
            </g>
            <g {...area('onlyB', d.onlyB, `Only ${d.bName}`)}>
              <rect x="183" y="30" width="60" height="80" fill="transparent" />
              <text x="212" y="74" textAnchor="middle" style={{ fontSize: 17, fontWeight: 700 }} fill="#0369a1">
                {d.onlyB.toLocaleString('en-IN')}
              </text>
              <text x="212" y="88" textAnchor="middle" style={{ fontSize: 7.5 }} className="fill-slate-500">
                only
              </text>
            </g>
            <text x="60" y="10" style={{ fontSize: 8.5, fontWeight: 600 }} fill="#4338ca">
              {String(d.aName).slice(0, 26)}
            </text>
            <text x="240" y="10" textAnchor="end" style={{ fontSize: 8.5, fontWeight: 600 }} fill="#0369a1">
              {String(d.bName).slice(0, 26)}
            </text>
          </svg>
          <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
            <span>
              <b className="text-slate-700">{pct(d.ofA)}</b> of {d.aName} also {d.bName}
            </span>
            <span>
              <b className="text-slate-700">{pct(d.ofB)}</b> of {d.bName} also {d.aName}
            </span>
            <button className="underline-offset-2 hover:underline" onClick={() => d.neither && pick('neither', 'Neither')}>
              Neither: <b className="text-slate-700">{d.neither.toLocaleString('en-IN')}</b>
            </button>
          </div>
        </>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 8. Control chart
// ---------------------------------------------------------------------
export function ControlWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(controlData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const W = 320
  const H = 130
  const n = d.series?.length || 1
  const x = (i) => 6 + (i / Math.max(1, n - 1)) * (W - 12)
  const y = (v) => H - 6 - (v / (d.max || 1)) * (H - 14)
  const line = (v, color, label) => (
    <g>
      <line x1="0" x2={W} y1={y(v)} y2={y(v)} stroke={color} strokeDasharray="4 3" strokeWidth="0.8" />
      <text x={W - 2} y={y(v) - 2} textAnchor="end" style={{ fontSize: 7 }} fill={color}>
        {label} {fmt(v)}
      </text>
    </g>
  )
  return (
    <Shell widget={widget} caption={`${widget.tab} · each day of the last ${n} · normal band = average ± 2 spreads`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className="mb-1 flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat value={d.outs?.length ?? 0} label="Unusual days" tone={d.outs?.length ? 'text-rose-600' : 'text-emerald-600'} />
        <Stat value={fmt(d.mean)} label="Average day" />
        {d.shift && <Stat value={<span className="text-amber-600">{d.shift === 'above' ? '▲ shifted up' : '▼ shifted down'}</span>} label="7+ days in a row on one side" />}
      </div>
      {d.ready && (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full flex-1" style={{ maxHeight: 200 }}>
          <rect x="0" width={W} y={y(d.ucl)} height={Math.max(0, y(d.lcl) - y(d.ucl))} fill="#10b981" opacity="0.06" />
          {line(d.ucl, '#ef4444', 'high')}
          {line(d.mean, '#64748b', 'avg')}
          {d.lcl > 0 && line(d.lcl, '#ef4444', 'low')}
          <path d={path(d.series.map((p, i) => [x(i), y(p.value)]))} fill="none" stroke={accent(widget)} strokeWidth="1.3" />
          {d.series.map((p, i) =>
            p.out ? (
              <circle
                key={p.day.getTime()}
                cx={x(i)}
                cy={y(p.value)}
                r="3.2"
                fill={p.out === 'high' ? '#ef4444' : '#f59e0b'}
                stroke="white"
                onClick={() => onCrossFilter?.(dayFilter(widget, widget.dateColumn, p.day, p.day, `${widget.dateColumn}: ${shortDay(p.day)}`))}
                style={{ cursor: onCrossFilter ? 'pointer' : 'default' }}
              >
                <title>{`${p.day.toLocaleDateString()}: ${fmt(p.value)} — unusually ${p.out}`}</title>
              </circle>
            ) : null,
          )}
        </svg>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 9. Unusual today
// ---------------------------------------------------------------------
export function AnomaliesWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(anomaliesData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const when = d.span === 1 ? 'Today' : 'Last 7 days'
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${when.toLowerCase()} against each one’s own usual · flagged beyond ±${d.flag || 30}%`}
      tabError={tabError}
      ready={d.ready}
      need="Pick what to watch and the date column"
      empty={d.ready && !d.list.length}
    >
      <p className={`mb-2 text-sm font-semibold ${d.flagged ? 'text-rose-600' : 'text-emerald-600'}`}>
        {d.flagged ? `${d.flagged} out of the ordinary` : 'Everyone is within their usual range'}
      </p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-slate-400">
            <th className="text-left font-medium" />
            <th className="text-right font-medium">{when}</th>
            <th className="text-right font-medium">Usual</th>
            <th className="w-16" />
          </tr>
        </thead>
        <tbody>
          {(d.list || []).slice(0, 10).map((x) => (
            <tr
              key={x.name}
              onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, x.name))}
              className={`cursor-pointer border-t border-slate-50 hover:bg-slate-50 ${x.flagged ? '' : 'opacity-60'}`}
            >
              <td className="widget-label truncate py-1.5 text-slate-700">
                {x.flagged && <span className="mr-1 text-rose-500">●</span>}
                {x.name}
              </td>
              <td className="widget-value py-1.5 text-right font-semibold tabular-nums text-slate-800">{fmt(x.recent)}</td>
              <td className="py-1.5 text-right tabular-nums text-slate-400">{fmt(x.usual)}</td>
              <td className="py-1.5 text-right">{x.change === null ? <span className="rounded bg-indigo-50 px-1 text-[10px] text-indigo-600">new</span> : <Change value={x.change} good={widget.good || 'up'} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 10. Number spread
// ---------------------------------------------------------------------
export function PercentilesWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(percentilesData, widget, rows, unfilteredRows, dateOrder)
  const unit = widget.unit ? ` ${widget.unit}` : ''
  const f = (n) => `${formatNumber(n, widget.format || 'comma')}${unit}`
  const span = d.count ? d.max - d.min || 1 : 1
  const at = (v) => `${((v - d.min) / span) * 100}%`
  const marks = d.count
    ? [
        ['Lowest', d.min],
        ['Low (10%)', d.p10],
        ['Typical', d.p50],
        ['High (90%)', d.p90],
        ['Highest', d.max],
      ]
    : []
  return (
    <Shell widget={widget} caption={`${widget.tab} · ${widget.column || '—'} · ${(d.count || 0).toLocaleString('en-IN')} numbers`} tabError={tabError} ready={d.ready} need="Pick a number column" empty={d.ready && !d.count && 'No numbers in that column'}>
      {d.count > 0 && (
        <div className="flex flex-1 flex-col justify-center gap-4">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
            <Stat big value={f(d.p50)} label="Typical (median)" />
            <Stat value={`${f(d.p25)} – ${f(d.p75)}`} label="The middle half" />
            <Stat value={f(d.mean)} label="Average" />
          </div>
          <div className="relative mx-2 h-10">
            <span className="absolute inset-x-0 top-1/2 h-px bg-slate-300" />
            <span className="absolute top-[35%] h-[30%] rounded-full bg-slate-200" style={{ left: at(d.p10), width: `calc(${at(d.p90)} - ${at(d.p10)})` }} />
            <span className="absolute top-[20%] h-[60%] rounded" style={{ left: at(d.p25), width: `calc(${at(d.p75)} - ${at(d.p25)})`, background: accent(widget), opacity: 0.75 }} />
            <span className="absolute top-[10%] h-[80%] w-0.5 bg-slate-900" style={{ left: at(d.p50) }} />
          </div>
          <div className="grid grid-cols-5 gap-1 text-center">
            {marks.map(([label, v]) => (
              <div key={label}>
                <p className="widget-value text-xs font-semibold tabular-nums text-slate-700">{f(v)}</p>
                <p className="widget-label text-[9px] uppercase tracking-wide text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 11. Due & overdue
// ---------------------------------------------------------------------
const DUE_LOOK = {
  overdue: ['Overdue', 'bg-rose-50 text-rose-700 ring-rose-200'],
  today: ['Due today', 'bg-amber-50 text-amber-700 ring-amber-200'],
  tomorrow: ['Tomorrow', 'bg-sky-50 text-sky-700 ring-sky-200'],
  soon: ['Later', 'bg-slate-50 text-slate-600 ring-slate-200'],
}
export function DueWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(dueData, widget, rows, unfilteredRows, dateOrder)
  const when = (n) => (n < 0 ? `${-n} d late` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} d`)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · by ${widget.dateColumn || '—'}${widget.closedColumn ? ` · open until ${widget.closedColumn} is filled` : ''}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the due date column"
    >
      <div className="mb-2 grid grid-cols-4 gap-1.5">
        {DUE_BUCKETS.map((b) => (
          <button
            key={b}
            onClick={() => d.counts[b] && onCrossFilter?.(condFilter(widget, b, dueConditions(widget, b), DUE_LOOK[b][0]))}
            className={`rounded-lg px-1 py-1.5 text-center ring-1 ${DUE_LOOK[b][1]}`}
          >
            <p className="widget-value text-xl font-bold tabular-nums">{d.counts?.[b] ?? 0}</p>
            <p className="widget-label text-[9px] font-semibold uppercase tracking-wide">{b === 'soon' ? `Next ${d.ahead} d` : DUE_LOOK[b][0]}</p>
          </button>
        ))}
      </div>
      {d.oldestOverdue > 0 && <p className="widget-caption mb-1 text-[10px] text-rose-500">The oldest is {d.oldestOverdue} days late</p>}
      <ul className="min-h-0 flex-1 divide-y divide-slate-50 overflow-y-auto text-xs">
        {(d.items || []).slice(0, 15).map((x, i) => (
          <li key={i} className="flex items-center justify-between gap-2 py-1">
            <span className="widget-label truncate text-slate-700">{x.label || shortDay(x.day)}</span>
            <span className={`shrink-0 tabular-nums ${x.days < 0 ? 'font-semibold text-rose-600' : x.days === 0 ? 'font-semibold text-amber-600' : 'text-slate-400'}`}>
              {x.label ? `${shortDay(x.day)} · ` : ''}
              {when(x.days)}
            </span>
          </li>
        ))}
      </ul>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 12. Coming anniversaries
// ---------------------------------------------------------------------
export function AnniversaryWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(anniversaryData, widget, rows, unfilteredRows, dateOrder)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${widget.dateColumn || '—'} coming round in the next ${d.ahead || 30} days`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the date column"
      empty={d.ready && !d.total && `None in the next ${d.ahead} days`}
    >
      <div className="mb-2 flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat big value={d.today ?? 0} label="Today" tone={d.today ? 'text-rose-600' : ''} />
        <Stat value={d.week ?? 0} label="This week" />
        <Stat value={d.total ?? 0} label={`Next ${d.ahead || 30} days`} />
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-slate-50 overflow-y-auto text-xs">
        {(d.items || []).slice(0, 20).map((x, i) => (
          <li key={i} className="flex items-center justify-between gap-2 py-1">
            <span className="widget-label truncate text-slate-700">
              {x.away === 0 && '🎉 '}
              {x.label || shortDay(x.next)}
            </span>
            <span className="shrink-0 text-slate-400">
              <span className="mr-2 rounded bg-indigo-50 px-1 text-[10px] font-semibold text-indigo-600">{x.years} yr</span>
              {x.label ? `${shortDay(x.next)} · ` : ''}
              {x.away === 0 ? 'today' : x.away === 1 ? 'tomorrow' : `in ${x.away} d`}
            </span>
          </li>
        ))}
      </ul>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 13. Journey funnel
// ---------------------------------------------------------------------
export function JourneyWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(journeyData, widget, rows, unfilteredRows, dateOrder)
  const pick = (col) =>
    onCrossFilter?.(condFilter(widget, col, [{ tab: widget.tab, column: col, operator: 'is_not_empty', value: '', value2: '' }], `${col}: reached`))
  return (
    <Shell widget={widget} caption={`${widget.tab} · a step is reached when its column is filled`} tabError={tabError} ready={d.ready} need="Pick at least two step columns, in order" empty={d.ready && !d.first && 'No row has reached the first step'}>
      <div className="space-y-1.5">
        {(d.steps || []).map((s, i) => {
          const worst = d.worst?.i === i
          return (
            <div key={s.name}>
              {i > 0 && (
                <p className={`pl-2 text-[10px] ${worst ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>
                  ↓ {pct(s.fromPrev)} go on{s.days !== null ? ` · ${days(s.days)} typically` : ''}
                  {worst ? ' · the biggest drop' : ''}
                </p>
              )}
              <button onClick={() => pick(s.name)} className="grid w-full grid-cols-[minmax(0,8rem)_1fr_4.5rem] items-center gap-2 text-left text-xs">
                <span className="widget-label truncate text-slate-600">{s.name}</span>
                <span className="flex h-5 justify-center rounded bg-slate-50">
                  <span className="h-full rounded" style={{ width: `${s.ofFirst ?? 0}%`, background: accent(widget), opacity: 1 - i * 0.12 }} />
                </span>
                <span className="widget-value text-right tabular-nums text-slate-700">
                  {s.reached.toLocaleString('en-IN')} <span className="text-[10px] text-slate-400">{i ? pct(s.ofFirst) : ''}</span>
                </span>
              </button>
            </div>
          )
        })}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 14. Podium
// ---------------------------------------------------------------------
const MEDAL = [
  ['🥇', '#f59e0b', 100],
  ['🥈', '#94a3b8', 72],
  ['🥉', '#b45309', 55],
]
export function PodiumWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(podiumData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const order = [1, 0, 2].filter((i) => d.top?.[i])
  const pick = (name) => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, name))
  return (
    <Shell widget={widget} caption={`${widget.tab} · by ${widget.groupBy || '—'}`} tabError={tabError} ready={d.ready} need="Pick what to rank" empty={d.ready && !d.top.length}>
      <div className="flex items-end justify-center gap-2" style={{ height: 150 }}>
        {order.map((i) => {
          const p = d.top[i]
          return (
            <button key={p.name} onClick={() => pick(p.name)} className="flex w-1/3 max-w-[8rem] flex-col items-center justify-end" style={{ height: '100%' }}>
              <span className="text-2xl leading-none">{MEDAL[i][0]}</span>
              <span className="widget-label mt-1 w-full truncate text-center text-xs font-semibold text-slate-700" title={p.name}>
                {p.name}
              </span>
              <span className="widget-value text-sm font-bold tabular-nums" style={{ color: MEDAL[i][1] }}>
                {fmt(p.value)}
              </span>
              <span className="mt-1 flex w-full items-start justify-center rounded-t-md pt-1 text-lg font-black text-white" style={{ height: `${MEDAL[i][2] * 0.6}%`, background: MEDAL[i][1] }}>
                {i + 1}
              </span>
            </button>
          )
        })}
      </div>
      {d.rest?.length > 0 && (
        <ol className="mt-2 divide-y divide-slate-50 text-xs">
          {d.rest.map((p, i) => (
            <li key={p.name} onClick={() => pick(p.name)} className="flex cursor-pointer items-center gap-2 py-1 hover:bg-slate-50">
              <span className="w-5 font-bold tabular-nums text-slate-400">{i + 4}</span>
              <span className="widget-label flex-1 truncate text-slate-600">{p.name}</span>
              <span className="widget-value tabular-nums text-slate-700">{fmt(p.value)}</span>
            </li>
          ))}
        </ol>
      )}
      {d.hidden > 0 && <p className="widget-caption mt-1 text-[10px] text-slate-400">{d.hidden} more</p>}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 15. Day × hour punchcard
// ---------------------------------------------------------------------
export function PunchcardWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(punchcardData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const hours = d.ready ? Array.from({ length: d.to - d.from + 1 }, (_, i) => d.from + i) : []
  const cw = 300 / Math.max(1, hours.length)
  const H = 7 * 16 + 14
  const hr = (h) => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`)
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · ${widget.dateColumn || '—'} · ${(d.timed || 0).toLocaleString('en-IN')} rows with a time`}
      tabError={tabError}
      ready={d.ready}
      need="Pick a date & time column"
      empty={d.ready && !d.timed && 'That column has no times in it'}
    >
      {d.peak && (
        <p className="widget-caption mb-1 text-[11px] text-slate-500">
          Busiest: <b className="text-slate-700">{d.peak.day} {hr(d.peak.hour)}</b> ({fmt(d.peak.value)})
        </p>
      )}
      <svg viewBox={`0 0 ${330} ${H}`} className="w-full flex-1" style={{ maxHeight: 220 }}>
        {WEEKDAY_SHORT.map((w, r) => (
          <g key={w}>
            <text x="0" y={r * 16 + 11} style={{ fontSize: 8 }} className="fill-slate-400">
              {w}
            </text>
            {hours.map((h, c) => {
              const v = d.values[r][h]
              return v > 0 ? (
                <circle key={h} cx={28 + c * cw + cw / 2} cy={r * 16 + 8} r={Math.max(1.2, Math.sqrt(v / d.max) * Math.min(7, cw / 2 - 0.5))} fill={accent(widget)} opacity={0.35 + (v / d.max) * 0.65}>
                  <title>{`${w} ${hr(h)}: ${fmt(v)}`}</title>
                </circle>
              ) : (
                <circle key={h} cx={28 + c * cw + cw / 2} cy={r * 16 + 8} r="0.8" fill="#e2e8f0" />
              )
            })}
          </g>
        ))}
        {hours.map((h, c) =>
          c % Math.ceil(hours.length / 8) === 0 ? (
            <text key={h} x={28 + c * cw + cw / 2} y={H - 2} textAnchor="middle" style={{ fontSize: 7.5 }} className="fill-slate-400">
              {hr(h)}
            </text>
          ) : null,
        )}
      </svg>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 16. Momentum
// ---------------------------------------------------------------------
export function MomentumWidget({ widget, rows, unfilteredRows, tabError, dateOrder }) {
  const d = useData(momentumData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const look = {
    up: ['🚀', 'Speeding up', 'text-emerald-600', 'bg-emerald-50'],
    down: ['🐢', 'Slowing down', 'text-rose-600', 'bg-rose-50'],
    flat: ['➡️', 'Holding steady', 'text-slate-600', 'bg-slate-50'],
  }[d.state || 'flat']
  return (
    <Shell widget={widget} caption={`${widget.tab} · per day, complete days only`} tabError={tabError} ready={d.ready} need="Pick the date column">
      <div className={`mb-2 flex items-center gap-3 rounded-lg px-3 py-2 ${look[3]}`}>
        <span className="text-3xl leading-none">{look[0]}</span>
        <div>
          <p className={`widget-value text-lg font-bold ${look[2]}`}>{look[1]}</p>
          <p className="widget-label text-[11px] text-slate-500">
            {pct(d.change, true)} — the last week against the last four
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat value={fmt(d.a7)} label="A day, last 7" />
        <Stat value={fmt(d.a28)} label="A day, last 28" />
      </div>
      <div className="mt-2">
        <Sparkline values={d.ma7 || []} color={accent(widget)} width={260} height={34} />
        <p className="widget-caption text-[10px] text-slate-400">7-day average over the last 4 weeks</p>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 17. Mosaic
// ---------------------------------------------------------------------
export function MarimekkoWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(marimekkoData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  const color = (seg) => PALETTE[Math.max(0, d.segments.indexOf(seg)) % PALETTE.length]
  const pick = (group, seg) =>
    onCrossFilter?.(
      seg === null || seg === 'Other'
        ? groupCrossFilter(widget, widget.groupBy, group)
        : condFilter(
            widget,
            `${group}|${seg}`,
            [
              { tab: widget.tab, column: widget.groupBy, operator: 'equals', value: group, value2: '' },
              { tab: widget.tab, column: widget.splitColumn, operator: 'equals', value: seg, value2: '' },
            ],
            `${group} · ${seg}`,
          ),
    )
  return (
    <Shell
      widget={widget}
      caption={`${widget.tab} · width = ${widget.groupBy || '—'}’s share · split by ${widget.splitColumn || '—'}`}
      tabError={tabError}
      ready={d.ready}
      need="Pick the columns and what to split each by"
      empty={d.ready && !d.cols.length}
    >
      <div className="flex flex-1 gap-0.5" style={{ minHeight: 140 }}>
        {(d.cols || []).map((c) => (
          <div key={c.name} className="flex min-w-0 flex-col" style={{ width: `${c.width}%` }}>
            <div className="flex flex-1 flex-col-reverse gap-px overflow-hidden rounded-sm">
              {c.parts.map((p) =>
                p.share > 0 ? (
                  <button
                    key={p.name}
                    onClick={() => pick(c.name, p.name)}
                    className="flex items-center justify-center overflow-hidden text-[9px] font-semibold text-white"
                    style={{ height: `${p.share}%`, background: color(p.name) }}
                    title={`${c.name} · ${p.name}: ${fmt(p.value)} (${pct(p.share)} of ${c.name})`}
                  >
                    {p.share >= 14 && c.width >= 8 ? pct(p.share) : ''}
                  </button>
                ) : null,
              )}
            </div>
            <button onClick={() => pick(c.name, null)} className="widget-label mt-0.5 truncate text-center text-[9px] text-slate-500" title={`${c.name}: ${fmt(c.value)} (${pct(c.width)})`}>
              {c.name}
            </button>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
        {(d.segments || []).map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm" style={{ background: color(s) }} />
            {s}
          </span>
        ))}
        {d.hidden > 0 && <span className="text-slate-400">· {d.hidden} smaller columns not shown</span>}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 18. Month calendar
// ---------------------------------------------------------------------
export function MonthCalWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const [shift, setShift] = useState(0)
  const month = useMemo(() => {
    const now = new Date()
    return { month: new Date(now.getFullYear(), now.getMonth() + shift, 1) }
  }, [shift])
  const d = useData(monthCalData, widget, rows, unfilteredRows, dateOrder, month)
  const fmt = fmtOf(widget)
  const color = accent(widget)
  return (
    <Shell widget={widget} caption={`${widget.tab} · by ${widget.dateColumn || '—'}${d.goal ? ` · goal ${fmt(d.goal)} a day` : ''}`} tabError={tabError} ready={d.ready} need="Pick the date column">
      {d.ready && (
        <>
          <div className="mb-1 flex items-center justify-between text-xs">
            <button onClick={() => setShift((s) => s - 1)} className="rounded px-2 py-0.5 text-slate-500 hover:bg-slate-100" aria-label="Previous month">
              ‹
            </button>
            <span className="font-semibold text-slate-700">
              {d.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · <span className="widget-value tabular-nums">{fmt(d.total)}</span>
              {d.goal ? <span className="ml-1 text-[10px] font-normal text-slate-400">({d.hits} days on goal)</span> : null}
            </span>
            <button onClick={() => setShift((s) => Math.min(0, s + 1))} disabled={shift >= 0} className="rounded px-2 py-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="Next month">
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-[10px]">
            {WEEKDAY_SHORT.map((w) => (
              <span key={w} className="text-center font-medium text-slate-400">
                {w[0]}
              </span>
            ))}
            {d.cells.map((c, i) =>
              c ? (
                <button
                  key={i}
                  onClick={() => c.value && onCrossFilter?.(dayFilter(widget, widget.dateColumn, c.day, c.day, `${widget.dateColumn}: ${shortDay(c.day)}`))}
                  className={`flex h-9 flex-col items-center justify-center rounded ${c.today ? 'ring-2 ring-slate-800' : ''}`}
                  style={{ background: c.value === null ? '#fafafa' : c.value ? tint(color, c.value / d.max) : '#f1f5f9', color: c.value && c.value / d.max > 0.55 ? 'white' : '#475569' }}
                  title={`${c.day.toLocaleDateString()}: ${c.value === null ? 'ahead' : fmt(c.value)}`}
                >
                  <span className="leading-none opacity-70">{c.day.getDate()}</span>
                  <span className="widget-value font-semibold leading-tight tabular-nums">
                    {c.value ? fmt(c.value) : ''}
                    {c.hit === true ? ' ✓' : ''}
                  </span>
                </button>
              ) : (
                <span key={i} />
              ),
            )}
          </div>
        </>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 19. Newcomers
// ---------------------------------------------------------------------
export function NewcomersWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(newcomersData, widget, rows, unfilteredRows, dateOrder)
  const color = accent(widget)
  const label = (at) => (d.grain === 'month' ? at.toLocaleDateString(undefined, { month: 'short' }) : shortDay(at))
  const pick = (at) => {
    const to = d.grain === 'month' ? new Date(at.getFullYear(), at.getMonth() + 1, 0) : new Date(at.getFullYear(), at.getMonth(), at.getDate() + 6)
    onCrossFilter?.(dayFilter(widget, widget.dateColumn, at, to, `${widget.dateColumn}: ${label(at)}`))
  }
  return (
    <Shell widget={widget} caption={`${widget.tab} · each ${widget.keyColumn || '—'} counted once a ${d.grain || 'week'}`} tabError={tabError} ready={d.ready} need="Pick who it is and the date column">
      <div className="mb-2 flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat big value={(d.lastFresh ?? 0).toLocaleString('en-IN')} label={`New this ${d.grain || 'week'}`} />
        <Stat value={d.avgFresh === null || d.avgFresh === undefined ? '—' : Math.round(d.avgFresh).toLocaleString('en-IN')} label={`New in a usual ${d.grain || 'week'}`} />
      </div>
      <div className="flex items-end gap-0.5" style={{ height: 120 }}>
        {(d.periods || []).map((p) => (
          <button key={p.at.getTime()} onClick={() => pick(p.at)} className="flex h-full flex-1 flex-col justify-end" title={`${label(p.at)}: ${p.fresh} new, ${p.back} returning`}>
            <span className="w-full rounded-t-sm bg-slate-200" style={{ height: `${(p.back / d.max) * 100}%` }} />
            <span className="w-full" style={{ height: `${(p.fresh / d.max) * 100}%`, background: color }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[9px] text-slate-400">
        <span>{d.periods?.[0] && label(d.periods[0].at)}</span>
        <span className="flex gap-3">
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: color }} />
            New
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-slate-200" />
            Returning
          </span>
        </span>
        <span>{d.periods?.length ? label(d.periods[d.periods.length - 1].at) : ''}</span>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------
// 20. Chase board
// ---------------------------------------------------------------------
export function ChaseWidget({ widget, rows, unfilteredRows, tabError, dateOrder, onCrossFilter }) {
  const d = useData(chaseData, widget, rows, unfilteredRows, dateOrder)
  const fmt = fmtOf(widget)
  return (
    <Shell widget={widget} caption={`${widget.tab} · by ${widget.groupBy || '—'} · what each needs to move up one`} tabError={tabError} ready={d.ready} need="Pick what to rank" empty={d.ready && !d.list.length}>
      <ol className="divide-y divide-slate-50 text-xs">
        {(d.list || []).map((x) => (
          <li key={x.name} onClick={() => onCrossFilter?.(groupCrossFilter(widget, widget.groupBy, x.name))} className="flex cursor-pointer items-center gap-2 py-1.5 hover:bg-slate-50">
            <span className={`w-6 text-center font-bold tabular-nums ${x.rank === 1 ? 'text-amber-500' : 'text-slate-400'}`}>{x.rank === 1 ? '👑' : x.rank}</span>
            <span className="widget-label min-w-0 flex-1 truncate text-slate-700">{x.name}</span>
            <span className="widget-value w-16 text-right font-semibold tabular-nums text-slate-800">{fmt(x.value)}</span>
            <span className="w-32 truncate text-right text-[10px]" title={x.above ? `${fmt(x.gap)} more to pass ${x.above}` : ''}>
              {x.gap === null ? (
                d.lead !== null && x.rank === 1 ? <span className="font-semibold text-emerald-600">leads by {fmt(d.lead)}</span> : <span className="text-slate-300">—</span>
              ) : (
                <span className="text-slate-500">
                  <b className="text-indigo-600">+{fmt(x.gap)}</b> to pass {x.above}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {d.hidden > 0 && <p className="widget-caption mt-1 text-[10px] text-slate-400">{d.hidden} more</p>}
    </Shell>
  )
}
