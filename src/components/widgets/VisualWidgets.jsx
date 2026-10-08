import { useMemo } from 'react'
import { formatNumber } from '../../lib/dataUtils'
import { PACE_STATUS, ageingConditions, ageingData, paceData, tilesData } from '../../lib/visualWidgets'
import Sparkline from './Sparkline.jsx'

// =====================================================================
// Ageing ladder, target pace, tile board -- see lib/visualWidgets.js
// =====================================================================

const sourceRows = (widget, rows, unfilteredRows) => (widget.ignoreFilters ? unfilteredRows : rows)

function Shell({ widget, icon, caption, tabError, children }) {
  return (
    <div className="card flex h-full flex-col">
      <div className="mb-2">
        <h2 className="widget-title">
          <span className="widget-icon">{icon}</span> {widget.title}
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
      ) : (
        children
      )}
    </div>
  )
}

const fmtOf = (widget) => (n) => formatNumber(n, widget.format || 'comma', widget.aggregation)
const pct = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : `${n >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`)

// ---------------------------------------------------------------------
// Ageing ladder
// ---------------------------------------------------------------------
export function AgeingWidget({ widget, rows, unfilteredRows, tabError, onCrossFilter }) {
  const source = sourceRows(widget, rows, unfilteredRows)
  const data = useMemo(() => ageingData(widget, source), [widget, source])
  const fmt = fmtOf(widget)

  const drill = (band) =>
    onCrossFilter &&
    onCrossFilter({
      id: `ageing_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: 'all',
      value: band.label,
      conditions: ageingConditions(widget, band),
      label: `${widget.dateColumn}: ${band.label} old`,
    })

  return (
    <Shell
      widget={widget}
      icon="⏳"
      caption={`${widget.tab} · age from ${widget.dateColumn || '—'}${widget.closedColumn ? ` · open only (no ${widget.closedColumn})` : ''}`}
      tabError={tabError}
    >
      {!data.ready ? (
        <p className="empty-state">Pick the date the wait starts from</p>
      ) : data.bands.every((b) => b.count === 0) ? (
        <p className="empty-state">Nothing waiting</p>
      ) : (
        <div className="flex flex-1 flex-col gap-3">
          {/* The headline: how old, on average, and how bad the tail is. */}
          <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
            <div>
              <p className="widget-value text-2xl font-bold leading-none tabular-nums text-slate-800">
                {data.avgAge === null ? '—' : Math.round(data.avgAge)}
                <span className="ml-1 text-xs font-medium text-slate-400">days avg.</span>
              </p>
              <p className="widget-label mt-1 text-[10px] uppercase tracking-wide text-slate-500">Average age</p>
            </div>
            {data.stuckDays !== null && (
              <div>
                <p className={`widget-value text-2xl font-bold leading-none tabular-nums ${data.stuck ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {data.stuck.toLocaleString('en-IN')}
                </p>
                <p className="widget-label mt-1 text-[10px] uppercase tracking-wide text-slate-500">Over {data.stuckDays} days</p>
              </div>
            )}
            {data.oldest && (
              <div className="min-w-0">
                <p className="widget-value truncate text-sm font-semibold text-slate-700">
                  {data.oldest.label || 'Oldest'} · {data.oldest.days} d
                </p>
                <p className="widget-label mt-1 text-[10px] uppercase tracking-wide text-slate-500">Oldest waiting</p>
              </div>
            )}
          </div>

          {/* The ladder: one bar, each band as wide as its share. */}
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
            {data.bands
              .filter((b) => b.share > 0)
              .map((b) => (
                <button
                  key={b.label}
                  onClick={() => drill(b)}
                  title={`${b.label}: ${fmt(b.value)} (${pct(b.share)})`}
                  className={onCrossFilter ? 'cursor-pointer transition-opacity hover:opacity-80' : 'cursor-default'}
                  style={{ width: `${b.share}%`, background: b.color }}
                />
              ))}
          </div>

          {/* The bands, as steps of a ladder: youngest to oldest. */}
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(data.bands.length, 6)}, minmax(0, 1fr))` }}>
            {data.bands.map((b) => (
              <button
                key={b.label}
                onClick={() => b.count > 0 && drill(b)}
                className={`rounded-lg border px-1.5 py-1.5 text-left ${b.count > 0 && onCrossFilter ? 'cursor-pointer hover:bg-slate-50' : 'cursor-default'}`}
                style={{ borderColor: `${b.color}55`, borderTopWidth: 3, borderTopColor: b.color }}
                title={onCrossFilter && b.count ? `Filter the page to ${b.label} old` : b.label}
              >
                <span className="widget-label block text-[10px] font-semibold text-slate-500">{b.label}</span>
                <span className="widget-value block text-base font-bold tabular-nums text-slate-800">{fmt(b.value)}</span>
                <span className="block text-[10px] tabular-nums text-slate-400">{pct(b.share)}</span>
              </button>
            ))}
          </div>
          {data.undated > 0 && (
            <p className="widget-caption text-[10px] text-slate-400">{data.undated.toLocaleString('en-IN')} rows have no date and are not counted</p>
          )}
        </div>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// Target pace
// ---------------------------------------------------------------------
const TONE = {
  good: 'bg-emerald-50 text-emerald-700',
  warn: 'bg-amber-50 text-amber-700',
  bad: 'bg-rose-50 text-rose-700',
  flat: 'bg-slate-100 text-slate-500',
}

export function PaceWidget({ widget, rows, unfilteredRows, tabError, dateOrder = 'DMY' }) {
  const source = sourceRows(widget, rows, unfilteredRows)
  const data = useMemo(() => paceData(widget, source, { dateOrder }), [widget, source, dateOrder])
  const fmt = fmtOf(widget)
  const color = widget.color || '#4F46E5'
  const status = PACE_STATUS[data.status] || PACE_STATUS.none

  // The picture: the running total against the straight line to target,
  // and where today's pace carries it.
  const chart = useMemo(() => {
    if (!data.ready || data.days.length < 2) return null
    const W = 300
    const H = 90
    const n = data.days.length - 1
    const top = Math.max(1, data.target || 0, data.projected || 0, ...data.cumulative.map((c) => c.value)) * 1.05
    const x = (i) => (i / n) * W
    const y = (v) => H - (v / top) * H
    const line = data.cumulative.map((c, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(c.value).toFixed(1)}`).join(' ')
    const last = data.cumulative.length - 1
    return {
      W,
      H,
      line,
      area: data.cumulative.length ? `${line} L${x(last)},${H} L0,${H} Z` : '',
      ideal: data.target ? `M0,${H} L${W},${y(data.target)}` : null,
      projection:
        data.projected !== null && last >= 0 && last < n ? `M${x(last)},${y(data.cumulative[last].value)} L${W},${y(data.projected)}` : null,
      todayX: last >= 0 ? x(last) : null,
      targetY: data.target ? y(data.target) : null,
    }
  }, [data])

  const done = data.target ? Math.min(100, (data.actual / data.target) * 100) : null
  const expectedAt = data.target && data.expected !== null ? Math.min(100, (data.expected / data.target) * 100) : null

  return (
    <Shell
      widget={widget}
      icon="🏁"
      caption={
        data.ready
          ? `${widget.tab} · ${data.start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${data.end.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · day ${data.elapsedWork} of ${data.totalWork}${widget.skipSundays ? ' (Sundays off)' : ''}`
          : widget.tab
      }
      tabError={tabError}
    >
      {!data.ready ? (
        <p className="empty-state">Pick the date column to count by</p>
      ) : (
        <div className="flex flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="widget-value text-3xl font-bold leading-none tabular-nums text-slate-800">
                {fmt(data.actual)}
                {data.target !== null && <span className="ml-1 text-sm font-semibold text-slate-400">/ {fmt(data.target)}</span>}
              </p>
              <p className="widget-label mt-1 text-[10px] uppercase tracking-wide text-slate-500">
                {data.target !== null ? 'Done of target' : 'So far'}
              </p>
            </div>
            {status.label && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[status.tone]}`}>{status.label}</span>}
          </div>

          {/* Progress, with a tick where it should be by today. */}
          {done !== null && (
            <div className="relative h-2.5 w-full rounded-full bg-slate-100">
              <div className="h-full rounded-full" style={{ width: `${done}%`, background: color }} />
              {expectedAt !== null && (
                <span
                  className="absolute -top-1 h-[18px] w-0.5 rounded bg-slate-700"
                  style={{ left: `calc(${expectedAt}% - 1px)` }}
                  title={`Where it should be today: ${fmt(data.expected)}`}
                />
              )}
            </div>
          )}

          {chart && (
            <svg viewBox={`0 0 ${chart.W} ${chart.H}`} preserveAspectRatio="none" className="h-24 w-full overflow-visible">
              {chart.targetY !== null && (
                <line x1="0" x2={chart.W} y1={chart.targetY} y2={chart.targetY} stroke="#cbd5e1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
              )}
              {chart.ideal && <path d={chart.ideal} stroke="#94a3b8" strokeWidth="1.25" strokeDasharray="4 3" fill="none" vectorEffect="non-scaling-stroke" />}
              {chart.area && <path d={chart.area} fill={color} opacity="0.12" />}
              <path d={chart.line} stroke={color} strokeWidth="2.25" fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {chart.projection && (
                <path d={chart.projection} stroke={color} strokeWidth="1.5" strokeDasharray="3 3" fill="none" opacity="0.7" vectorEffect="non-scaling-stroke" />
              )}
              {chart.todayX !== null && <line x1={chart.todayX} x2={chart.todayX} y1="0" y2={chart.H} stroke="#e2e8f0" vectorEffect="non-scaling-stroke" />}
            </svg>
          )}

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 px-1 py-1.5">
              <p className="widget-value text-sm font-bold tabular-nums text-slate-800">{data.expected === null ? '—' : fmt(data.expected)}</p>
              <p className="widget-label text-[10px] text-slate-500">Should be by today</p>
            </div>
            <div className="rounded-lg bg-slate-50 px-1 py-1.5">
              <p className="widget-value text-sm font-bold tabular-nums text-slate-800">{data.projected === null ? '—' : fmt(data.projected)}</p>
              <p className="widget-label text-[10px] text-slate-500">At this pace, ends at</p>
            </div>
            <div className="rounded-lg bg-slate-50 px-1 py-1.5">
              <p className="widget-value text-sm font-bold tabular-nums text-slate-800">
                {data.needPerDay === null ? '—' : fmt(Math.ceil(data.needPerDay))}
              </p>
              <p className="widget-label text-[10px] text-slate-500">
                Needed per day{data.remainingWork ? ` · ${data.remainingWork} left` : ''}
              </p>
            </div>
          </div>
        </div>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------
// Tile board
// ---------------------------------------------------------------------
const TILE_TONE = {
  top: { border: '#16a34a', chip: 'bg-emerald-50 text-emerald-700' },
  mid: { border: '#cbd5e1', chip: 'bg-slate-100 text-slate-500' },
  bottom: { border: '#dc2626', chip: 'bg-rose-50 text-rose-700' },
  flat: { border: '#cbd5e1', chip: 'bg-slate-100 text-slate-500' },
}

export function TileBoardWidget({ widget, rows, unfilteredRows, tabError, onCrossFilter, crossFilters = [], dateOrder = 'DMY' }) {
  const source = sourceRows(widget, rows, unfilteredRows)
  const data = useMemo(() => tilesData(widget, source, { dateOrder }), [widget, source, dateOrder])
  const fmt = fmtOf(widget)
  const active = crossFilters.find((c) => c.id === `tiles_${widget.id}`)?.value
  const color = widget.color || '#4F46E5'

  const drill = (name) =>
    onCrossFilter &&
    onCrossFilter({
      id: `tiles_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: 'all',
      value: name,
      conditions: [{ tab: widget.tab, column: widget.groupBy, operator: 'equals', value: name, value2: '' }],
      label: `${widget.groupBy}: ${name}`,
    })

  return (
    <Shell widget={widget} icon="🔲" caption={`${widget.tab} · one tile per ${widget.groupBy || '—'}`} tabError={tabError}>
      {!data.ready ? (
        <p className="empty-state">Pick a column to make a tile for each value of</p>
      ) : data.tiles.length === 0 ? (
        <p className="empty-state">Nothing to show</p>
      ) : (
        <>
          <div className="grid flex-1 content-start gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {data.tiles.map((t) => {
              const tone = TILE_TONE[t.tone]
              const dim = active && active !== t.name
              return (
                <button
                  key={t.name}
                  onClick={() => drill(t.name)}
                  className={`flex min-w-0 flex-col rounded-xl border bg-white/60 p-2 text-left transition ${
                    onCrossFilter ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md' : 'cursor-default'
                  } ${dim ? 'opacity-40' : ''}`}
                  style={{ borderColor: '#e2e8f0', borderLeftWidth: 4, borderLeftColor: tone.border }}
                  title={onCrossFilter ? `Filter the page to ${t.name}` : t.name}
                >
                  <span className="flex items-center gap-1">
                    <span className="widget-label min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-600">{t.name}</span>
                    <span className="shrink-0 text-[9px] font-semibold text-slate-400">#{t.rank}</span>
                  </span>
                  <span className="widget-value mt-0.5 text-lg font-bold leading-tight tabular-nums text-slate-800">{fmt(t.value)}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1">
                    {t.share !== null && <span className="text-[10px] tabular-nums text-slate-400">{pct(t.share)} of all</span>}
                    {t.vsMedian !== null && t.tone !== 'flat' && (
                      <span className={`rounded-full px-1.5 text-[9px] font-semibold tabular-nums ${tone.chip}`} title="Against the middle tile">
                        {t.vsMedian >= 0 ? '+' : ''}
                        {pct(t.vsMedian)} vs median
                      </span>
                    )}
                  </span>
                  {t.series.length >= 2 && (
                    <span className="mt-1.5">
                      <Sparkline values={t.series} color={tone.border === '#cbd5e1' ? color : tone.border} width={120} height={20} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {data.hidden > 0 && <p className="widget-caption mt-1 text-[10px] text-slate-400">+{data.hidden} more not shown</p>}
        </>
      )}
    </Shell>
  )
}
