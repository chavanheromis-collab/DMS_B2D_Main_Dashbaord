import { useEffect, useMemo, useState } from 'react'
import { PIE_CHART_TYPES } from '../../lib/config.js'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Funnel,
  FunnelChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from 'recharts'
import { bucketConditions, groupKey, groupRows, histogram, formatNumber, normalizeKey } from '../../lib/dataUtils'
import { PALETTE } from '../../lib/config'
import { buildRoster, needsRoster, valueColor } from '../../lib/valueColors'
import ExportButton from '../ExportButton.jsx'
import PiePanel from './PiePanel.jsx'
import { arrowRightPath, arrowUpPath, cylinderCapRadius, nestedCircles } from '../../lib/chartShapes.js'
import { chartExtent, legendStyle } from '../../lib/chartScroll.js'
import { axisClickProps, matchCategory } from '../../lib/chartDrill.js'
import { autoFillLabels, barGapProps, barRadius, fillLabelColor, gridProps, TOOLTIP_SURFACE } from '../../lib/chartVisuals.js'
import {
  axisTicks,
  chartCaps,
  colorForDatum,
  paretoData,
  resolvedReferences,
  waterfallData,
} from '../../lib/chartOptions'
import { resolvedBands, trendIsDrawable, trendLabel, withAnalytics } from '../../lib/chartAnalytics'
import { chartLevels, clickedName, levelWidget, rowsAlongPath } from '../../lib/chartLevels'
import { normalizeCrossFilter } from '../../lib/crossFilter'

// ---------------------------------------------------------------------
// Clicking a chart
// ---------------------------------------------------------------------
/**
 * The category a chart click landed on.
 *
 * Recharts reports a click on a cartesian chart through `activeLabel`, and a
 * click on a polar or hierarchical one through `activePayload`. Reading both
 * is what lets EVERY chart style drill with one handler -- and, on cartesian
 * charts, what lets a click anywhere in a category's column count rather than
 * only a direct hit on the bar itself. Hunting for a 6px-wide bar was the
 * single worst thing about the old behaviour.
 */
function nameFromChartEvent(state) {
  if (!state) return null
  if (state.activeLabel !== undefined && state.activeLabel !== null && state.activeLabel !== '') {
    return String(state.activeLabel)
  }
  const payload = state.activePayload?.[0]?.payload
  if (payload?.name !== undefined) return String(payload.name)
  return null
}

/** A click straight on a shape (slice, tile, segment). */
// The part-of-whole family, which needs a layout rather than a shape.
// One list, in config, so the widget and the editor cannot disagree about
// what counts as a pie.
const PIE_TYPES = new Set(PIE_CHART_TYPES)
// Styles whose CATEGORY axis is the vertical one, so they grow downwards.
const HORIZONTAL_TYPES = new Set(['hbar', 'arrowRow'])

/**
 * A bar drawn as an arrow.
 *
 * Recharts hands a shape the same box it would have filled with a rect, so
 * the arrow measures exactly what the bar did -- baseline to tip.
 */
function ArrowBar({ x, y, width, height, fill, fillOpacity, cursor, horizontal }) {
  if (!(height > 0) && !horizontal) return null
  const d = horizontal
    ? arrowRightPath(x, y, width, height)
    : arrowUpPath(x, y, width, height)
  return <path d={d} fill={fill} fillOpacity={fillOpacity} cursor={cursor} />
}

/**
 * A bar drawn as a cylinder.
 *
 * The caps sit INSIDE the bar's own extent, top and bottom, so the silhouette
 * still starts at the baseline and ends at the value. A cap drawn proud of
 * the top would add a few pixels of "value" that is not there.
 */
function CylinderBar({ x, y, width, height, fill, fillOpacity, cursor }) {
  if (!(height > 0)) return null
  const ry = cylinderCapRadius(width)
  const w = Math.max(1, width)
  const body = Math.max(0, height - ry)

  return (
    <g cursor={cursor} fillOpacity={fillOpacity}>
      <rect x={x} y={y + ry} width={w} height={body} fill={fill} />
      {/* A light edge down the middle is what makes it read as round. */}
      <rect x={x} y={y + ry} width={w} height={body} fill="url(#cyl-sheen)" />
      <ellipse cx={x + w / 2} cy={y + height} rx={w / 2} ry={ry} fill={fill} />
      <ellipse cx={x + w / 2} cy={y + ry} rx={w / 2} ry={ry} fill={fill} />
      <ellipse cx={x + w / 2} cy={y + ry} rx={w / 2} ry={ry} fill="#ffffff" fillOpacity={0.25} />
    </g>
  )
}

/** Shared by every cylinder on the page; defined once per chart. */
function CylinderSheen() {
  return (
    <defs>
      <linearGradient id="cyl-sheen" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#000" stopOpacity={0.18} />
        <stop offset="30%" stopColor="#fff" stopOpacity={0.28} />
        <stop offset="65%" stopColor="#fff" stopOpacity={0.06} />
        <stop offset="100%" stopColor="#000" stopOpacity={0.2} />
      </linearGradient>
    </defs>
  )
}

/**
 * Nested proportion: one circle per category, sized by area, sharing a
 * bottom edge.
 *
 * A part-of-whole picture for the handful of categories where a pie's angles
 * are hard to compare -- four or five stages of a funnel, say. Beyond about
 * six the inner circles are too small to label and a bar chart is simply
 * better, which is why the roll-up is deliberate rather than automatic here:
 * the admin's `limit` already caps it.
 */
