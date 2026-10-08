import { useEffect, useMemo, useState } from 'react'
import { widgetSubset } from '../../lib/crossFilter'
import { formatShare, matrixText, shareOf, showAsOf } from '../../lib/pivotShowAs'
import ExportButton from '../ExportButton.jsx'
import {
  asPercent,
  modeStacks,
  stackOffsetFor,
  cumulative,
  isCyclical,
  movingAverage,
  seriesColor,
  seriesRollupNote,
  timeSeriesBy,
} from '../../lib/seriesData.js'
import { normalizeKey } from '../../lib/dataUtils'
import { pivotMeasures, rowsForMeasures } from '../../lib/pivotMeasures.js'
import { activeRowRule, defaultRowColumns, ruleNote } from '../../lib/pivotRows.js'
import { buildRoster, needsRoster } from '../../lib/valueColors.js'
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { pivot, pivotTree, splitPivotLabel, aggregate, formatNumber, toNumber } from '../../lib/dataUtils'
import { matchesConditions } from '../../lib/filterEngine'
import {
  backTo,
  canZoom,
  crumbs,
  finerGrain,
  grainButtonsFor,
  regrain,
  rowsInWindow,
  stepInto,
  trailGrain,
  zoomLadderFor,
  zoomWindow,
} from '../../lib/trendZoom'
import { gridProps } from '../../lib/chartVisuals.js'
import { MousePointerClick } from 'lucide-react'

// =====================================================================
// Trend over time
// =====================================================================
/**
 * Groups a date column into day/week/month buckets. Distinct from the
 * plain Chart widget, which groups by a raw cell value: this one
 * understands dates, keeps buckets in chronological order, and fills empty
 * periods with zero so a quiet month reads as a dip rather than vanishing.
 */