function NestedCircleChart({ data, fmt, colorFor, activeName, onDrill, height, showLabels, ink }) {
  const box = { width: 320, height: Math.max(160, height || 260) }
  const circles = nestedCircles(data, { ...box, padding: 10 })
  if (circles.length === 0) return <p className="empty-state">No data to chart</p>

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center gap-3 overflow-hidden">
      <svg
        viewBox={`0 0 ${box.width} ${box.height}`}
        width="100%"
        height={box.height}
        className="max-w-[360px] shrink"
        role="img"
      >
        {/* Biggest first, so every smaller ring is drawn on top of the one
            that contains it rather than hidden behind it. */}
        {circles.map((c, i) => {
          const dim = activeName && activeName !== c.name ? 0.3 : 1
          return (
            <g key={c.name} onClick={() => onDrill?.(c.name)} cursor={onDrill ? 'pointer' : 'default'}>
              <circle cx={c.cx} cy={c.cy} r={c.r} fill={colorFor(c, i)} fillOpacity={0.9 * dim} />
              {showLabels && c.r > 18 && (
                <text
                  className="label-on-fill"
                  x={c.cx}
                  y={c.labelY}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  // Worked out from the ring this sits on, so a pale
                  // palette gets dark ink and a deep one gets light --
                  // rather than white on both and unreadable on one.
                  fill={ink ? ink(colorFor(c, i)) : '#fff'}
                  style={{ pointerEvents: 'none' }}
                >
                  {fmt(c.value)}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      <ul className="chart-legend max-h-full shrink-0 space-y-0.5 overflow-y-auto text-[11px]">
        {circles.map((c, i) => (
          <li key={c.name}>
            <button
              onClick={() => onDrill?.(c.name)}
              disabled={!onDrill}
              className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-slate-50 disabled:cursor-default"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorFor(c, i) }} />
              <span className="min-w-0 max-w-[110px] flex-1 truncate text-slate-600">{c.name}</span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-700">{fmt(c.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function nameFromShapeEvent(entry) {
  if (!entry) return null
  return entry.name ?? entry.payload?.name ?? null
}

// ---------------------------------------------------------------------
// Non-recharts styles
// ---------------------------------------------------------------------
/**
 * A ranked list of proportional bars -- the "progress" style.
 *
 * Bars are drawn as a share of the LARGEST value rather than of the total, so
 * the leading category always fills the row. Sharing a total would make every
 * bar a sliver as soon as there were more than a handful of categories, which
 * is exactly when this chart is most useful.
 *
 * `height` is the admin's "Height (px)", and it is a DEFINITE height rather
 * than a maximum -- the same thing the number means on every other style in
 * this picker. A list is the one shape where that is tempting to soften into
 * "grow until you reach it", and softening it is what made the setting look
 * broken: with fewer rows than the box, typing a bigger number changed
 * nothing on screen. Twenty rows scroll inside it; three sit in it with room
 * to spare, exactly as three bars do.
 *
 * `null` means the card is deciding -- it was dragged to a size on the canvas
 * or given one in pixels, so the list fills what it was given (`fillHeight`).
 */
function ProgressList({ data, fmt, activeName, onDrill, colorFor, showLabels, height = null }) {
  const max = Math.max(...data.map((d) => d.value), 0) || 1

  return (
    <div
      className={`space-y-1.5 overflow-y-auto pr-1 ${height ? '' : 'min-h-0 flex-1'}`}
      style={height ? { height } : undefined}
    >
      {data.map((entry, i) => {
        const dimmed = activeName && activeName !== entry.name
        return (
          <button
            key={entry.name}
            onClick={() => onDrill(entry.name)}
            className={`block w-full text-left transition-opacity ${dimmed ? 'opacity-40' : ''}`}
          >
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[11px]">
              <span className="truncate text-slate-600" title={entry.name}>
                {entry.name}
              </span>
              {showLabels !== false && (
                <span className="shrink-0 font-semibold tabular-nums text-slate-700">{fmt(entry.value)}</span>
              )}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.max(2, (entry.value / max) * 100)}%`, backgroundColor: colorFor(entry, i) }}
              />
            </div>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Treemap tiles.
 *
 * The click handler lives on the RECT, not on the `<Treemap>`: recharts fires
 * the container's onClick with the whole dataset rather than the tile you hit,
 * so drilling from the container drilled to the wrong thing (or to nothing).
 */
function TreemapCell(props) {
  const { x, y, width, height, index, name, value, activeName, colorFor, onDrill, showLabels, fmt, ink } = props
  if (!(width > 0) || !(height > 0)) return null

  const entry = { name, value }
  const dimmed = activeName && activeName !== name
  const roomForLabel = width > 56 && height > 30
  const fillColor = colorFor ? colorFor(entry, index) : PALETTE[index % PALETTE.length]
  const labelInk = ink ? ink(fillColor) : '#fff'

  return (
    <g onClick={() => onDrill?.(name)} style={{ cursor: onDrill ? 'pointer' : 'default' }}>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={fillColor}
        fillOpacity={dimmed ? 0.25 : 0.9}
        stroke="#fff"
        strokeWidth={2}
        rx={4}
      />
      {roomForLabel && (
        <>
          <text
            className="label-on-fill"
            x={x + 7}
            y={y + 17}
            fill={labelInk}
            fontSize={11}
            fontWeight={600}
            pointerEvents="none"
          >
            {String(name).length > width / 7 ? `${String(name).slice(0, Math.floor(width / 7))}…` : name}
          </text>
          {showLabels !== false && (
            <text
              className="label-on-fill"
              x={x + 7}
              y={y + 31}
              fill={labelInk}
              fontSize={10}
              opacity={0.85}
              pointerEvents="none"
            >
              {fmt(value)}
            </text>
          )}
        </>
      )}
    </g>
  )
}

/**
 * Groups one tab by one column and plots the result, in any of seventeen
 * styles. It only ever knows a tab name and column names, so it works on
 * whatever tab the admin points it at.
 */
function ChartBody({
  canExport = false,
  dateOrder = 'DMY',
  // The page's and the widget's drawing settings, already merged. Only the
  // handful CSS cannot reach are read here -- everything else arrives as a
  // custom property on the wrapper and needs no prop at all.
  chartVisuals = null,
  fillHeight = false, widget, rows, unfilteredRows, tabError, crossFilters = [], onCrossFilter,
  // The trail back up a drill -- see ChartWidget below.
  drillBar = null }) {
  const type = widget.chartType || 'bar'
  const caps = chartCaps(type)
  const source = widget.ignoreFilters ? unfilteredRows : rows

  // A histogram bins a numeric column instead of grouping by a category --
  // the one style whose data doesn't come from `groupRows`.
  const shape = (input) => {
    if (caps.binned) {
      return histogram(input, {
        column: widget.column || widget.groupBy,
        bins: widget.bins || 12,
        min: widget.binMin,
        max: widget.binMax,
      })
    }
    return groupRows(input, {
      groupBy: widget.groupBy,
      valueColumn: widget.column,
      aggregation: widget.aggregation || 'count',
      // A part-of-whole chart must see EVERYTHING, or its percentages are
      // percentages of a truncated list and the roll-up below has nothing
      // real to roll up. Cutting the tail is that chart's own job, and it
      // groups the tail rather than dropping it (lib/pieData.js).
      //
      // Everywhere else, `0` means "every category" -- the chart then grows
      // and its frame scrolls, rather than the tail being dropped.
      limit: PIE_TYPES.has(type) ? 0 : (widget.limit ?? 12),
      sort: widget.sort || 'value_desc',
      // Sorting by a column that is neither the group nor the measure.
      sortColumn: widget.sortColumn,
      sortReducer: widget.sortReducer,
      bucket: widget,
      dateOrder,
    })
  }

  // `dateOrder` because `shape` reads it: a page switched from day-first to
  // month-first must regroup its dates, not keep the old buckets.
  const base = useMemo(() => shape(source), [caps.binned, source, widget, type, dateOrder])

  /**
   * The colour seating: which category sits in which palette seat when
   * NOTHING is filtered.
   *
   * Built only while something is actually filtered -- unfiltered, the
   * roster order and the render order are the same list, so consulting it
   * would return the colours the index already gives and grouping the whole
   * sheet twice to find that out is pure waste.
   */
  const roster = useMemo(() => {
    if (widget.lockColors === false) return null
    if (!needsRoster(source, unfilteredRows)) return null
    return buildRoster(shape(unfilteredRows).map((d) => d.name))
  }, [widget, type, caps.binned, source, unfilteredRows, dateOrder])

  const colorBook = { assignments: widget.seriesColors, palette: widget.palette, roster }

  // Waterfall and Pareto are the same grouped numbers rearranged, so they
  // reuse everything above and only reshape at the last moment.
  const data = useMemo(() => {
    if (type === 'waterfall') return waterfallData(base, { includeTotal: widget.showTotalBar !== false })
    if (type === 'pareto') return paretoData(base)
    // The trend and the running total ride on the SAME rows the chart
    // draws -- one pass, so a chart cannot end up with the trend of one
    // dataset and the running total of another. See lib/chartAnalytics.js.
    return caps.trend ? withAnalytics(base, widget) : base
  }, [type, base, widget, caps.trend])

  const color = widget.color || PALETTE[0]
  const fmt = (v) => formatNumber(v, widget.format, widget.aggregation)
  const pct = (v) => `${Math.round(v)}%`

  const activeName = crossFilters.find((cf) => cf.id === `chart_${widget.id}`)?.value

  /**
   * Drilling from any style. A histogram filters to a RANGE rather than to a
   * label, because "120–140" is not a value any row actually holds.
   */
  function drill(name) {
    if (!name || !onCrossFilter) return

    if (caps.binned) {
      const bin = data.find((d) => d.name === name)
      const column = widget.column || widget.groupBy
      if (!bin || !column) return
      onCrossFilter({
        id: `chart_${widget.id}`,
        kind: 'conditions',
        tab: widget.tab,
        match: 'all',
        conditions: [{ tab: widget.tab, column, operator: 'between', value: String(bin.from), value2: String(bin.to) }],
        label: `${column}: ${name}`,
      })
      return
    }

    if (!widget.groupBy) return

    // A bucketed bar reads "100 – 200", which is not a value any row holds.
    // Where the bucket has an exact form the engine can express, the drill
    // uses it; where it does not -- a first word, a three-letter prefix --
    // it selects the rows themselves, so a click still works everywhere.
    if (widget.bucket) {
      const conditions = bucketConditions(widget.groupBy, name, widget, dateOrder)
      if (conditions) {
        onCrossFilter({
          id: `chart_${widget.id}`,
          kind: 'conditions',
          tab: widget.tab,
          match: 'all',
          value: name,
          conditions: conditions.map((c) => ({ ...c, tab: widget.tab })),
          label: `${widget.groupBy}: ${name}`,
        })
        return
      }

      const keys = Array.from(
        new Set(
          (rows || [])
            .filter((row) => groupKey(row, widget.groupBy, widget, dateOrder) === name)
            .map((row) => normalizeKey(row._row))
            .filter((k) => k !== null)
        )
      )
      onCrossFilter({
        id: `chart_${widget.id}`,
        kind: 'keys',
        value: name,
        keys,
        keyColumns: [{ tab: widget.tab, column: '_row' }],
        keyNames: [],
        label: `${widget.groupBy}: ${name}`,
      })
      return
    }

    // The synthetic total column of a waterfall isn't a real category, so
    // clicking it would filter to a value that doesn't exist.
    if (type === 'waterfall' && data.find((d) => d.name === name)?.direction === 'total') return

    onCrossFilter({
      id: `chart_${widget.id}`,
      kind: 'value',
      tab: widget.tab,
      column: widget.groupBy,
      value: name,
      label: `${widget.groupBy}: ${name}`,
    })
  }

  // Clicking anywhere in a category's column, not just on the bar itself.
  const onChartClick = onCrossFilter ? (state) => drill(nameFromChartEvent(state)) : undefined

  // ...and on the NAME of the category, which is a different click
  // entirely: recharts resolves a chart click from the pointer position
  // and only inside the plotting rectangle, and an axis label is drawn
  // outside it. So every click on one used to land on nothing. See
  // lib/chartDrill.js.
  //
  // Spread onto the CATEGORY axis only. A value axis is a scale, and
  // filtering to "20,000" is not a thing any row can match -- a pointer
  // cursor over a number that will not respond is worse than no cursor.
  const axisDrill = axisClickProps(onCrossFilter ? drill : null)

  const colorFor = (entry, i) => {
    if (type === 'waterfall') {
      if (entry.direction === 'total') return widget.totalColor || '#334155'
      return entry.direction === 'down' ? widget.worstColor || '#DC2626' : widget.bestColor || '#059669'
    }
    // Round styles look wrong in a single colour, so they default to the
    // palette -- but an explicit colour mode still wins.
    if (!caps.cartesian && (!widget.colorMode || widget.colorMode === 'single')) {
      return valueColor(entry.name, i, colorBook)
    }
    return colorForDatum(widget, entry, i, data, colorBook)
  }

  const dimFor = (entry) => (activeName && activeName !== entry.name ? 0.25 : 1)

  const cells = (extra = {}) =>
    data.map((entry, i) => (
      <Cell
        key={`${entry.name}-${i}`}
        fill={colorFor(entry, i)}
        fillOpacity={dimFor(entry)}
        cursor={onCrossFilter ? 'pointer' : 'default'}
        {...extra}
      />
    ))

  // --- Advanced options, applied only where they mean something ----------
  const references = useMemo(
    () => (caps.refLines ? resolvedReferences(widget, data) : []),
    [caps.refLines, widget, data]
  )

  // A shaded range rather than a line. "Between 80 and 120" is a different
  // question from "at 100", and two lines make the reader do the shading in
  // their head.
  const bands = useMemo(() => (caps.refLines ? resolvedBands(widget, data) : []), [caps.refLines, widget, data])

  // Drawn only where it says something: two bars make a line that is merely
  // the two bars joined up, and a moving average longer than the chart
  // draws nothing at all.
  const showTrend = caps.trend && trendIsDrawable(data, widget)
  const showCumulative = caps.trend && Boolean(widget.cumulative)

  const scale = useMemo(
    () => (caps.axisStep ? axisTicks(data, widget.axisStep, references) : null),
    [caps.axisStep, data, widget.axisStep, references]
  )
  const valueAxis = scale ? { ticks: scale.ticks, domain: scale.domain, allowDecimals: false } : {}

  // A log axis, for a chart whose top bar is fifty times its bottom one.
  //
  // On a linear axis SPLENDOR at 1,667 makes everything under about 200 a
  // stub of the same height, and the difference between 40 and 4 -- which
  // may be the whole point -- is invisible. A log axis is the honest way to
  // show a range like that, and a dishonest way to show a narrow one, which
  // is why it is a choice and not a heuristic.
  //
  // It overrides the tick settings above: a log axis's ticks are decades,
  // and an evenly spaced set of them would land in the wrong places. Zero
  // has no logarithm, so the floor is the smallest positive value there is.
  const logScale = widget.logScale === true && caps.axisStep
  const logAxis = logScale
    ? {
        scale: 'log',
        domain: [Math.max(1, Math.min(...data.map((d) => Number(d.value) || Infinity), Infinity) || 1), 'auto'],
        allowDataOverflow: false,
      }
    : null
  const axisProps = logAxis || valueAxis

  const showLabels = caps.labels && widget.showLabels
  const showGrid = caps.grid && widget.showGrid !== false
  const showLegend = widget.showLegend === true

  const tooltipStyle = {
    contentStyle: TOOLTIP_SURFACE,
    formatter: (v, key) =>
      key === 'cumulativePct' ? [pct(v), 'Cumulative'] : [fmt(v), widget.valueLabel || 'Value'],
  }

  // The grid an admin asked for, over the one the chart draws by default.
  // Colour and dash could equally be done in CSS -- and are, for the charts
  // that build their own -- but a rule that is switched OFF should not cost
  // a DOM node and a layout pass just to be hidden, so which sets of lines
  // exist is decided here.
  const gridOverride = gridProps(chartVisuals)
  const grid =
    showGrid && !gridOverride?.hidden ? (
      <CartesianGrid
        strokeDasharray="3 3"
        stroke="#eef2f7"
        vertical={false}
        {...(gridOverride || {})}
      />
    ) : null

  // Two settings that cannot be custom properties. A bar's corner radius is
  // baked into its path data by Recharts, and a gap is a layout computed
  // from the width the chart was given -- neither is reachable from a
  // stylesheet. `undefined` leaves whatever the chart already did.
  const barCorners = (fallback, horizontal = false) => barRadius(chartVisuals, { horizontal }) ?? fallback
  const gapProps = barGapProps(chartVisuals) || {}

  // A label drawn ON a mark, coloured from the mark it sits on. White is
  // right on an indigo bar and invisible on a pale yellow one, so unless an
  // admin has pinned one colour the ink is worked out per mark. Returning
  // undefined in pinned mode is deliberate: the single colour is already a
  // property on the wrapper, and an inline attribute would out-rank it.
  const autoInk = autoFillLabels(chartVisuals)
  const inkOnFill = (markColor) => (autoInk ? fillLabelColor(chartVisuals, markColor) || '#fff' : undefined)

  // Under the marks, deliberately: a band is the ground a bar stands on,
  // not something laid over it.
  const refBands = (axis = 'y') =>
    bands.map((band, i) => (
      <ReferenceArea
        key={band.id || `band${i}`}
        {...(axis === 'y' ? { y1: band.from, y2: band.to } : { x1: band.from, x2: band.to })}
        fill={band.color || '#6366F1'}
        fillOpacity={Number.isFinite(Number(band.opacity)) ? Number(band.opacity) : 0.1}
        stroke="none"
        ifOverflow="extendDomain"
        label={
          band.label
            ? { value: band.label, position: 'insideTopLeft', fontSize: 10, fill: band.color || '#6366F1' }
            : undefined
        }
      />
    ))

  const trendLine = (axisId = undefined) =>
    showTrend ? (
      <Line
        {...(axisId ? { yAxisId: axisId } : {})}
        type="monotone"
        dataKey="__trend"
        name={trendLabel(widget)}
        stroke={widget.trendColor || '#0F172A'}
        strokeWidth={2}
        strokeDasharray={widget.trendDashed === false ? undefined : '6 4'}
        dot={false}
        // A moving average has no value for its first few bars, and joining
        // across the gap would draw a line through numbers it does not have.
        connectNulls={false}
        isAnimationActive={false}
      />
    ) : null

  const cumulativeLine = () =>
    showCumulative ? (
      <Line
        yAxisId={widget.cumulative === 'percent' ? 'cum' : undefined}
        type="monotone"
        dataKey="__cumulative"
        name={widget.cumulative === 'percent' ? 'Cumulative %' : 'Running total'}
        stroke={widget.cumulativeColor || '#F59E0B'}
        strokeWidth={2}
        dot={{ r: 2 }}
        isAnimationActive={false}
      />
    ) : null

  // A percentage and a count do not share an axis -- 100% beside 14,000
  // flattens the line onto the floor -- so the percentage gets its own.
  const cumulativeAxis = () =>
    showCumulative && widget.cumulative === 'percent' ? (
      <YAxis
        yAxisId="cum"
        orientation="right"
        domain={[0, 100]}
        ticks={[0, 25, 50, 75, 100]}
        tick={{ fontSize: 10 }}
        unit="%"
      />
    ) : null

  const refLines = (axis = 'y') =>
    references.map((reference, i) => (
      <ReferenceLine
        key={reference.id || i}
        {...(axis === 'y' ? { y: reference.y } : { x: reference.y })}
        stroke={reference.color || '#EF4444'}
        strokeDasharray={reference.dashed === false ? undefined : '5 4'}
        strokeWidth={1.5}
        ifOverflow="extendDomain"
        label={{
          value: reference.text ? `${reference.text} ${fmt(reference.y)}` : fmt(reference.y),
          position: axis === 'y' ? 'insideTopRight' : 'top',
          fontSize: 10,
          fill: reference.color || '#EF4444',
        }}
      />
    ))

  const label = (position = 'top') =>
    showLabels ? { position, fontSize: 10, fill: '#64748b', formatter: fmt } : null

  const xAxis = (
    <XAxis
      dataKey="name"
      tick={{ fontSize: 11 }}
      interval={0}
      angle={-20}
      textAnchor="end"
      height={54}
      {...axisDrill}
    />
  )

  const height = widget.height || 260
  // What the chart WANTS to be, given how many categories it has. When that
  // is more than the card, the card scrolls rather than the bars shrinking.
  const extent = chartExtent({
    count: data.length,
    horizontal: HORIZONTAL_TYPES.has(type),
    frame: height,
    size: widget.categorySize,
    enabled: widget.scrollChart !== false,
  })
  const legendBox = legendStyle(data.length, {
    enabled: widget.scrollLegend !== false,
    max: widget.legendMax,
  })
  const topMargin = showLabels ? 20 : 6
  const cursorProp = onCrossFilter ? { cursor: 'pointer' } : {}

  // ---------------------------------------------------------------- render
  function renderChart() {
    switch (type) {
      case 'radar':
        return (
          <RadarChart data={data} outerRadius="70%" onClick={onChartClick} {...cursorProp}>
            {showGrid && <PolarGrid stroke="#e2e8f0" />}
            <PolarAngleAxis dataKey="name" tick={{ fontSize: 10 }} {...axisDrill} />
            <PolarRadiusAxis tick={{ fontSize: 9 }} {...(scale ? { domain: scale.domain, ticks: scale.ticks } : {})} />
            <Tooltip {...tooltipStyle} />
            {showLegend && <Legend wrapperStyle={legendBox} />}
            <Radar
              name={widget.valueLabel || 'Value'}
              dataKey="value"
              stroke={color}
              fill={color}
              fillOpacity={0.35}
              // Dots make the vertices clickable targets in their own right,
              // on top of the chart-level handler.
              dot={{ r: 3, fill: color, cursor: 'pointer' }}
              activeDot={{ r: 5 }}
              label={label()}
            />
          </RadarChart>
        )

      case 'radial':
        return (
          <RadialBarChart
            data={data}
            innerRadius="25%"
            outerRadius="95%"
            startAngle={90}
            endAngle={-270}
            onClick={onChartClick}
            {...cursorProp}
          >
            <Tooltip {...tooltipStyle} />
            {showLegend && <Legend wrapperStyle={legendBox} />}
            <RadialBar
              dataKey="value"
              background
              cornerRadius={6}
              onClick={(entry) => drill(nameFromShapeEvent(entry))}
              // `label-on-fill` is what lets a chosen colour reach this.
              // It sits on the bar's own fill, so it stays white unless an
              // admin pins one -- see index.css.
              label={
                showLabels
                  ? { position: 'insideStart', className: 'label-on-fill', fill: '#fff', fontSize: 10, formatter: fmt }
                  : null
              }
            >
              {cells()}
            </RadialBar>
          </RadialBarChart>
        )

      case 'treemap':
        return (
          <Treemap
            data={data}
            dataKey="value"
            nameKey="name"
            aspectRatio={4 / 3}
            stroke="#fff"
            isAnimationActive={false}
            content={
              <TreemapCell
                activeName={activeName}
                colorFor={colorFor}
                ink={inkOnFill}
                onDrill={onCrossFilter ? drill : null}
                showLabels={showLabels}
                fmt={fmt}
              />
            }
          >
            <Tooltip {...tooltipStyle} />
          </Treemap>
        )

      case 'funnel':
        return (
          <FunnelChart onClick={onChartClick} {...cursorProp}>
            <Tooltip {...tooltipStyle} />
            <Funnel
              dataKey="value"
              data={data}
              isAnimationActive
              onClick={(entry) => drill(nameFromShapeEvent(entry))}
            >
              {/* The step's NAME, beside it. Drawn by a label rather
                  than by an axis, so there is no tick to hang a handler
                  on and nothing but the text to go on at click time --
                  which is why it is resolved back against the data
                  rather than trusted. See matchCategory. */}
              <LabelList
                position="right"
                fill="#475569"
                stroke="none"
                dataKey="name"
                fontSize={11}
                className={onCrossFilter ? 'chart-label-click' : undefined}
                onClick={
                  onCrossFilter
                    ? (e) => drill(matchCategory(e?.target?.textContent, data))
                    : undefined
                }
              />
              {showLabels && (
                <LabelList
                  position="insideRight"
                  // White because it sits ON the bar, not on the card. An
                  // admin's chart-text colour is chosen against the card and
                  // would vanish here, so this one opts out.
                  className="label-on-fill"
                  fill="#fff"
                  stroke="none"
                  dataKey="value"
                  fontSize={10}
                  formatter={fmt}
                />
              )}
              {cells()}
            </Funnel>
          </FunnelChart>
        )

      case 'pareto':
        return (
          <ComposedChart
            data={data}
            margin={{ top: topMargin, right: 6, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {grid}
            {xAxis}
            <YAxis yAxisId="left" tick={{ fontSize: 11 }} {...axisProps} />
            {/* The cumulative axis is pinned to 0-100: a percentage that
                rescales to its own maximum makes the 80% line meaningless. */}
            <YAxis
              yAxisId="right"
              orientation="right"
              domain={[0, 100]}
              ticks={[0, 20, 40, 60, 80, 100]}
              tick={{ fontSize: 11 }}
              unit="%"
            />
            <Tooltip {...tooltipStyle} cursor={{ fill: '#f8fafc' }} />
            {showLegend && <Legend wrapperStyle={legendBox} />}
            {refLines('y')}
            {widget.showPareto80 !== false && (
              <ReferenceLine
                yAxisId="right"
                y={80}
                stroke="#94a3b8"
                strokeDasharray="4 4"
                label={{ value: '80%', position: 'right', fontSize: 10, fill: '#94a3b8' }}
              />
            )}
            <Bar yAxisId="left" dataKey="value" name={widget.valueLabel || 'Value'} radius={barCorners([5, 5, 0, 0])} label={label()}>
              {cells()}
            </Bar>
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="cumulativePct"
              name="Cumulative %"
              stroke={widget.lineColor || '#F59E0B'}
              strokeWidth={2}
              dot={{ r: 2.5 }}
            />
          </ComposedChart>
        )

      case 'waterfall':
        return (
          <BarChart
            {...gapProps}
            data={data}
            margin={{ top: topMargin, right: 10, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {grid}
            {xAxis}
            <YAxis tick={{ fontSize: 11 }} {...axisProps} />
            <Tooltip
              contentStyle={tooltipStyle.contentStyle}
              cursor={{ fill: '#f8fafc' }}
              // The stacked base is scaffolding, not data -- showing it in
              // the tooltip would report a number nobody asked about.
              formatter={(v, key, item) =>
                key === 'base' ? null : [fmt(item?.payload?.value ?? v), widget.valueLabel || 'Change']
              }
            />
            {refLines('y')}
            <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} legendType="none" />
            <Bar dataKey="delta" stackId="w" radius={barCorners([4, 4, 0, 0])} label={label()}>
              {cells()}
            </Bar>
          </BarChart>
        )

      case 'histogram':
        // Deliberately NOT given the admin's bar gap. A histogram's bins are
        // contiguous ranges -- 0-100, 100-200 -- and air between them says
        // the values in the gap did not happen. That is a different chart,
        // not a restyled one.
        return (
          <BarChart
            data={data}
            margin={{ top: topMargin, right: 10, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {grid}
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10 }}
              interval={0}
              angle={-35}
              textAnchor="end"
              height={58}
              {...axisDrill}
            />
            <YAxis tick={{ fontSize: 11 }} {...axisProps} />
            <Tooltip {...tooltipStyle} cursor={{ fill: '#f8fafc' }} />
            {refBands('y')}
            {refLines('y')}
            {/* Bins touch: a histogram with gaps reads as a bar chart of
                unrelated categories rather than as a distribution. */}
            <Bar dataKey="value" barCategoryGap={0} label={label()}>
              {cells()}
            </Bar>
          </BarChart>
        )

      case 'lollipop':
        return (
          <ComposedChart
            data={data}
            margin={{ top: topMargin, right: 10, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {grid}
            {xAxis}
            <YAxis tick={{ fontSize: 11 }} {...axisProps} />
            <Tooltip {...tooltipStyle} cursor={{ fill: '#f8fafc' }} />
            {refBands('y')}
            {refLines('y')}
            {/* A hairline bar is the stem; the scatter dot is the head. Far
                less ink than a bar chart, which is what makes twenty
                categories readable. */}
            <Bar dataKey="value" barSize={2} isAnimationActive={false}>
              {cells()}
            </Bar>
            <Scatter dataKey="value" label={label()}>
              {data.map((entry, i) => (
                <Cell
                  key={`${entry.name}-dot-${i}`}
                  fill={colorFor(entry, i)}
                  fillOpacity={dimFor(entry)}
                  cursor={onCrossFilter ? 'pointer' : 'default'}
                />
              ))}
            </Scatter>
          </ComposedChart>
        )

      case 'line':
      case 'step':
        return (
          <LineChart
            data={data}
            margin={{ top: topMargin, right: 10, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {grid}
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" {...axisDrill} />
            <YAxis tick={{ fontSize: 11 }} {...axisProps} />
            {cumulativeAxis()}
            <Tooltip {...tooltipStyle} />
            {showLegend && <Legend wrapperStyle={legendBox} />}
            {refBands('y')}
            {refLines('y')}
            <Line
              type={type === 'step' ? 'stepAfter' : 'monotone'}
              dataKey="value"
              name={widget.valueLabel || 'Value'}
              stroke={color}
              strokeWidth={2}
              dot={{ r: 3, cursor: onCrossFilter ? 'pointer' : 'default' }}
              activeDot={{ r: 5 }}
              label={label()}
            />
            {trendLine()}
            {cumulativeLine()}
          </LineChart>
        )

      case 'area':
        return (
          <ComposedChart
            data={data}
            margin={{ top: topMargin, right: 10, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            <defs>
              <linearGradient id={`grad_${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {grid}
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" {...axisDrill} />
            <YAxis tick={{ fontSize: 11 }} {...axisProps} />
            {cumulativeAxis()}
            <Tooltip {...tooltipStyle} />
            {showLegend && <Legend wrapperStyle={legendBox} />}
            {refBands('y')}
            {refLines('y')}
            <Area
              type="monotone"
              dataKey="value"
              name={widget.valueLabel || 'Value'}
              stroke={color}
              strokeWidth={2}
              fill={`url(#grad_${widget.id})`}
              dot={{ r: 2.5, cursor: onCrossFilter ? 'pointer' : 'default' }}
              activeDot={{ r: 5 }}
              label={label()}
            />
            {trendLine()}
            {cumulativeLine()}
          </ComposedChart>
        )

      case 'arrowRow':
      case 'hbar':
        return (
          <BarChart
            {...gapProps}
            data={data}
            layout="vertical"
            margin={{ top: 5, right: 28, bottom: 5, left: 8 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" horizontal={false} />}
            {/* On a horizontal bar chart the VALUE axis is x, so the scale
                and the reference lines move with it. */}
            <XAxis type="number" tick={{ fontSize: 11 }} {...axisProps} />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 11 }}
              width={110}
              // Given the room, every bar is named. Recharts otherwise thins
              // them out, and a dropped label is a category nobody can name.
              interval={extent.scrolls ? 0 : 'preserveStartEnd'}
              {...axisDrill}
            />
            <Tooltip {...tooltipStyle} cursor={{ fill: '#f8fafc' }} />
            {refBands('x')}
            {refLines('x')}
            <Bar
              dataKey="value"
              radius={barCorners([0, 6, 6, 0], true)}
              label={label('right')}
              shape={type === 'arrowRow' ? (props) => <ArrowBar {...props} horizontal /> : undefined}
            >
              {cells()}
            </Bar>
          </BarChart>
        )

      default:
        return (
          <ComposedChart
            {...gapProps}
            data={data}
            margin={{ top: topMargin, right: 10, bottom: 5, left: -12 }}
            onClick={onChartClick}
            {...cursorProp}
          >
            {grid}
            {xAxis}
            <YAxis yAxisId={showCumulative && widget.cumulative === 'percent' ? 0 : undefined} tick={{ fontSize: 11 }} {...axisProps} />
            {cumulativeAxis()}
            <Tooltip {...tooltipStyle} cursor={{ fill: '#f8fafc' }} />
            {showLegend && (showTrend || showCumulative) && <Legend wrapperStyle={legendBox} />}
            {refBands('y')}
            {refLines('y')}
            {type === 'cylinder' && <CylinderSheen />}
            <Bar
              dataKey="value"
              radius={barCorners([6, 6, 0, 0])}
              label={label()}
              shape={
                type === 'arrow' ? ArrowBar : type === 'cylinder' ? CylinderBar : undefined
              }
            >
              {cells()}
            </Bar>
            {trendLine()}
            {cumulativeLine()}
          </ComposedChart>
        )
    }
  }

  const subject = caps.binned ? widget.column || widget.groupBy : widget.groupBy

  return (
    <div className="card flex h-full flex-col">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="widget-title"><span className="widget-icon">📈</span> {widget.title}</h2>
          <p className="widget-caption text-[11px] text-slate-400">
            {widget.tab} · {caps.binned ? 'distribution of' : 'by'} {subject || '—'}
            {widget.ignoreFilters && ' · unfiltered'}
            {onCrossFilter && ' · click to drill in'}
          </p>
          {drillBar}
        </div>
        {canExport && (
          <ExportButton
            name={widget.title || widget.tab}
            // What is plotted, not the rows behind it: the whole point of a
            // chart is the aggregate, and that is the number people want to
            // paste into a deck.
            rows={() => data.map((d) => ({ [subject || 'Group']: d.name, [widget.valueLabel || 'Value']: d.value }))}
            columns={() => [subject || 'Group', widget.valueLabel || 'Value']}
            count={data.length}
          />
        )}
      </div>

      {tabError ? (
        <p className="py-10 text-center text-sm text-rose-500">Tab “{widget.tab}” could not be read</p>
      ) : data.length === 0 ? (
        <p className="empty-state">
          {caps.binned && !subject ? 'Pick a numeric column in the admin panel' : 'No data to chart'}
        </p>
      ) : PIE_TYPES.has(type) ? (
        <PiePanel
          type={type}
          data={data}
          widget={widget}
          fmt={fmt}
          colorFor={colorFor}
          activeName={activeName}
          onDrill={onCrossFilter ? drill : undefined}
          height={fillHeight ? '100%' : height}
        />
      ) : type === 'circles' ? (
        <NestedCircleChart
          data={data}
          fmt={fmt}
          colorFor={colorFor}
          ink={inkOnFill}
          activeName={activeName}
          onDrill={onCrossFilter ? drill : undefined}
          height={height}
          showLabels={widget.showLabels !== false}
        />
      ) : type === 'progress' ? (
        <ProgressList
          data={data}
          fmt={fmt}
          activeName={activeName}
          onDrill={drill}
          colorFor={colorFor}
          showLabels={widget.showLabels !== false}
          // The same two-way answer every other style gets: the card's
          // size when the card has one, and otherwise the number the
          // admin typed. This branch took neither, which is why the
          // height box did nothing at all for a progress list.
          height={fillHeight ? null : height}
        />
      ) : (
        <div
          className={`widget-body flex-1 ${
            extent.axis === 'y' ? 'overflow-y-auto overflow-x-hidden' : 'overflow-x-auto overflow-y-hidden'
          }`}
          style={extent.axis === 'y' ? { maxHeight: height } : undefined}
        >
          {/* The inner box is what actually grows. A minimum width lets a
              chart with room still fill its card, and pushes past it only
              when the categories genuinely need more room than there is. */}
          <div
            className={fillHeight && extent.axis !== 'y' ? 'h-full' : ''}
            style={extent.axis === 'y' ? { height: extent.height } : { minWidth: extent.minWidth }}
          >
            <ResponsiveContainer
              width="100%"
              height={extent.axis === 'y' ? extent.height : fillHeight ? '100%' : height}
            >
              {renderChart()}
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * A chart, able to drill: with `drillColumns` set, a click goes one level
 * down -- Model, then Variant, then Colour -- with a trail back up; the last
 * level filters the page as a click always has. Without them it is exactly
 * the chart it was. See lib/chartLevels.js.
 */
export default function ChartWidget(props) {
  const { widget, rows, unfilteredRows, onCrossFilter } = props
  const levels = chartLevels(widget)
  const [path, setPath] = useState([])
  // A different set of levels is a different chart: start from the top.
  const levelsKey = levels.join('|')
  useEffect(() => setPath([]), [levelsKey])

  const depth = Math.min(path.length, Math.max(0, levels.length - 1))
  const here = useMemo(() => path.slice(0, depth), [path, depth])
  const shown = useMemo(() => levelWidget(widget, depth), [widget, depth])
  const levelRows = useMemo(() => rowsAlongPath(rows, here, widget.tab), [rows, here, widget.tab])
  const levelUnfiltered = useMemo(() => rowsAlongPath(unfilteredRows, here, widget.tab), [unfilteredRows, here, widget.tab])

  if (levels.length < 2) return <ChartBody {...props} />

  const last = depth >= levels.length - 1
  // Above the last level a click goes down; a click that names no single
  // value (a binned range) still filters the page.
  const onClick = last
    ? onCrossFilter
    : (cf) => {
        const name = clickedName(cf)
        if (name === null) return onCrossFilter?.(cf)
        setPath([...here, { name, column: levels[depth], cf: normalizeCrossFilter(cf) }])
        if (widget.drillFiltersPage) onCrossFilter?.(cf)
      }

  const drillBar = (
    <nav className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px]" aria-label="Drill path">
      <button
        onClick={() => setPath([])}
        disabled={depth === 0}
        className={depth === 0 ? 'font-semibold text-slate-600' : 'text-indigo-600 hover:underline'}
      >
        All {levels[0]}
      </button>
      {here.map((step, i) => (
        <span key={`${step.column}-${i}`} className="flex items-center gap-1">
          <span className="text-slate-300">›</span>
          <button
            onClick={() => setPath(here.slice(0, i + 1))}
            disabled={i === depth - 1}
            className={i === depth - 1 ? 'font-semibold text-slate-600' : 'text-indigo-600 hover:underline'}
            title={`${step.column}: ${step.name}`}
          >
            {step.name}
          </button>
        </span>
      ))}
      <span className="text-slate-400">· by {levels[depth]}{last ? '' : ' — click to go deeper'}</span>
    </nav>
  )

  return (
    <ChartBody
      {...props}
      widget={shown}
      rows={levelRows}
      unfilteredRows={levelUnfiltered}
      onCrossFilter={onClick}
      drillBar={drillBar}
    />
  )
}