export function TrendWidget({
  widget,
  chartVisuals = null,
  rows,
  unfilteredRows,
  tabError,
  dateOrder,
  onCrossFilter,
  crossFilters = [],
  canExport = false,
  fillHeight = false,
}) {
  const source = widget.ignoreFilters ? unfilteredRows : rows
  const breakdown = widget.breakdown || ''
  const mode = breakdown ? widget.seriesMode || 'area' : widget.chartType || 'area'

  // Series the reader has switched off in the legend. Their rows are still
  // in the data -- hiding a series is a question ("what does it look like
  // without X"), not a filter, and it must not change what anyone else sees
  // or what the page is filtered to.
  const [hidden, setHidden] = useState(() => new Set())
  const [hover, setHover] = useState(null)

  // Where the reader has gone, and what they are looking at it by. Theirs
  // alone: it changes nothing for anybody else and nothing the admin saved,
  // and it lasts as long as the page is open. See lib/trendZoom.js.
  const [trail, setTrail] = useState([])
  const [picked, setPicked] = useState('')

  // Which buckets the admin offers as buttons -- and so which rungs a click
  // walks down. See lib/trendZoom.js.
  const buttons = useMemo(() => grainButtonsFor(widget), [widget.grainButtons, widget.grain])
  const ladder = useMemo(() => zoomLadderFor(widget), [widget.grainButtons, widget.grain])
  const offered = buttons.map((b) => b.value).join(',')

  const adminGrain = picked || widget.grain || 'month'
  const grain = trailGrain(trail, adminGrain)
  // Memoised: `zoomWindow` builds a fresh object, and a new one on every
  // render would rebuild the whole series on every render with it.
  const window = useMemo(() => zoomWindow(trail), [trail])

  // The admin changing the bucket, the column or the buttons is a different
  // chart -- standing inside last year's September, or on a button that is
  // no longer there, would be showing something nobody asked for.
  useEffect(() => {
    setTrail([])
    setPicked('')
  }, [widget.grain, widget.dateColumn, offered])

  // Everything inside the period being looked at, which at the top is
  // everything.
  const inWindow = useMemo(
    () => rowsInWindow(source, widget.dateColumn, window, dateOrder),
    [source, widget.dateColumn, window, dateOrder]
  )

  const shape = (input) =>
    timeSeriesBy(input, {
      dateColumn: widget.dateColumn,
      grain,
      breakdown,
      breakdownGrain: widget.breakdownGrain || '',
      valueColumn: widget.column,
      aggregation: widget.aggregation || 'count',
      order: dateOrder,
      maxSeries: Number(widget.maxSeries) > 0 ? Number(widget.maxSeries) : 6,
      seriesSort: widget.seriesSort || 'total',
      // Inside a period, the axis is that period -- so an empty week in the
      // middle of the month reads as a dip rather than disappearing.
      from: window ? window.from : null,
      to: window ? window.to : null,
    })

  const built = useMemo(
    () => shape(inWindow),
    [
      inWindow,
      window,
      widget.dateColumn,
      grain,
      breakdown,
      widget.breakdownGrain,
      widget.column,
      widget.aggregation,
      widget.maxSeries,
      widget.seriesSort,
      dateOrder,
    ]
  )

  /**
   * The colour seating for the series.
   *
   * Two things narrow this chart and neither should recolour it: a page
   * filter, and a reader switching a series off in the legend. The second
   * is free to fix -- `built.series` is the full list either way -- and the
   * first needs the unfiltered pass, because `maxSeries` picks the top few
   * by total and filtered data has different totals.
   */
  const roster = useMemo(() => {
    if (widget.lockColors === false) return null
    return buildRoster(needsRoster(source, unfilteredRows) ? shape(unfilteredRows).series : built.series)
  }, [widget, source, unfilteredRows, built.series, dateOrder, breakdown])

  const shown = useMemo(() => built.series.filter((name) => !hidden.has(name)), [built.series, hidden])

  const data = useMemo(() => {
    // Order matters: run the total up first, THEN rescale to a share, or the
    // percentages would be shares of a single period inside a running total.
    let out = widget.cumulative ? cumulative(built.data, built.series) : built.data
    if (mode === 'percent') out = asPercent(out, shown)
    if (widget.movingAverage && shown.length === 1) out = movingAverage(out, shown, widget.maWindow || 3)
    return out
  }, [built, shown, mode, widget.cumulative, widget.movingAverage, widget.maWindow])

  const single = !breakdown
  const singleKey = 'value'
  const colorOf = (name, i) =>
    single ? widget.color || '#4F46E5' : seriesColor(name, i, widget.seriesColors, widget.palette, roster)

  const fmt = (v) => formatNumber(v, widget.format, widget.aggregation)
  const activeCf = crossFilters.find((cf) => cf.id === `trend_${widget.id}`)
  const activeBucket = activeCf?.value ?? activeCf?.label

  /**
   * Clicking a bucket filters the dashboard to that PERIOD.
   *
   * A trend's x-axis holds labels like "Mar 26", which no row contains, so
   * this drills on the bucket's real date span rather than on its caption --
   * the same reasoning as a histogram bin. The series already knows where
   * each bucket starts and ends, so the range is exact rather than reverse
   * engineered from the label.
   */
  function drill(state) {
    const bucketName = state?.activeLabel ?? state?.activePayload?.[0]?.payload?.name
    if (!bucketName || !onCrossFilter || !widget.dateColumn) return

    const bucket = data.find((d) => d.name === bucketName)
    if (!bucket) return

    // Inside the period, if there is an inside to go to. The page filter
    // below happens either way: the zoom is what this chart does, the
    // cross-filter is what the rest of the dashboard does.
    if (canZoom(grain, bucket, ladder)) setTrail((current) => stepInto(current, bucket, grain, ladder))

    // A cyclical bucket is not a span -- "March" is three Marches from three
    // different years, and no date range covers it. What it IS, exactly, is
    // its rows, so it drills by sheet row: precise, and scoped to this tab
    // because a row number means nothing anywhere else.
    if (!bucket.start || !bucket.end) {
      const keys = Array.from(
        new Set((bucket.rows || []).map((row) => normalizeKey(row._row)).filter((k) => k !== null))
      )
      if (keys.length === 0) return
      onCrossFilter({
        id: `trend_${widget.id}`,
        kind: 'keys',
        value: bucketName,
        keys,
        keyColumns: [{ tab: widget.tab, column: '_row' }],
        keyNames: [],
        icon: '📅',
        label: bucket.fullName || bucketName,
      })
      return
    }

    const iso = (d) => new Date(d).toISOString().slice(0, 10)
    onCrossFilter({
      id: `trend_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: 'all',
      conditions: [
        {
          tab: widget.tab,
          column: widget.dateColumn,
          operator: 'date_between',
          value: iso(bucket.start),
          value2: iso(bucket.end),
        },
      ],
      icon: '📅',
      label: bucketName,
    })
  }

  const onClick = onCrossFilter ? drill : undefined
  const cursor = onCrossFilter ? { cursor: 'pointer' } : {}
  /** Everything outside the drilled bucket recedes. */
  const dim = (entry) => (activeBucket && activeBucket !== entry.name ? 0.3 : 1)
  const fade = (name) => (hover && hover !== name ? 0.25 : 1)

  /**
   * A button pressed. Inside a period it re-reads THAT period where it can
   * -- 2026 by month, 2026 by weekday -- rather than throwing the reader
   * back out to the top. See `regrain`.
   */
  function chooseGrain(value) {
    const next = regrain(trail, value)
    if (next.length === 0) setPicked(value)
    setTrail(next)
  }

  function toggleSeries(name) {
    setHidden((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      // Switching the last visible series off would leave an empty chart
      // and no obvious way back, so the last one standing stays.
      else if (shown.length > 1) next.add(name)
      return next
    })
  }

  // A simple first-half vs second-half comparison — enough to say which way
  // things are moving without pretending to be a forecast.
  const momentum = useMemo(() => {
    const totals = built.data.map((d) => (single ? d.value : d.total))
    if (totals.length < 4) return null
    const half = Math.floor(totals.length / 2)
    const older = totals.slice(0, half).reduce((a, b) => a + b, 0) / half
    const recent = totals.slice(half).reduce((a, b) => a + b, 0) / (totals.length - half)
    if (older === 0) return null
    return Math.round(((recent - older) / older) * 100)
  }, [built.data, single])

  const percentMode = mode === 'percent'
  const stackId = modeStacks(mode) ? 'stack' : undefined
  // A stream is a stack balanced about a centre line rather than sitting on
  // an axis. That is the ribbon shape -- and it is also why it has no axis
  // worth reading: see `stackOffsetFor` in lib/seriesData.js.
  const streaming = mode === 'stream'

  function renderSeries() {
    const keys = single ? [singleKey] : shown
    const out = []

    keys.forEach((name, i) => {
      const color = colorOf(name, built.series.indexOf(name) === -1 ? i : built.series.indexOf(name))
      const common = {
        dataKey: name,
        name: single ? widget.valueLabel || 'Value' : name,
        stackId,
        isAnimationActive: false,
      }

      if (mode === 'bar' || mode === 'group') {
        out.push(
          <Bar key={name} {...common} fill={color} fillOpacity={fade(name)} radius={stackId ? 0 : [4, 4, 0, 0]}>
            {single &&
              data.map((entry) => (
                <Cell
                  key={entry.name}
                  fill={color}
                  fillOpacity={dim(entry)}
                  cursor={onCrossFilter ? 'pointer' : 'default'}
                />
              ))}
          </Bar>
        )
        return
      }

      if (mode === 'line') {
        out.push(
          <Line
            key={name}
            {...common}
            type="monotone"
            stroke={color}
            strokeOpacity={fade(name)}
            strokeWidth={hover === name ? 3 : 2}
            dot={{ r: 2, cursor: onCrossFilter ? 'pointer' : 'default' }}
            activeDot={{ r: 5 }}
          >
            {widget.showValues && (
              <LabelList
                dataKey={name}
                position="top"
                fontSize={9}
                fill={color}
                // A zero on every empty month is noise, and on a folded axis
                // there are a lot of empty months.
                formatter={(v) => (v ? fmt(v) : '')}
              />
            )}
          </Line>
        )
        return
      }

      out.push(
        <Area
          key={name}
          {...common}
          // `basis` for a stream: it is the curve that makes bands flow
          // past each other rather than meeting at corners, which is the
          // whole look. Everywhere else `monotone` stays, because it never
          // overshoots a real data point and `basis` does.
          type={streaming ? 'basis' : 'monotone'}
          stroke={streaming ? 'none' : color}
          strokeOpacity={fade(name)}
          strokeWidth={2}
          fill={single && !streaming ? `url(#tg_${widget.id})` : color}
          fillOpacity={streaming ? 0.9 * fade(name) : single ? 1 : 0.55 * fade(name)}
          dot={single && !streaming ? { r: 2, cursor: onCrossFilter ? 'pointer' : 'default' } : false}
          activeDot={streaming ? false : { r: 5 }}
        />
      )
    })

    // The smoothed line sits on top of everything, dashed, so it reads as a
    // reading of the data rather than as more data.
    if (widget.movingAverage && keys.length === 1) {
      out.push(
        <Line
          key="__ma"
          type="monotone"
          dataKey={`${keys[0]}__ma`}
          name={`${widget.maWindow || 3}-period average`}
          stroke="#0f172a"
          strokeWidth={1.5}
          strokeDasharray="5 4"
          strokeOpacity={0.55}
          dot={false}
          activeDot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
      )
    }

    return out
  }

  return (
    <div className="card flex h-full flex-col">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="widget-title"><span className="widget-icon">📅</span> {widget.title}</h2>
          <p className="widget-caption truncate text-[11px] text-slate-400">
            {widget.tab} · {widget.dateColumn || '—'} by {grain}
            {breakdown && ` · split by ${breakdown}`}
            {widget.cumulative && ' · cumulative'}
            {isCyclical(grain) && (window ? ' · folded onto one cycle' : ' · every year folded onto one cycle')}
            {onCrossFilter && (finerGrain(grain, ladder) ? ' · click a period to drill in' : ' · click a period to filter')}
          </p>

          {/* Where you are, and the way back. Drawn at the top even at the
              top level, so it is a place rather than something that appears
              only once somebody is lost inside it. */}
          {trail.length > 0 && (
            <nav aria-label="Zoom trail" className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
              {crumbs(trail).map((crumb, i) => (
                <span key={`${crumb.label}-${crumb.index}`} className="flex items-center gap-1">
                  {i > 0 && <span className="text-slate-300">›</span>}
                  {crumb.index === trail.length - 1 ? (
                    <span className="font-semibold text-indigo-700">{crumb.label}</span>
                  ) : (
                    <button
                      onClick={() => setTrail(backTo(trail, crumb.index))}
                      className="rounded px-1 text-slate-500 underline-offset-2 hover:text-indigo-600 hover:underline"
                    >
                      {crumb.label}
                    </button>
                  )}
                </span>
              ))}
            </nav>
          )}
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
          {/* The buckets the admin chose to offer, as buttons: every option
              in sight and one press away, where a dropdown hid them behind a
              click. The lit one is what the chart is read by right now --
              inside a period too, so a drill visibly moves it along. */}
          {buttons.length > 0 && (
            <div
              role="group"
              aria-label="Bucket this by"
              className="flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5"
            >
              {buttons.map((b) => {
                const on = b.value === grain
                return (
                  <button
                    key={b.value}
                    type="button"
                    onClick={() => chooseGrain(b.value)}
                    aria-pressed={on}
                    title={`${b.title} — yours only, until the page is reloaded`}
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                      on ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {b.label}
                  </button>
                )
              })}
            </div>
          )}
          {canExport && (
            <ExportButton
              name={widget.title || widget.tab}
              rows={() =>
                built.data.map((row) => {
                  const out = { Period: row.name }
                  for (const key of built.series) out[single ? widget.valueLabel || 'Value' : key] = row[key]
                  if (!single) out.Total = row.total
                  return out
                })
              }
              columns={() => [
                'Period',
                ...built.series.map((k) => (single ? widget.valueLabel || 'Value' : k)),
                ...(single ? [] : ['Total']),
              ]}
              count={built.data.length}
            />
          )}
          {momentum !== null && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                momentum >= 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
              }`}
              title="Recent half vs earlier half of the period shown"
            >
              {momentum >= 0 ? '▲' : '▼'} {Math.abs(momentum)}%
            </span>
          )}
        </div>
      </div>

      {tabError ? (
        <p className="py-10 text-center text-sm text-rose-500">Tab “{widget.tab}” could not be read</p>
      ) : data.length === 0 ? (
        <p className="empty-state">
          {widget.dateColumn ? 'No parseable dates in that column' : 'Pick a date column in the admin panel'}
        </p>
      ) : (
        <>
          <div className="widget-body flex-1">
            <ResponsiveContainer width="100%" height={fillHeight ? '100%' : widget.height || 240}>
              <ComposedChart
                data={data}
                margin={{ top: 5, right: 10, bottom: 5, left: streaming ? 4 : -14 }}
                stackOffset={stackOffsetFor(mode)}
                onClick={onClick}
                {...cursor}
              >
                <defs>
                  <linearGradient id={`tg_${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={widget.color || '#4F46E5'} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={widget.color || '#4F46E5'} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                {!gridProps(chartVisuals)?.hidden && (
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#eef2f7"
                    vertical={false}
                    {...(gridProps(chartVisuals) || {})}
                  />
                )}
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                {/* A stream has no vertical axis to read: the bands are
                    balanced about a moving centre, so a number beside them
                    would be a number about nothing. Drawing one anyway is
                    the commonest way a streamgraph misleads. */}
                {!streaming && (
                  <YAxis
                    tick={{ fontSize: 10 }}
                    domain={percentMode ? [0, 100] : undefined}
                    tickFormatter={percentMode ? (v) => `${v}%` : undefined}
                  />
                )}
                <Tooltip
                  content={
                    <TrendTooltip
                      single={single}
                      valueLabel={widget.valueLabel || 'Value'}
                      percentMode={percentMode}
                      fmt={fmt}
                      colorOf={colorOf}
                      order={built.series}
                    />
                  }
                />
                {renderSeries()}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {!single && (
            <SeriesLegend
              series={built.series}
              hidden={hidden}
              hover={hover}
              colorOf={colorOf}
              onHover={setHover}
              onToggle={toggleSeries}
              scrolls={widget.scrollLegend !== false}
              max={widget.legendMax}
            />
          )}

          {built.rolled.length > 0 && (
            <p className="mt-1 text-[10px] text-slate-400">{seriesRollupNote(built.rolled, built.otherLabel)}</p>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Every series in the hovered period, biggest first, with the total.
 *
 * Recharts' own tooltip lists series in the order they were declared, which
 * on a stack is bottom-to-top and on six series is a scavenger hunt. Sorted
 * by value, the thing you are pointing at is at the top.
 */
function TrendTooltip({ active, payload, label, single, valueLabel, percentMode, fmt, colorOf, order }) {
  if (!active || !payload?.length) return null

  const rows = payload
    .filter((p) => p.dataKey && !String(p.dataKey).endsWith('__ma'))
    .map((p) => ({ name: single ? valueLabel : p.name, value: Number(p.value) || 0, key: p.dataKey }))
    .sort((a, b) => b.value - a.value)

  const total = rows.reduce((sum, r) => sum + r.value, 0)
  const ma = payload.find((p) => String(p.dataKey).endsWith('__ma'))

  return (
    // `chart-tip` is how the tooltip settings reach a tooltip a widget
    // drew for itself -- see index.css. Without it this was the one
    // tooltip on the page that ignored them.
    <div className="chart-tip rounded-lg border border-slate-200 bg-white/95 px-2 py-1.5 text-[11px] shadow-lg backdrop-blur">
      <p className="chart-tip-label mb-1 font-semibold text-slate-700">{label}</p>
      <ul className="space-y-0.5">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-sm"
              style={{ backgroundColor: colorOf(row.key, order.indexOf(row.key)) }}
            />
            <span className="chart-tip-item min-w-0 flex-1 truncate text-slate-500">{row.name}</span>
            <span className="chart-tip-item shrink-0 font-semibold tabular-nums text-slate-800">
              {percentMode ? `${row.value.toFixed(1)}%` : fmt(row.value)}
            </span>
          </li>
        ))}
      </ul>
      {!single && !percentMode && rows.length > 1 && (
        <p className="chart-tip-item mt-1 flex justify-between gap-3 border-t border-slate-100 pt-1 text-slate-500">
          <span>Total</span>
          <span className="font-bold tabular-nums text-slate-800">{fmt(total)}</span>
        </p>
      )}
      {ma?.value != null && (
        <p className="chart-tip-item mt-1 text-[10px] text-slate-400">Average {fmt(Number(ma.value))}</p>
      )}
    </div>
  )
}

/**
 * The legend, as controls rather than a key.
 *
 * Comparing two of six lines means getting the other four out of the way,
 * and the alternative -- editing the widget, or filtering the whole page --
 * costs far more than the question is worth.
 */
function SeriesLegend({ series, hidden, hover, colorOf, onHover, onToggle, scrolls = true, max }) {
  return (
    <div
      className={`chart-legend mt-1 flex flex-wrap gap-1 ${scrolls ? 'overflow-y-auto' : ''}`}
      style={scrolls ? { maxHeight: Number(max) > 0 ? Number(max) : 76 } : undefined}
    >
      {series.map((name, i) => {
        const off = hidden.has(name)
        return (
          <button
            key={name}
            onClick={() => onToggle(name)}
            onMouseEnter={() => onHover(name)}
            onMouseLeave={() => onHover(null)}
            className={`flex max-w-[160px] items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] transition-colors ${
              off
                ? 'border-slate-200 text-slate-300'
                : hover === name
                  ? 'border-slate-300 bg-slate-100 text-slate-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            title={off ? `Show ${name}` : `Hide ${name}`}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-sm"
              style={{ backgroundColor: off ? '#e2e8f0' : colorOf(name, i) }}
            />
            <span className={`truncate ${off ? 'line-through' : ''}`}>{name}</span>
          </button>
        )
      })}
    </div>
  )
}

// =====================================================================
// Pivot table
// =====================================================================
/**
 * Cross-tabulates columns — "models × stages", "DSE × month".
 *
 * Either axis can cross SEVERAL columns, giving one row per real combination
 * ("West / Ravi") rather than two pivots side by side. Dropping the column
 * axis entirely, or choosing "Totals only", collapses it to a ranked list of
 * row totals — the same data, read a different way.
 *
 * Cells are heat-shaded relative to the largest value so the shape of the
 * data is visible at a glance, and clicking one drills the dashboard into
 * that exact combination.
 */
export function PivotWidget({
  widget,
  rows,
  unfilteredRows,
  // Before any filter, page or widget -- for a value that ignores them all.
  bareRows = null,
  tabError,
  onCrossFilter,
  canExport = false,
  dateOrder = 'DMY',
  // What the page's controls are currently set to, so the row axis can
  // follow them -- see lib/pivotRows.js. Absent means no rule can fire,
  // which is exactly right for a pivot nobody has written one for.
  controlState = null,
}) {
  const source = widget.ignoreFilters ? unfilteredRows : rows

  // The row axis is a QUESTION, and the admin can make it several: "while
  // the Region chips are in use, group by salesman; otherwise by branch".
  // First match wins and the fallback is whatever the widget was
  // configured with, so a rule that never fires changes nothing.
  const rowRule = useMemo(
    () => (controlState ? activeRowRule(widget, controlState) : null),
    [widget, controlState]
  )

  // Back-compat: the original single-column props are the one-element case.
  const rowCols = rowRule ? rowRule.columns : defaultRowColumns(widget)
  const colCols = widget.colColumns?.length ? widget.colColumns : [widget.colColumn].filter(Boolean)
  const totalsOnly = widget.display === 'totals'

  // Several value columns, but only where there is room for them: a matrix
  // already spends its width on the column axis, and a second number in
  // every cell of one is not a table anybody can read.
  const measures = useMemo(() => (totalsOnly ? pivotMeasures(widget) : []), [totalsOnly, widget])
  // Which rows each value counts: its own choice of filters. `null` is the
  // widget's own rows, which is every value nobody has changed.
  const measureRows = useMemo(
    () => rowsForMeasures(measures, { unfiltered: unfilteredRows, bare: bareRows }),
    [measures, unfilteredRows, bareRows]
  )

  const { rowLabels, colLabels, matrix, rowTotals, colTotals, grandTotal } = useMemo(
    () =>
      pivot(source, {
        rowColumns: rowCols,
        // "Totals only" is expressed by asking for no column axis at all, so
        // it shares one code path with the matrix rather than being a second
        // implementation that could disagree with it.
        colColumns: totalsOnly ? [] : colCols,
        valueColumn: widget.column,
        aggregation: widget.aggregation || 'count',
        maxRows: widget.maxRows || 25,
        maxCols: widget.maxCols || 12,
        buckets: widget.buckets,
        dateOrder,
      }),
    // Every setting the table is built from. `buckets` (group dates by
    // month, week...) and the date order were missing, so changing either
    // left the pivot drawn the old way until something unrelated redrew it.
    [
      source,
      rowCols.join('|'),
      colCols.join('|'),
      totalsOnly,
      widget.column,
      widget.aggregation,
      widget.maxRows,
      widget.maxCols,
      widget.buckets,
      dateOrder,
    ]
  )

  // The totals view renders as a grouped hierarchy -- one column per level,
  // parent values written once and merged down their children.
  const tree = useMemo(
    () =>
      totalsOnly
        ? pivotTree(source, {
            rowColumns: rowCols,
            valueColumn: widget.column,
            aggregation: widget.aggregation || 'count',
            sort: widget.sort || 'value_desc',
            // Sorting by a column that is neither the group nor the measure.
            sortColumn: widget.sortColumn,
            sortReducer: widget.sortReducer,
            maxGroups: widget.maxGroups || 0,
            maxRows: widget.maxRows || 400,
            buckets: widget.buckets,
            dateOrder,
            measures,
            measureRows,
          })
        : null,
    // As above, plus the sort-by column and how it is reduced -- without
    // them, choosing "sort by Amount, summed" changed nothing on screen.
    [
      totalsOnly,
      source,
      rowCols.join('|'),
      widget.column,
      widget.aggregation,
      widget.sort,
      widget.sortColumn,
      widget.sortReducer,
      widget.maxGroups,
      widget.maxRows,
      widget.buckets,
      dateOrder,
      measures,
      measureRows,
    ]
  )

  const max = useMemo(() => Math.max(1, ...matrix.flat()), [matrix])
  const color = widget.color || '#4F46E5'
  // Figures, or shares of a total -- see lib/pivotShowAs.js.
  const showAs = showAsOf(widget, { matrix: true })
  const cellText = (kind, v, rowTotal, colTotal) =>
    matrixText(showAs, kind, { v, rowTotal, colTotal, grand: grandTotal }, (n) =>
      formatNumber(n, widget.format, widget.aggregation)
    )

  /**
   * Every part of a composite label has to become its own condition, or a
   * "West / Ravi" drill would filter on a value no single column holds.
   */
  function conditionsFor(columns, label) {
    const parts = splitPivotLabel(label)
    return columns.map((column, i) => ({
      tab: widget.tab,
      column,
      operator: 'equals',
      value: parts[i] ?? '',
    }))
  }

  function drill(rowLabel, colLabel) {
    if (!onCrossFilter) return
    onCrossFilter({
      id: `pivot_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: 'all',
      conditions: [
        ...conditionsFor(rowCols, rowLabel),
        ...(totalsOnly || !colLabel ? [] : conditionsFor(colCols, colLabel)),
      ],
      label: totalsOnly ? rowLabel : `${rowLabel} × ${colLabel}`,
    })
  }

  /**
   * Drilling a whole ROW or a whole COLUMN from its header, rather than only
   * a single cell. "All of March" and "everything for West" are the two
   * questions a pivot invites most, and both used to need a trip to the
   * filter bar.
   */
  function drillAxis(rowLabel, colLabel) {
    if (!onCrossFilter) return
    onCrossFilter({
      id: `pivot_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: 'all',
      conditions: rowLabel ? conditionsFor(rowCols, rowLabel) : conditionsFor(colCols, colLabel),
      label: rowLabel || colLabel,
    })
  }

  const rowHeading = rowCols.join(' / ') || '—'

  return (
    <div className="card">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="widget-title"><span className="widget-icon">🧮</span> {widget.title}</h2>
          <p className="widget-caption text-[11px] text-slate-400">
            {widget.tab} · {rowHeading}
            {!totalsOnly && colCols.length > 0 && ` × ${colCols.join(' / ')}`}
            {totalsOnly && ' · totals only'}
            {/* A table that regroups itself silently is one somebody
                reads wrong: the same shape, a different meaning. When a
                rule has changed the rows, the card says so. */}
            {rowRule && ` · ${ruleNote(rowRule)}`}
          </p>
        </div>
        {canExport && (
          <ExportButton
            name={widget.title || widget.tab}
            // A pivot exports as the grid it is: one column per row
            // dimension, one per column heading, and the totals -- so it
            // lands in a spreadsheet looking like what was on screen.
            rows={() =>
              // A grouped list with several measures exports as what is on
              // screen: one column per grouping level, one per measure.
              // Falling back to the matrix's single Total would drop every
              // column but the first.
              tree && measures.length > 1
                ? tree.rows.map((row) => {
                    const out = {}
                    tree.columns.forEach((c, i) => {
                      out[c] = row.parts[i] ?? ''
                    })
                    measures.forEach((m, i) => {
                      out[m.label] = row.values?.[i] ?? 0
                    })
                    return out
                  })
                : rowLabels.map((rowLabel, r) => {
                const parts = splitPivotLabel(rowLabel)
                const out = {}
                rowCols.forEach((c, i) => {
                  out[c] = parts[i] ?? ''
                })
                if (!totalsOnly) colLabels.forEach((colLabel, c) => {
                  out[colLabel] = matrix[r]?.[c] ?? 0
                })
                out.Total = rowTotals[r]
                return out
              })
            }
            columns={() =>
              tree && measures.length > 1
                ? [...tree.columns, ...measures.map((m) => m.label)]
                : [...rowCols, ...(totalsOnly ? [] : colLabels), 'Total']
            }
            count={tree && measures.length > 1 ? tree.rows.length : rowLabels.length}
          />
        )}
      </div>

      {tabError ? (
        <p className="py-8 text-center text-sm text-rose-500">Tab “{widget.tab}” could not be read</p>
      ) : totalsOnly ? (
        <PivotTree
          tree={tree}
          widget={widget}
          measures={measures}
          color={color}
          onDrill={onCrossFilter ? (parts) => drill(parts.join(' / '), null) : null}
        />
      ) : rowLabels.length === 0 ? (
        <p className="empty-state">Pick at least one row column in the admin panel</p>
      ) : (
        <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-100">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr>
                <th className="sticky left-0 z-20 bg-slate-50 px-2 py-2 text-left font-medium text-slate-500">
                  {rowHeading}
                </th>
                {!totalsOnly &&
                  colLabels.map((c) => (
                    <th
                      key={c}
                      // A column header drills to that whole column. Being
                      // able to click only the cells meant "all of March"
                      // took a filter change instead of a click.
                      onClick={() => onCrossFilter && drillAxis(null, c)}
                      className={`whitespace-nowrap px-2 py-2 text-right font-medium text-slate-500 ${
                        onCrossFilter ? 'cursor-pointer hover:text-indigo-600' : ''
                      }`}
                      title={onCrossFilter ? `Filter to ${c}` : c}
                    >
                      {c}
                    </th>
                  ))}
                <th className="px-2 py-2 text-right font-semibold text-slate-600">Total</th>
              </tr>
            </thead>
            <tbody>
              {rowLabels.map((r, ri) => (
                <tr key={r} className="border-t border-slate-50">
                  <td
                    className={`sticky left-0 z-10 max-w-[220px] truncate bg-white px-2 py-1.5 font-medium text-slate-700 ${
                      onCrossFilter ? 'cursor-pointer hover:text-indigo-600' : ''
                    }`}
                    title={onCrossFilter ? `Filter to ${r}` : r}
                    // A row header drills to the WHOLE row, in the matrix as
                    // well as the totals view -- "everything for West" is one
                    // of the two questions a pivot invites most.
                    onClick={() => onCrossFilter && drillAxis(r, null)}
                  >
                    {/* A composite label reads better with its parts spaced
                        than as one run of text. */}
                    {splitPivotLabel(r).map((part, i) => (
                      <span key={i}>
                        {i > 0 && <span className="mx-1 text-slate-300">›</span>}
                        {part}
                      </span>
                    ))}
                  </td>
                  {!totalsOnly &&
                    colLabels.map((c, ci) => {
                      const v = matrix[ri][ci]
                      return (
                        <td
                          key={c}
                          onClick={() => v > 0 && drill(r, c)}
                          className={`px-2 py-1.5 text-right tabular-nums ${v > 0 && onCrossFilter ? 'cursor-pointer' : ''}`}
                          style={{ backgroundColor: v > 0 ? `${color}${toHex(v / max)}` : undefined }}
                          title={v > 0 ? `${r} × ${c} — click to filter` : undefined}
                        >
                          {v > 0 ? cellText('cell', v, rowTotals[ri], colTotals[ci]) : <span className="text-slate-200">·</span>}
                        </td>
                      )
                    })}
                  <td
                    className="bg-slate-50/60 px-2 py-1.5 text-right font-semibold tabular-nums text-slate-700"
                    style={
                      // In totals-only mode the Total column IS the chart, so
                      // it carries the heat shading the cells would have.
                      totalsOnly && rowTotals[ri] > 0
                        ? { backgroundColor: `${color}${toHex(rowTotals[ri] / Math.max(1, ...rowTotals))}` }
                        : undefined
                    }
                  >
                    {cellText('rowTotal', rowTotals[ri], rowTotals[ri], null)}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-slate-200 bg-slate-50">
                <td className="sticky left-0 z-10 bg-slate-50 px-2 py-1.5 font-semibold text-slate-600">Total</td>
                {!totalsOnly &&
                  colTotals.map((t, i) => (
                    <td key={i} className="px-2 py-1.5 text-right font-semibold tabular-nums text-slate-700">
                      {cellText('colTotal', t, null, t)}
                    </td>
                  ))}
                <td className="px-2 py-1.5 text-right font-bold tabular-nums text-slate-800">
                  {cellText('grand', grandTotal, null, null)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * The grouped-hierarchy pivot: one column per level, parent values written
 * once and merged down their children.
 *
 *   Model        SKU               Color   Stock
 *   SPLENDOR +   HSPLMDRSCFIBHG    BHG       159
 *                HSPUNIRSCFIBLA    BLA        63
 *   HF DELUXE    HDLHADRSCFISBK    SBK        85
 *
 * A real `rowSpan` rather than blanked-out repeats, so the merged cell is
 * one cell: it stays put when the table scrolls, copies as one value, and
 * reads correctly to a screen reader.
 */
function PivotTree({ tree, widget, measures, color, onDrill }) {
  if (!tree || tree.columns.length === 0) {
    return <p className="empty-state">Pick at least one row column in the admin panel</p>
  }
  if (tree.rows.length === 0) {
    return <p className="empty-state">No data to group</p>
  }

  const depth = tree.columns.length
  const max = Math.max(1, ...tree.rows.map((r) => r.value))
  const showBars = widget.showBars !== false
  const showSubtotals = !!widget.showGroupTotals

  // One column per measure. A pivot nobody has given several to resolves to
  // a list of one, which is the single Total column this always drew.
  const cols = measures?.length ? measures : [{ id: 'v0', label: widget.valueLabel || 'Total', format: widget.format }]
  const many = cols.length > 1
  // Shares of the grand total, for a single figure that adds up -- see
  // lib/pivotShowAs.js. Several values each have their own total and stay
  // as figures.
  const asShare = !many && showAsOf(widget, { matrix: false }) === 'pct_total'

  return (
    <div className="max-h-[460px] overflow-auto rounded-lg border border-slate-100">
      <table className="w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-slate-50">
          <tr>
            {tree.columns.map((column, i) => (
              <th
                key={column}
                className={`whitespace-nowrap px-2 py-2 text-left font-medium text-slate-500 ${
                  i > 0 ? 'border-l border-dotted border-slate-200' : ''
                }`}
              >
                {column}
              </th>
            ))}
            {cols.map((m, i) => (
              <th
                key={m.id || i}
                className={`whitespace-nowrap px-2 py-2 text-right font-semibold text-slate-600 ${
                  i === 0 ? 'border-l border-dotted border-slate-200' : ''
                }`}
                title={m.label}
              >
                {m.label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {tree.rows.map((row, ri) => {
            // A new top-level group starts wherever level 0 spans again.
            const startsGroup = row.spans[0] > 0
            return (
              <tr
                key={`${row.parts.join('|')}-${ri}`}
                className={startsGroup && ri > 0 ? 'border-t border-slate-300' : 'border-t border-slate-100'}
              >
                {row.parts.map((part, level) => {
                  // Zero means this cell is covered by a spanning cell above,
                  // so it must not be rendered at all -- emitting an empty
                  // <td> would push the row one column to the right.
                  if (row.spans[level] === 0) return null
                  const isLeaf = level === depth - 1
                  return (
                    <td
                      key={level}
                      rowSpan={row.spans[level]}
                      className={`px-2 py-1.5 align-top ${
                        level === 0 ? 'font-medium text-slate-800' : 'text-slate-600'
                      } ${level > 0 ? 'border-l border-dotted border-slate-200' : ''} ${
                        !isLeaf ? 'bg-white' : ''
                      }`}
                      title={part}
                    >
                      <span className="block max-w-[240px] truncate">{part}</span>
                      {showSubtotals && !isLeaf && (
                        <span className="mt-0.5 block text-[10px] font-normal tabular-nums text-slate-400">
                          {asShare
                            ? formatShare(shareOf(row.subtotals[level], tree.grandTotal))
                            : formatNumber(row.subtotals[level], widget.format, widget.aggregation)}
                        </span>
                      )}
                    </td>
                  )
                })}

                {cols.map((m, mi) => {
                  const v = row.values?.[mi] ?? (mi === 0 ? row.value : 0)
                  return (
                    <td
                      key={m.id || mi}
                      onClick={() => onDrill?.(row.parts)}
                      className={`relative px-2 py-1.5 text-right tabular-nums text-slate-700 ${
                        mi === 0 ? 'border-l border-dotted border-slate-200' : ''
                      } ${onDrill ? 'cursor-pointer hover:bg-slate-50' : ''}`}
                      title={onDrill ? `${m.label} — click to filter the dashboard to this row` : m.label}
                    >
                      {/* A faint proportional bar behind the number: the
                          shape of the distribution without a column of its
                          own. Only behind the FIRST measure -- it is the one
                          the rows are sorted by, and a bar drawn from one
                          scale under a number from another is a lie about
                          both. */}
                      {showBars && mi === 0 && v > 0 && (
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-y-0.5 right-0 rounded-l"
                          // A soft wash of the widget's colour, deeper at
                          // the number and fading away from it, with a thin
                          // full-strength edge where the bar ends. A flat
                          // 12% tint was too faint to carry a colour at all
                          // -- a page theme's gold and its navy looked the
                          // same -- and a solid bar would bury the number.
                          style={{
                            width: `${Math.max(2, (v / max) * 100)}%`,
                            background: `linear-gradient(to left, ${color}40, ${color}14)`,
                            boxShadow: `inset 2px 0 0 ${color}`,
                          }}
                        />
                      )}
                      <span className="relative">
                        {asShare
                          ? formatShare(shareOf(v, tree.grandTotal))
                          : formatNumber(v, m.format || widget.format, m.aggregation || widget.aggregation)}
                      </span>
                    </td>
                  )
                })}
              </tr>
            )
          })}

          <tr className="border-t-2 border-slate-300 bg-slate-50">
            <td colSpan={depth} className="px-2 py-1.5 font-semibold text-slate-600">
              Total · {tree.rows.length.toLocaleString('en-IN')} rows
            </td>
            {cols.map((m, mi) => (
              <td key={m.id || mi} className="px-2 py-1.5 text-right font-bold tabular-nums text-slate-800">
                {/* Re-aggregated over the rows shown rather than added down
                    the column: a column of averages does not add up to an
                    average. The single-measure total keeps the number it
                    always had. */}
                {asShare
                  ? formatShare(100)
                  : formatNumber(
                      many ? tree.grandTotals?.[mi] ?? 0 : tree.grandTotal,
                      m.format || widget.format,
                      m.aggregation || widget.aggregation
                    )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** Opacity suffix for a hex colour, used for pivot heat shading. */
function toHex(ratio) {
  const alpha = Math.round(Math.min(1, Math.max(0.06, ratio)) * 190)
  return alpha.toString(16).padStart(2, '0')
}

// =====================================================================
// Gauge / target
// =====================================================================
/**
 * Progress toward a target the admin sets — monthly booking goals, review
 * counts, whatever. Renders as an arc so it reads differently from the
 * plain KPI cards around it.
 */
export function GaugeWidget({ widget, rows, unfilteredRows, tabError, onCrossFilter, isDrilled }) {
  const source = widget.ignoreFilters ? unfilteredRows : rows
  const scoped = useMemo(
    () => (widget.conditions?.length ? source.filter((row) => matchesConditions(row, widget.conditions, widget.conditionsMatch || 'all')) : source),
    [source, widget.conditions, widget.conditionsMatch]
  )
  const value = useMemo(
    () => aggregate(scoped, widget.column, widget.aggregation || 'count'),
    [scoped, widget.column, widget.aggregation]
  )

  const target = toNumber(widget.target) || 0
  const lowerIsBetter = !!widget.lowerIsBetter
  const rawPct = target > 0 ? (value / target) * 100 : 0
  // "Lower is better" gauges (pending counts, average days-to-close) read
  // backwards -- being UNDER target is success, so the fill and colour
  // logic both flip rather than reusing the "higher is better" math with a
  // negative sign, which would just look broken.
  const pct = lowerIsBetter ? Math.min(150, 200 - rawPct) : Math.min(150, rawPct)
  const onTarget = lowerIsBetter ? value <= target : value >= target
  const color = onTarget ? '#059669' : pct >= 60 ? widget.color || '#4F46E5' : '#F59E0B'
  const shown = Math.min(100, Math.max(0, pct))

  // Semi-circular arc: 180° sweep, drawn with a dash offset. Three faint
  // threshold zones sit behind it (danger / caution / on-target) so the
  // gauge reads at a glance, not just from the number underneath it.
  const R = 52
  const circumference = Math.PI * R
  const dash = (shown / 100) * circumference
  const zoneColors = lowerIsBetter ? ['#059669', '#F59E0B', '#FCA5A5'] : ['#FCA5A5', '#F59E0B', '#059669']

  const delta = value - target
  const deltaLabel = lowerIsBetter
    ? delta <= 0
      ? `${formatNumber(Math.abs(delta), widget.format, widget.aggregation)} under target`
      : `${formatNumber(delta, widget.format, widget.aggregation)} over target`
    : delta >= 0
      ? `${formatNumber(delta, widget.format, widget.aggregation)} over target`
      : `${formatNumber(Math.abs(delta), widget.format, widget.aggregation)} to go`

  // The rows this gauge measures -- its own conditions, and its Conditions
  // tab too, which was not read. See widgetSubset.
  const crossFilter = widgetSubset(widget)
  const clickable = !!crossFilter && !!onCrossFilter && !widget.ignoreFilters

  function handleClick() {
    if (!clickable) return
    onCrossFilter({
      id: `gauge_${widget.id}`,
      kind: 'conditions',
      tab: widget.tab,
      match: crossFilter.match,
      conditions: crossFilter.conditions,
      ...(crossFilter.groups ? { groups: crossFilter.groups } : null),
      icon: widget.icon || '🎯',
      label: widget.title,
    })
  }

  if (tabError) {
    return (
      <div className="card flex flex-col justify-center">
        <p className="text-xs font-semibold text-slate-400">{widget.title}</p>
        <p className="mt-1 text-xs text-rose-500">Tab "{widget.tab}" could not be read</p>
      </div>
    )
  }

  return (
    <div
      onClick={handleClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={(e) => {
        if (clickable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          handleClick()
        }
      }}
      title={clickable ? `Click to filter the dashboard by "${widget.title}"` : undefined}
      className={`card group flex flex-col items-center justify-center transition-all hover:-translate-y-0.5 hover:shadow-lg ${
        clickable ? 'cursor-pointer' : ''
      } ${isDrilled ? 'ring-2 ring-offset-1' : ''}`}
      style={isDrilled ? { '--tw-ring-color': color } : undefined}
    >
      <div className="mb-1 flex w-full items-center justify-between">
        <p className="widget-heading text-[14px] font-semibold uppercase tracking-wide text-slate-800">{widget.title}</p>
        <span className="flex items-center gap-1">
          {clickable && (
            <MousePointerClick
              size={11}
              className={`transition-opacity ${isDrilled ? 'opacity-70' : 'opacity-0 group-hover:opacity-50'}`}
              style={{ color }}
            />
          )}
          {widget.icon && <span className="widget-icon text-sm leading-none">{widget.icon}</span>}
        </span>
      </div>

      <svg viewBox="0 0 130 78" className="w-full max-w-[190px]">
        {/* threshold zones, drawn as three short arcs behind the value arc */}
        <path d="M 13 66 A 52 52 0 0 1 51 15.5" fill="none" stroke={zoneColors[0]} strokeOpacity="0.16" strokeWidth="11" strokeLinecap="round" />
        <path d="M 51 15.5 A 52 52 0 0 1 79 15.5" fill="none" stroke={zoneColors[1]} strokeOpacity="0.16" strokeWidth="11" />
        <path d="M 79 15.5 A 52 52 0 0 1 117 66" fill="none" stroke={zoneColors[2]} strokeOpacity="0.16" strokeWidth="11" strokeLinecap="round" />

        <path
          d="M 13 66 A 52 52 0 0 1 117 66"
          fill="none"
          stroke={color}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          style={{ transition: 'stroke-dasharray 600ms ease, stroke 300ms ease' }}
        />
        {/* needle tip -- a small dot at the current position, purely decorative polish */}
        <circle
          cx={65 + 52 * Math.cos(Math.PI - (shown / 100) * Math.PI)}
          cy={66 - 52 * Math.sin(Math.PI - (shown / 100) * Math.PI)}
          r="4.5"
          fill="white"
          stroke={color}
          strokeWidth="2.5"
          style={{ transition: 'cx 600ms ease, cy 600ms ease' }}
        />

        {/* Classed like every other figure, so the Look's Values and
            Names settings reach a gauge too. SVG text takes `fill`, not
            `color` -- see `.widget-svg` in index.css. */}
        <text x="65" y="56" textAnchor="middle" className="widget-value widget-svg fill-slate-800" style={{ fontSize: 19, fontWeight: 700 }}>
          {formatNumber(value, widget.format, widget.aggregation)}
        </text>
        <text x="65" y="70" textAnchor="middle" className="widget-label widget-svg fill-slate-400" style={{ fontSize: 9 }}>
          {lowerIsBetter ? 'ceiling' : 'target'} {formatNumber(target, widget.format, widget.aggregation)}
        </text>
      </svg>

      <div className="mt-1 flex items-center gap-1.5">
        <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ color, backgroundColor: `${color}18` }}>
          {onTarget ? '✓ on target' : deltaLabel}
        </span>
      </div>
      <p className="widget-caption mt-0.5 truncate text-[10px] text-slate-400">
       
        {widget.conditions?.length > 0 && ' · conditioned'}
      </p>
    </div>
  )
}
