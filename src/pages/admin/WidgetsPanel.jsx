import { useMemo, useState } from 'react'
import { isPieChart, operatorMeta } from '../../lib/config'
import { PIE3D_DEFAULTS } from '../../lib/pie3d'
import { chromeIsTrimmed } from '../../lib/widgetChrome'
import { ArrowRight, ChevronRight, Copy, Plus, Search, X } from 'lucide-react'
import {
  AGGREGATIONS,
  CHART_TYPES,
  NUMBER_FORMATS,
  PALETTE,
  WIDGET_TYPES,
  WIDTH_MODES,
  WIDTH_UNITS,
  aggNeedsColumn,
  presetForUnits,
  uid,
  widgetNeedsData,
  widthUnitsFor,
  widthUnitsLabel,
} from '../../lib/config'
import { looksLikeDateColumn } from '../../lib/dataUtils'
import { chooseTableColumns, shownTableColumns } from '../../lib/tableColumns'
import { controlApplies, isDateControl, narrowingControls, skippedControls, toggleSkip } from '../../lib/controlReach'
import { computedFor } from '../../lib/computed'
import { parseRef } from '../../lib/refs'
import { CARD_SIZES, VIEW_MODES, cardTitleColumn, cardViewEnabled, viewModeOf } from '../../lib/cardView'
import { DEFAULT_PIE_OPTIONS, PIE_LABEL_STYLES, PIE_PERCENT_BASES } from '../../lib/pieData'
import { DEFAULT_BLEND, blendIsReady, blendedHeaders } from '../../lib/blend'
import { hasCustomStyle } from '../../lib/widgetStyle'
import { COLOR_MODES, DEFAULT_REFERENCE, REFERENCE_KINDS, chartCaps, unsupportedNote } from '../../lib/chartOptions'
import { PIE_LIST_POSITIONS, PIE_LIST_STYLES } from '../../lib/pieData'
import { KPI_SHAPES, WANTS_SIZE, WANTS_TARGET } from '../../lib/kpiShapes'
import { KPI_THEMES, NO_COLOUR, isColourless, themeOf } from '../../lib/kpiThemes'
import {
  BAND_KINDS,
  CUMULATIVE_MODES,
  DEFAULT_BAND,
  DEFAULT_TREND_WINDOW,
  TREND_KINDS,
} from '../../lib/chartAnalytics'
import { isDriveUrl, safeImageUrl } from '../../lib/imageUrl'
import { blankChoice, choiceProblem } from '../../lib/columnChoices'
import { newClearRule, ruleProblem } from '../../lib/clearRules'
import { FILL_LIMIT, fillColumnsOf } from '../../lib/fillDown'
import { REQUIRED_COLUMNS, requiredColumnsOf } from '../../lib/requiredColumns'
import { MEDIA_COLUMNS, mediaColumnsOf } from '../../lib/media'
import { ROW_SHARE, SHARE_COLUMNS, SHARE_TITLE, shareColumnsOf, toggleShareColumn } from '../../lib/rowShare'
import { holdsState } from '../../lib/buttonActions'
import {
  MAX_ROWS_PER_OP,
  ROW_LIMIT,
  ROW_LIMIT_CEILING,
  ROW_OP_SWITCHES,
  blankPair,
  copyRoutesOf,
  mappedCount,
  offersRowOps,
  resolvePairs,
  rowLimitOf,
  routeNote,
  sendsRows,
} from '../../lib/rowOps'
import {
  INPUT_RULES,
  INPUT_TYPES,
  describeRule,
  inputRuleProblem,
  inputRulesOf,
  newInputRule,
} from '../../lib/inputRules'
import {
  DEFAULT_SPIN,
  MAX_SIZE,
  MIN_SIZE,
  driverIn,
  keyColumnsOf,
  matchColumnsOf,
} from '../../lib/spin360'
import { SERIES_PALETTES } from '../../lib/valueColors'
import AppImage from '../../components/PageIcon.jsx'
import {
  Btn,
  Field,
  RowControls,
  SectionTabs,
  Select,
  TextInput,
  Toggle,
  listOps,
  optValue,
  useWorkspaceCtx,
} from './ui.jsx'
import ConditionBuilder, { OperatorValue } from './ConditionBuilder.jsx'
import VisibilityEditor from './VisibilityEditor.jsx'
import { visibilityCount } from '../../lib/visibility'
import {
  MULTI_TAB_TYPES,
  conditionCount,
  defaultScope,
  emptyRowCondition,
  offersScope,
  widgetTabs,
} from '../../lib/rowConditions'
import BlendEditor from './BlendEditor.jsx'
import FlowEditor, { FlowBlendEditor, flowIsBlended } from './FlowEditor.jsx'
import { makeWidget } from '../../lib/newWidget'
import StyleEditor from './StyleEditor.jsx'
import LiveTextField from '../../components/LiveTextField.jsx'
import { COMPARE_GOOD, COMPARE_MODES } from '../../lib/periodCompare'
import { SPARK_GRAINS } from '../../lib/kpiValue'
import { TOTAL_KINDS } from '../../lib/tableTotals'
import WidgetControlsEditor from './WidgetControlsEditor.jsx'
import { ComboEditor, HeatmapEditor, ScatterEditor, StackedEditor } from './ComparisonEditors.jsx'
import { BulletEditor, MoversEditor, StatGridEditor, WaffleEditor } from './MetricEditors.jsx'
import FlipCardEditor from './FlipCardEditor.jsx'
import { ProcessEditor, PyramidEditor, RingsEditor } from './InfographicEditors.jsx'
import { AgeingEditor, PaceEditor, TileBoardEditor } from './VisualEditors.jsx'
import { CalendarEditor, CohortEditor, GanttEditor } from './TimeEditors.jsx'
import { BoxPlotEditor, ProfileEditor, SankeyEditor, WordCloudEditor } from './DistributionEditors.jsx'
import { DumbbellEditor, SunburstEditor } from './RelationEditors.jsx'
import { CountdownEditor, MediaEditor, NoteEditor } from './CanvasEditors.jsx'
import {
  BucketPicker,
  ScrollEditor,
  PipelineEditor,
  LeaderboardEditor,
  TrendEditor,
  PivotEditor,
  GaugeEditor,
  ColumnOrderEditor,
  ActivityFeedEditor,
  ScorecardEditor,
  SortFields,
  ValueColorEditor,
} from './WidgetEditors.jsx'
import EmojiPicker from './EmojiPicker.jsx'
import SchemaEditor from './SchemaEditor.jsx'

// Every widget that reads ONE tab can blend a second one into itself. The
// pipeline is the exception: each of its stages already picks its own tab,
// so "the widget's tab" isn't a single thing to join against.
//
// The FLOW is the other exception and a different one. It has the same
// problem -- several trees, each rooted on its own tab -- but unlike a
// pipeline it does blend, per tree. So it is absent from this set (there
// is no `widget.blend` for it to fill in) and still gets the Blend tab,
// which mounts a per-tree editor instead. See `blendableWidget` below.
const BLENDABLE = new Set([
  'kpi', 'table', 'chart', 'leaderboard', 'trend', 'pivot', 'gauge',
  'activity', 'scorecard', 'heatmap', 'stacked', 'combo', 'scatter',
  // They group one tab's rows exactly the way a chart does, so a second
  // tab's columns are as useful here as anywhere else.
  'dumbbell', 'sunburst',
])

/** Does this widget offer a Blend tab, whichever kind of join it has? */
const blendableWidget = (widget) => BLENDABLE.has(widget?.type) || widget?.type === 'flow'

/** Is it actually joined to anything right now? */
const widgetIsBlended = (widget) =>
  widget?.type === 'flow' ? flowIsBlended(widget) : blendIsReady(widget?.blend)

/**
 * Builds the page's widgets. Every widget is pinned to a TAB -- now a tab of
 * any spreadsheet this page is connected to -- and all of them render
 * together on the one canvas.
 */
export default function WidgetsPanel({
  tabs,
  tabHeaders,
  widgets,
  setWidgets,
  pageControls = [],
  // The page shows this same panel over a list of ONE, beside the widget it
  // is editing. Compact folds away everything that belongs to the list --
  // adding, searching, reordering, collapsing -- and leaves the form. Two
  // implementations of a widget form would disagree about one field within
  // a month, and it would be the field nobody checked.
  compact = false,
}) {
  // Which part of each widget's form is on screen. Keyed by widget id
  // rather than held in a row component, because the row is a body inside
  // a map and turning it into a component to store one string would be a
  // large diff for a small fact.
  const [section, setSection] = useState({})
  const sectionOf = (id) => section[id] || 'setup'
  const pickSection = (id, key) => setSection((now) => ({ ...now, [id]: key }))
  const { labelFor } = useWorkspaceCtx()
  const ops = listOps(widgets, setWidgets)
  const [addType, setAddType] = useState('table')
  const [addTab, setAddTab] = useState(optValue(tabs[0]) || '')
  const [openId, setOpenId] = useState(null)
  const [search, setSearch] = useState('')

  const columnsOf = (tab) => tabHeaders?.[tab] || []

  function addWidget() {
    const tab = addTab || optValue(tabs[0])
    const base = makeWidget({
      type: addType,
      tab,
      name: labelFor(tab),
      cols: columnsOf(tab),
      kpiCount: widgets.filter((w) => w.type === 'kpi').length,
    })
    if (!base) return null
    ops.add(base)
    return base.id
  }

  if (tabs.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
        This page has no tabs yet — connect a spreadsheet under “Data Sources”, then select it for this page under
        “Pages”.
      </p>
    )
  }

  // Only ONE widget is expanded at a time. With a dozen widgets on a page,
  // every card open at once made this panel thousands of pixels long and the
  // widget you wanted was always off-screen. Collapsed rows keep the whole
  // page in view; the search box narrows it further.
  const query = search.trim().toLowerCase()
  const matches = (widget) =>
    !query ||
    [widget.title, widget.type, labelFor(widget.tab)].some((f) =>
      String(f || '').toLowerCase().includes(query)
    )
  const shown = widgets.filter(matches)

  return (
    <div className="space-y-3">
      {!compact && (
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <Field label="Widget type" className="w-52">
          <Select value={addType} onChange={setAddType} options={WIDGET_TYPES.map((t) => ({ value: t.value, label: `${t.icon} ${t.label}` }))} />
        </Field>
        <Field label="From tab" className="w-64">
          <Select value={addTab || optValue(tabs[0])} onChange={setAddTab} options={tabs} />
        </Field>
        <Btn
          variant="accent"
          onClick={() => {
            const added = addWidget()
            // Jump straight into the thing you just created rather than
            // leaving it collapsed at the bottom of the list.
            if (added) setOpenId(added)
          }}
        >
          <Plus size={13} /> Add to dashboard
        </Btn>
        <p className="ml-auto max-w-xs text-[11px] text-slate-400">
          {WIDGET_TYPES.find((t) => t.value === addType)?.hint}
        </p>
      </div>
      )}

      {!compact && widgets.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
          No widgets yet. Pick a type and a tab above, then click “Add to dashboard”.
        </p>
      )}

      {!compact && widgets.length > 3 && (
        <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-1.5 backdrop-blur">
          <div className="relative">
            <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-300" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a widget…"
              className="w-48 rounded-lg border border-slate-200 py-1 pl-6 pr-2 text-xs placeholder:text-slate-300"
            />
          </div>
          <span className="text-[11px] text-slate-400">
            {shown.length} of {widgets.length}
          </span>
          {openId && (
            <button onClick={() => setOpenId(null)} className="text-[11px] text-indigo-600 underline">
              Collapse all
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        {shown.map((widget) => {
          // Position within the FULL list, not the filtered view -- the
          // up/down buttons and the "#3" placeholder must both refer to
          // where the widget really sits, or searching would silently
          // reorder the wrong things.
          const index = widgets.indexOf(widget)
          const open = compact || openId === widget.id
          const here = sectionOf(widget.id)
          // A blended widget's editors must offer the BLENDED column list --
          // the point of a blend is to chart, sort and total the columns it
          // brings across, which is only possible if they're pickable here.
          const cols = blendedHeaders(
            columnsOf(widget.tab),
            columnsOf(widget.blend?.ref),
            widget.blend
          )
          const typeMeta = WIDGET_TYPES.find((t) => t.value === widget.type)
          const set = (patch) => ops.update(widget.id, patch)

          return (
            <div
              key={widget.id}
              className={`rounded-xl border bg-white transition-colors ${
                open ? 'border-indigo-300 p-3 shadow-sm' : 'border-slate-200 p-2'
              }`}
            >
              <div className={`flex flex-wrap items-center gap-2 ${open ? 'mb-3' : ''}`}>
                <button
                  onClick={() => setOpenId(open ? null : widget.id)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  title={open ? 'Collapse' : 'Edit this widget'}
                >
                  <ChevronRight size={15} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
                </button>
                <span className="text-lg">{typeMeta?.icon}</span>

                {open ? (
                  // A title can carry live numbers -- "Pending ({COUNT()})".
                  <LiveTextField
                    value={widget.title}
                    onChange={(v) => set({ title: v })}
                    columns={cols}
                    className="max-w-[320px] flex-1"
                    placeholder="Widget title"
                  />
                ) : (
                  // Collapsed rows are a summary, not a form: the whole row
                  // is the button that opens it.
                  <button
                    onClick={() => setOpenId(widget.id)}
                    className="min-w-0 flex-1 text-left"
                    title="Edit this widget"
                  >
                    <p className="truncate text-sm font-medium text-ink">{widget.title || 'Untitled widget'}</p>
                    <p className="truncate text-[11px] text-slate-400">
                      {typeMeta?.label} · {labelFor(widget.tab)} · {widget.width}
                      {widgetIsBlended(widget) && ' · 🔗 blended'}
                      {(widget.controls || []).length > 0 && ` · ${widget.controls.length} control(s)`}
                      {hasCustomStyle(widget.style) && ' · themed'}
                    </p>
                  </button>
                )}

                {open && (
                  <>
                    {widget.type !== 'pipeline' ? (
                      <Select
                        value={widget.tab}
                        onChange={(v) =>
                          // Switching tabs invalidates the blend too: its left
                          // key names a column of the tab we're leaving.
                          set({
                            tab: v,
                            column: null,
                            groupBy: '',
                            columns: columnsOf(v),
                            blend: { ...DEFAULT_BLEND },
                          })
                        }
                        options={tabs}
                        className="w-52"
                      />
                    ) : (
                      <span className="rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] text-slate-500">
                        each stage picks its own tab
                      </span>
                    )}
                    <WidthPicker widget={widget} set={set} />

                    {/* The DEFAULT position for everyone. A user can override
                        it from the dashboard's arrange mode, and an admin can
                        override it per user in Users & Access. */}
                    <TextInput
                      type="number"
                      value={widget.order ?? ''}
                      onChange={(v) => set({ order: v === '' ? null : Number(v) })}
                      placeholder={`#${index + 1}`}
                      className="w-16 text-center"
                    />
                  </>
                )}

                <div className="ml-auto flex items-center gap-1">
                  <button
                    onClick={() => ops.add({ ...widget, id: uid('w'), title: `${widget.title} (copy)` })}
                    className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600"
                    title="Duplicate"
                  >
                    <Copy size={14} />
                  </button>
                  <RowControls
                    onUp={() => ops.move(index, -1)}
                    onDown={() => ops.move(index, 1)}
                    onDelete={() => ops.remove(widget.id)}
                    isFirst={index === 0}
                    isLast={index === widgets.length - 1}
                  />
                </div>
              </div>

              {open && (
                <>
              {/* Five sections as five buttons rather than five open forms:
                  one line instead of a page nobody can see the end of, and
                  the one you came for is a click rather than a hunt. A
                  section holding something is marked, so hiding them does
                  not hide what has been configured. */}
              <SectionTabs
                className="mb-2"
                active={here}
                onPick={(key) => pickSection(widget.id, key)}
                sections={[
                  { key: 'setup', label: 'Setup', hint: 'What this widget reads and shows' },
                  // A note reads no rows, so a filter attached to it, a
                  // rule about which of its rows count, and a second tab to
                  // join into it are three settings that cannot do
                  // anything. Offering them anyway is how an admin learns
                  // that the panel does not mean what it says.
                  widgetNeedsData(widget.type) && {
                    key: 'controls',
                    label: 'Controls',
                    badge: (widget.controls || []).length,
                    hint: 'Filters attached to this widget alone',
                  },
                  widgetNeedsData(widget.type) && {
                    key: 'conditions',
                    label: 'Conditions',
                    badge: conditionCount(widget),
                    hint: 'Only the rows that match — a rule, not a filter',
                  },
                  blendableWidget(widget) && {
                    key: 'blend',
                    label: 'Blend',
                    badge: widgetIsBlended(widget),
                    hint:
                      widget.type === 'flow'
                        ? 'Join a second tab into each tree'
                        : 'Join a second tab into this one',
                  },
                  {
                    key: 'look',
                    label: 'Look',
                    badge: hasCustomStyle(widget.style) || chromeIsTrimmed(widget),
                    hint: 'Colours, text, spacing, and what the card shows',
                  },
                  widgetNeedsData(widget.type) && {
                    key: 'behaviour',
                    label: 'Behaviour',
                    badge: Boolean(widget.ignoreFilters) || widget.allowExport === false || skippedControls(widget).length > 0,
                    hint: 'Which page filters narrow it (the date filter or any other), and downloads',
                  },
                  {
                    key: 'visibility',
                    label: 'Visible when',
                    badge: visibilityCount(widget),
                    hint: 'Keep it off the page until it is worth showing',
                  },
                ]}
              />

              {here === 'visibility' && (
                <VisibilityEditor
                  owner={widget}
                  set={set}
                  filters={(pageControls || []).filter((c) => c.kind !== 'button')}
                  buttons={(pageControls || []).filter(holdsState)}
                  tabs={tabs}
                  tabHeaders={tabHeaders}
                />
              )}

              {here === 'setup' && cols.length === 0 && widgetNeedsData(widget.type) && (
                <p className="mb-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700">
                  No columns known for “{labelFor(widget.tab)}” yet — open <strong>Data Sources</strong> and hit
                  “Sync data” on that spreadsheet.
                </p>
              )}

              {here === 'setup' && (
                <>
              {widget.type === 'kpi' && (
                <KpiEditor widget={widget} cols={cols} tabs={tabs} tabHeaders={tabHeaders} set={set} />
              )}
              {widget.type === 'pipeline' && (
                <PipelineEditor widget={widget} tabs={tabs} tabHeaders={tabHeaders} set={set} />
              )}
              {/* Raw per-tab headers. A flow blends per TREE and resolves
                  its own blended columns from `tree.blend` -- see
                  flowTreeColumns. */}
              {widget.type === 'flow' && (
                <FlowEditor widget={widget} tabs={tabs} tabHeaders={tabHeaders} set={set} />
              )}
              {widget.type === 'filters' && (
                <FilterPanelEditor widget={widget} pageControls={pageControls} set={set} />
              )}
              {widget.type === 'leaderboard' && <LeaderboardEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'chart' && <ChartEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'table' && <TableEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'trend' && <TrendEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'pivot' && (
                <PivotEditor widget={widget} cols={cols} pageControls={pageControls} set={set} />
              )}
              {widget.type === 'gauge' && <GaugeEditor widget={widget} cols={cols} tabs={tabs} tabHeaders={tabHeaders} set={set} />}
              {widget.type === 'activity' && <ActivityFeedEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'scorecard' && <ScorecardEditor widget={widget} tabs={tabs} tabHeaders={tabHeaders} set={set} />}
              {widget.type === 'heatmap' && <HeatmapEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'stacked' && <StackedEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'combo' && <ComboEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'scatter' && <ScatterEditor widget={widget} cols={cols} set={set} />}

              {/* --- metrics --------------------------------------- */}
              {widget.type === 'stat' && (
                <StatGridEditor widget={widget} cols={cols} tabHeaders={tabHeaders} set={set} />
              )}
              {widget.type === 'flipcard' && (
                <FlipCardEditor widget={widget} cols={cols} tabs={tabs} tabHeaders={tabHeaders} set={set} />
              )}
              {widget.type === 'bullet' && (
                <BulletEditor widget={widget} cols={cols} tabHeaders={tabHeaders} set={set} />
              )}
              {widget.type === 'movers' && (
                <MoversEditor widget={widget} cols={cols} tabHeaders={tabHeaders} set={set} />
              )}
              {widget.type === 'waffle' && <WaffleEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'rings' && <RingsEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'process' && <ProcessEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'pyramid' && <PyramidEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'ageing' && <AgeingEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'pace' && <PaceEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'tiles' && <TileBoardEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'today' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'weekday' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'clock24' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'streak' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'mixshift' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'milestones' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'sla' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'diverging' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'rankshift' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'quadrant' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'concentration' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'freshness' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'grouptargets' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'mtd' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'repeat' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'duplicates' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'tornado' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'record' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'lights' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'weekgrid' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'stagetime' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'statusage' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'forecast' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'seasonal' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'yoy' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'bridge' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'venn' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'control' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'anomalies' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'percentiles' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'due' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'anniversary' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'journey' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'podium' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'punchcard' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'momentum' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'marimekko' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'monthcal' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'newcomers' && <SchemaEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'chase' && <SchemaEditor widget={widget} cols={cols} set={set} />}

              {/* --- time ------------------------------------------ */}
              {widget.type === 'calendar' && <CalendarEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'gantt' && <GanttEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'cohort' && <CohortEditor widget={widget} cols={cols} set={set} />}

              {/* --- relation -------------------------------------- */}
              {widget.type === 'dumbbell' && <DumbbellEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'sunburst' && <SunburstEditor widget={widget} cols={cols} set={set} />}

              {/* --- distribution ---------------------------------- */}
              {widget.type === 'boxplot' && <BoxPlotEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'sankey' && <SankeyEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'wordcloud' && <WordCloudEditor widget={widget} cols={cols} set={set} />}
              {widget.type === 'profile' && <ProfileEditor widget={widget} cols={cols} set={set} />}

              {/* --- canvas furniture ------------------------------ */}
              {widget.type === 'note' && <NoteEditor widget={widget} set={set} />}
              {widget.type === 'media' && <MediaEditor widget={widget} set={set} />}
              {widget.type === 'countdown' && <CountdownEditor widget={widget} set={set} />}
              {widget.type === 'spin360' && <SpinEditor widget={widget} set={set} cols={cols} />}

              {/* The one thing a KPI draws that is not the number. */}
              {widget.type === 'kpi' && (
                <div className="rounded-lg border border-slate-200 bg-white p-2">
                  <Toggle
                    checked={widget.showShare}
                    onChange={(v) => set({ showShare: v })}
                    label="Show the share bar and “of N unfiltered”"
                  />
                  <p className="mt-1 text-[11px] leading-snug text-slate-400">
                    A thin bar and a line of small print saying how much of the unfiltered total
                    this number is. Off by default: it used to appear by itself the moment a page
                    had any filter on it.
                  </p>
                </div>
              )}
                </>
              )}

              {/* Every widget on a page with a driving 360° viewer gets
                  to say how it follows -- the viewer's key columns are
                  named on ITS tab, and no two tabs have to agree on what
                  those columns are called. */}
              {(() => {
                const driver = driverIn(widgets)
                if (!driver || driver.id === widget.id || !widget.tab) return null
                return <MatchToSpin widget={widget} driver={driver} cols={cols} set={set} />
              })()}

              {/* Controls now serve every widget type, not just tables --
                  the rendering lives in the canvas wrapper, so a chart can
                  have its own slider exactly as a table can. */}
              {here === 'controls' && (
                <WidgetControlsEditor widget={widget} cols={cols} tabHeaders={tabHeaders} set={set} />
              )}

              {here === 'conditions' && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-2">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <p className="text-[11px] font-medium text-indigo-700">
                      Only the rows where <span className="font-normal text-slate-400">— optional</span>
                    </p>
                    <Select
                      value={widget.rowMatch === 'any' ? 'any' : 'all'}
                      onChange={(v) => set({ rowMatch: v })}
                      options={[
                        { value: 'all', label: 'ALL of these (AND)' },
                        { value: 'any', label: 'ANY of these (OR)' },
                      ]}
                      className="w-44"
                    />
                  </div>

                  <ConditionBuilder
                    conditions={widget.rowConditions || []}
                    match={widget.rowMatch === 'any' ? 'any' : 'all'}
                    // A widget handed every tab's rows can be ruled on any
                    // of the tabs it reads; the rest draw one tab.
                    tabs={MULTI_TAB_TYPES.includes(widget.type) ? widgetTabs(widget) : [widget.tab]}
                    // Whole widget, or only one tab's data. On a blend the
                    // choice means something only for a column the blend
                    // brought in -- a column of this tab reads the same
                    // before the join as after -- and "that tab" is the
                    // blend's. See `blendSplit`.
                    scope={
                      offersScope(widget)
                        ? {
                            fallback: defaultScope(widget),
                            applies: (c) =>
                              !widgetIsBlended(widget) ||
                              (!!c?.column && !(tabHeaders?.[widget.tab] || []).includes(c.column) && cols.includes(c.column)),
                            tabOf: (c) =>
                              widgetIsBlended(widget) && !(tabHeaders?.[widget.tab] || []).includes(c?.column)
                                ? widget.blend?.ref
                                : c?.tab || widget.tab,
                          }
                        : null
                    }
                    // A blended row is a row of THIS tab carrying extra
                    // columns, not a row of two tabs at once -- so the
                    // condition still names widget.tab, and what changes is
                    // only which columns are offered under it. `cols` is the
                    // same blended list every other editor on this widget
                    // already picks from (see its own comment above); a
                    // condition set is one more thing that reads a blend's
                    // columns, so it gets the same list rather than only the
                    // ones the left tab happens to have on its own.
                    tabHeaders={{ ...tabHeaders, [widget.tab]: cols }}
                    onChange={(rowConditions) => set({ rowConditions })}
                    name={widget.rowConditionsName}
                    onName={(rowConditionsName) => set({ rowConditionsName })}
                  />

                  <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
                    A <strong>rule</strong>, not a filter: it is part of what this widget is, it applies before its
                    own controls, and nobody looking at the page can switch it off. Page filters and drill-downs
                    narrow what is left. Blank means every row, so this costs nothing until it is used.
                    {widgetIsBlended(widget) && (
                      <>
                        {' '}
                        Each condition can use either tab's columns — the left tab's own, or the ones brought in by
                        the blend below. For a brought-in column, choose <strong>Whole widget</strong> to drop rows
                        that don't match after the join, or <strong>Only that tab's data</strong> to narrow the
                        blended tab first and keep every row of this one.
                      </>
                    )}
                    {!widgetIsBlended(widget) && offersScope(widget) && (
                      <>
                        {' '}
                        This widget reads several tabs. <strong>Only that tab's data</strong> narrows the tab the
                        condition names; <strong>Whole widget</strong> narrows every tab it reads that has that column.
                      </>
                    )}
                    {offersScope(widget) && widget.rowMatch === 'any' && (
                      <>
                        {' '}
                        With “ANY of these”, the choice is made within each group: the conditions that narrow one tab
                        are OR-ed together, and the whole-widget ones together.
                      </>
                    )}
                  </p>
                  {(widget.rowConditions || []).length === 0 && (
                    <button
                      onClick={() => set({ rowConditions: [emptyRowCondition(widget.tab)] })}
                      className="mt-1.5 text-[11px] text-indigo-600 underline"
                    >
                      + add a condition
                    </button>
                  )}
                </div>
              )}

              {/* A flow joins per tree, so its Blend tab holds one editor
                  per tree rather than one for the widget. Reached the same
                  way as every other join, which is the point. */}
              {here === 'blend' && widget.type === 'flow' && <FlowBlendEditor widget={widget} set={set} />}
              {here === 'blend' && BLENDABLE.has(widget.type) && <BlendEditor widget={widget} set={set} />}
              {here === 'look' && <StyleEditor widget={widget} set={set} />}

              {here === 'behaviour' && (
              <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                <Toggle
                  checked={widget.ignoreFilters}
                  onChange={(v) => set({ ignoreFilters: v })}
                  label="Ignore page filters & buttons (always show the full, unfiltered figure)"
                />
                <ControlReachEditor widget={widget} pageControls={pageControls} set={set} />
                <Toggle
                  checked={widget.allowExport !== false}
                  onChange={(v) => set({ allowExport: v })}
                  label="Let viewers download this as CSV (admins always can)"
                />
              </div>
              )}
                </>
              )}
            </div>
          )
        })}

        {shown.length === 0 && widgets.length > 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
            No widget matches “{search}”.
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * How wide a widget is, sized one of two ways.
 *
 * The mode is explicit rather than inferred, because the two answer different
 * questions: a STANDARD width is a fraction of whatever room there is and so
 * survives a phone, a sidebar and a 4K monitor; a PIXEL width is an exact
 * number for when a widget has to match a specific size. Leaving the app to
 * guess which was meant would make one of them behave surprisingly.
 */
function WidthPicker({ widget, set }) {
  const mode = widget.widthMode === 'px' ? 'px' : 'preset'
  const units = widthUnitsFor(widget)

  return (
    <span className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1">
      <Select
        value={mode}
        onChange={(v) => set({ widthMode: v })}
        options={WIDTH_MODES.map((m) => ({ value: m.value, label: m.label }))}
        className="w-32 !py-0.5 !text-[10px]"
      />

      {mode === 'px' ? (
        <>
          <TextInput
            type="number"
            value={widget.widthPx ?? ''}
            onChange={(v) => set({ widthPx: v === '' ? null : Number(v) })}
            placeholder="480"
            className="w-20 !py-0.5 text-center !text-[10px]"
          />
          <span className="text-[10px] text-slate-400">px</span>
        </>
      ) : (
        <>
          {/* A slider AND the named fractions: the slider reaches every one
              of the twelve columns, the labels below name the ones that
              tile cleanly. */}
          <input
            type="range"
            min={1}
            max={WIDTH_UNITS}
            value={units}
            onChange={(e) => set({ widthUnits: Number(e.target.value), width: presetForUnits(Number(e.target.value)) })}
            className="h-1 w-24 accent-indigo-500"
            aria-label="Widget width in columns"
          />
          <span className="w-16 whitespace-nowrap text-right text-[10px] tabular-nums text-slate-600">
            {widthUnitsLabel(units)}
          </span>
        </>
      )}
    </span>
  )
}

/**
 * Which of the page's controls appear in a panel, and how they are laid out.
 *
 * It does not define filters -- it arranges the ones the page already has.
 * Defining them twice would give a page two things called "Region" that
 * could disagree, which is the whole reason this is a surface and not a
 * feature.
 */
function FilterPanelEditor({ widget, pageControls, set }) {
  const usable = (pageControls || []).filter((c) => ['select', 'multi', 'chips'].includes(c.kind))
  const chosen = widget.controlIds || []
  const all = chosen.length === 0

  function toggle(id) {
    // An empty list means "all of them", so the first tick has to start from
    // the full set rather than from nothing -- otherwise ticking one control
    // silently removes every other.
    const from = all ? usable.map((c) => c.id) : chosen
    const next = from.includes(id) ? from.filter((x) => x !== id) : [...from, id]
    set({ controlIds: next.length === usable.length ? [] : next })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Buttons per row" className="w-36" hint="0 lets them flow.">
          <TextInput
            type="number"
            value={widget.buttonColumns ?? 2}
            onChange={(v) => set({ buttonColumns: Number(v) || 0 })}
          />
        </Field>
        <div className="pb-1.5">
          <Toggle
            checked={widget.showSelectAll !== false}
            onChange={(v) => set({ showSelectAll: v })}
            label="Show “select all” on each group"
          />
        </div>
      </div>

      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <p className="mb-1 text-[11px] font-medium text-slate-500">
          Filters in this panel{' '}
          <span className="font-normal text-slate-400">{all ? '(all of them)' : `(${chosen.length} chosen)`}</span>
        </p>

        {usable.length === 0 ? (
          <p className="py-1 text-[10px] text-slate-400">
            This page has no dropdown, multi-choice or chip controls yet. Add them under 🎛️ Controls — a date range
            or a slider is a worse date range when drawn as a grid of buttons, so only these three kinds appear here.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {usable.map((control) => {
              const on = all || chosen.includes(control.id)
              return (
                <button
                  key={control.id}
                  onClick={() => toggle(control.id)}
                  className={`rounded-full border px-2 py-1 text-[11px] ${
                    on ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500'
                  }`}
                >
                  {control.label || control.column}
                </button>
              )
            })}
          </div>
        )}

        <p className="mt-1.5 text-[10px] text-slate-400">
          The panel reads and writes the same values as the control bar, so a control can appear in both, a saved
          view still restores it, and Reset still clears it. A <strong>fixed</strong> control never appears here —
          it is a rule of the page, not a control on it.
        </p>
      </div>
    </div>
  )
}

function KpiEditor({ widget, cols, tabs, tabHeaders, set }) {
  const { labelFor } = useWorkspaceCtx()
  const secondaryCols = widget.secondaryTab ? tabHeaders?.[widget.secondaryTab] || [] : []
  const isConversion = Boolean(widget.secondaryTab && widget.secondaryColumn)

  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <Field label="Calculation">
        <Select value={widget.aggregation} onChange={(v) => set({ aggregation: v })} options={AGGREGATIONS} />
      </Field>
      <Field label="Column">
        <Select
          value={widget.column || ''}
          onChange={(v) => set({ column: v })}
          options={cols}
          placeholder="— pick a column —"
          disabled={!aggNeedsColumn(widget.aggregation)}
        />
      </Field>
      <Field label="Number format">
        <Select value={widget.format || 'comma'} onChange={(v) => set({ format: v })} options={NUMBER_FORMATS} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Icon">
          <EmojiPicker value={widget.icon} onChange={(v) => set({ icon: v })} placeholder="🚗" />
        </Field>
        <Field
          label="Colour"
          hint={isColourless(widget.color) ? 'No rail, no wash — a card that holds its place quietly.' : undefined}
        >
          {/* A swatch and a switch, because `<input type="color">` has no
              empty state at all -- it cannot express "none", and a page
              where all eight cards have a coloured rail is a page with no
              emphasis left to give. */}
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={isColourless(widget.color) ? PALETTE[0] : widget.color || PALETTE[0]}
              onChange={(e) => set({ color: e.target.value })}
              disabled={isColourless(widget.color)}
              className="h-[30px] w-full rounded-lg border border-slate-200 disabled:opacity-40"
            />
            <button
              type="button"
              onClick={() => set({ color: isColourless(widget.color) ? PALETTE[0] : NO_COLOUR })}
              aria-pressed={isColourless(widget.color)}
              title={isColourless(widget.color) ? 'Give this card a colour' : 'No colour on this card'}
              className={`h-[30px] shrink-0 rounded-lg border px-2 text-[10px] font-semibold transition-colors ${
                isColourless(widget.color)
                  ? 'border-slate-400 bg-slate-100 text-slate-600'
                  : 'border-slate-200 text-slate-400 hover:bg-slate-50'
              }`}
            >
              None
            </button>
          </div>
        </Field>
      </div>

      <Field
        label="Icon image (optional)"
        className="col-span-2"
        hint={
          widget.iconUrl && !safeImageUrl(widget.iconUrl)
            ? '⚠️ Not a usable image link — the emoji will be used instead.'
            : isDriveUrl(widget.iconUrl)
              ? '✓ Google Drive link — make sure it’s shared “Anyone with the link”.'
              : 'Paste a Google Drive share link or any https:// image.'
        }
      >
        <div className="flex items-center gap-1.5">
          <TextInput
            value={widget.iconUrl || ''}
            onChange={(v) => set({ iconUrl: v })}
            placeholder="https://drive.google.com/file/d/…/view"
          />
          {/* The same component the card uses, so the preview can't lie. */}
          <span
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg p-1 ring-1"
            style={{ backgroundColor: `${widget.color || PALETTE[0]}14`, '--tw-ring-color': `${widget.color || PALETTE[0]}33` }}
          >
            <AppImage
              src={widget.iconUrl}
              fallback={widget.icon || '—'}
              size={22}
              rounded="rounded-md"
              ring={false}
              fit="contain"
            />
          </span>
        </div>
      </Field>

      {/* Shape and theme, for EVERY KPI.
          These used to live inside the block below, which only appears
          once an image URL has been typed -- so a ring, a gauge and a
          badge, none of which have anything to do with an image, could
          not be chosen at all without pasting one. The picker existed
          and was unreachable. */}
      <div className="col-span-2 grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2 md:grid-cols-3">
        {/* Every shape shows the same number from the same data. What
            changes is what the eye is meant to do with it -- see
            lib/kpiShapes.js. */}
        <Field
          label="Card shape"
          hint={KPI_SHAPES.find((s) => s.value === (widget.kpiShape || 'classic'))?.hint}
        >
          <Select
            value={widget.kpiShape || 'classic'}
            onChange={(v) => set({ kpiShape: v })}
            options={KPI_SHAPES}
          />
        </Field>

        {/* ...and the theme is what the card is MADE of, which is a
            different question from what shape it takes. Two dropdowns
            rather than one list of thirty-six. */}
        <Field
          label="Card theme"
          hint={KPI_THEMES.find((t) => t.value === themeOf(widget))?.hint}
        >
          <Select
            value={themeOf(widget)}
            onChange={(v) => set({ kpiTheme: v })}
            options={KPI_THEMES}
          />
        </Field>

        {/* Against the period before, and how it moved. See
            lib/periodCompare.js and lib/kpiValue.js. */}
        <Field label="Compare with" hint="Moves the page's date filter back; shown under the figure.">
          <Select value={widget.compareTo || ''} onChange={(v) => set({ compareTo: v })} options={COMPARE_MODES} />
        </Field>
        {widget.compareTo && (
          <Field label="Which way is good">
            <Select value={widget.compareGood || 'up'} onChange={(v) => set({ compareGood: v })} options={COMPARE_GOOD} />
          </Field>
        )}
        <Field label="Trend line by" hint="A small line of this figure along a date column.">
          <Select
            value={widget.sparkColumn || ''}
            onChange={(v) => set({ sparkColumn: v })}
            options={[{ value: '', label: 'No trend line' }, ...cols]}
          />
        </Field>
        {widget.sparkColumn && (
          <Field label="Each point is">
            <Select value={widget.sparkGrain || 'day'} onChange={(v) => set({ sparkGrain: v })} options={SPARK_GRAINS} />
          </Field>
        )}

        {/* Only where it would be drawn. A target on a shape that cannot
            show one is a control that does nothing. */}
        {WANTS_TARGET.includes(widget.kpiShape) && (
          <Field
            label="Target"
            hint={
              Number(widget.kpiTarget) > 0
                ? 'The shape fills towards this.'
                : 'Blank measures against the unfiltered total instead.'
            }
          >
            <TextInput
              type="number"
              value={widget.kpiTarget ?? ''}
              onChange={(v) => set({ kpiTarget: v })}
              placeholder="unfiltered total"
            />
          </Field>
        )}

        {WANTS_SIZE.includes(widget.kpiShape) && (
          <Field
            label="Circle size (px)"
            hint="Blank fits it to the card, so dragging the card bigger draws a bigger dial."
          >
            <TextInput
              type="number"
              value={widget.kpiRingSize ?? ''}
              onChange={(v) => set({ kpiRingSize: v === '' ? null : Number(v) || null })}
              placeholder="fit the card"
            />
          </Field>
        )}

        {widget.kpiShape === 'segment' && (
          <Field label="Blocks" hint="How many the ring is cut into. Ten reads fastest.">
            <TextInput
              type="number"
              value={widget.kpiSegments ?? 10}
              onChange={(v) => set({ kpiSegments: Number(v) || 10 })}
            />
          </Field>
        )}
      </div>

      {safeImageUrl(widget.iconUrl) && (
        <div className="col-span-2 grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2 md:grid-cols-3">
          <Field
            label="Image placement"
            hint={
              widget.iconPlacement === 'side'
                ? 'A large mark on the left, number and label to its right.'
                : 'A small mark tucked into the top-right corner.'
            }
          >
            <Select
              value={widget.iconPlacement || 'corner'}
              onChange={(v) => set({ iconPlacement: v })}
              options={[
                { value: 'corner', label: 'Small, top-right corner' },
                { value: 'side', label: 'Large, beside the number' },
              ]}
            />
          </Field>
          {widget.iconPlacement === 'side' && (
            <Field label="Image size (px)">
              <TextInput
                type="number"
                value={widget.iconSize ?? 52}
                onChange={(v) => set({ iconSize: Number(v) || 52 })}
              />
            </Field>
          )}
          <p className="col-span-2 self-end pb-1 text-[10px] text-slate-400 md:col-span-1">
            The large placement shows the logo whole rather than cropping it — best when the image <em>is</em> what the
            number is about.
          </p>
        </div>
      )}

      <div className="col-span-2 grid grid-cols-2 gap-2">
        <Field label="Conversion from tab">
          <Select
            value={widget.secondaryTab || ''}
            onChange={(v) => set({ secondaryTab: v, secondaryColumn: null })}
            options={[
              { value: '', label: '— none —' },
              ...tabs.map((t) => (typeof t === 'string' ? { value: t, label: labelFor(t) } : t)),
            ]}
          />
        </Field>
        <Field label="Conversion aggregation">
          <Select
            value={widget.secondaryAggregation || 'count'}
            onChange={(v) => set({ secondaryAggregation: v })}
            options={AGGREGATIONS}
          />
        </Field>
      </div>
      <Field label="Conversion column">
        <Select
          value={widget.secondaryColumn || ''}
          onChange={(v) => set({ secondaryColumn: v })}
          options={secondaryCols}
          placeholder={widget.secondaryTab ? '— pick a column —' : 'Select a conversion tab first'}
          disabled={!widget.secondaryTab || !aggNeedsColumn(widget.secondaryAggregation || 'count')}
        />
      </Field>
      <div className="col-span-1">
        <p className="text-[10px] text-slate-400">
          Leave Conversion tab empty for a regular KPI. When both a conversion tab and column are selected, the KPI shows secondary ÷ primary as a percent.
        </p>
      </div>
      {isConversion && (
        <div className="col-span-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11px] text-slate-500">
          Converting {widget.secondaryAggregation || 'count'} of {labelFor(widget.secondaryTab)}{' '}
          {widget.secondaryColumn || ''} against {widget.aggregation} of {labelFor(widget.tab)} {widget.column || ''}.
        </div>
      )}

      <div className="col-span-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[11px] font-medium text-indigo-700">
            Only count rows where{isConversion ? ` (on ${labelFor(widget.tab)})` : ''} — optional
          </p>
          <Select
            value={widget.conditionsMatch || 'all'}
            onChange={(v) => set({ conditionsMatch: v })}
            options={[
              { value: 'all', label: 'ALL (AND)' },
              { value: 'any', label: 'ANY (OR)' },
            ]}
            className="w-28"
          />
        </div>
        <ConditionBuilder
          conditions={widget.conditions || []}
          match={widget.conditionsMatch || 'all'}
          tabs={[widget.tab]}
          tabHeaders={tabHeaders}
          onChange={(conditions) => set({ conditions })}
          name={widget.conditionsName}
          onName={(conditionsName) => set({ conditionsName })}
          compact
        />
        <p className="mt-1 text-[10px] text-slate-400">
          Narrows the number itself — e.g. only Bookings where Source is Referral — on top of whatever the page's own
          filters already do.
        </p>
      </div>

      {isConversion && (
        <div className="col-span-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2">
          <div className="mb-1 flex items-center justify-between">
            <p className="text-[11px] font-medium text-indigo-700">
            Only count rows where (on {labelFor(widget.secondaryTab)}) — optional
          </p>
            <Select
              value={widget.secondaryConditionsMatch || 'all'}
              onChange={(v) => set({ secondaryConditionsMatch: v })}
              options={[
                { value: 'all', label: 'ALL (AND)' },
                { value: 'any', label: 'ANY (OR)' },
              ]}
              className="w-28"
            />
          </div>
          <ConditionBuilder
            conditions={widget.secondaryConditions || []}
            match={widget.secondaryConditionsMatch || 'all'}
            tabs={[widget.secondaryTab]}
            tabHeaders={tabHeaders}
            onChange={(conditions) => set({ secondaryConditions: conditions })}
            name={widget.secondaryConditionsName}
            onName={(secondaryConditionsName) => set({ secondaryConditionsName })}
            compact
          />
        </div>
      )}
    </div>
  )
}

/**
 * Colour rules, reference lines and axis scaling.
 *
 * Separated from the basic chart fields because they're the second pass: you
 * build the chart, then you make it say something.
 */
function ChartAdvanced({ widget, set }) {
  const mode = widget.colorMode || 'single'
  const rules = widget.colorRules || []
  const references = widget.references || []
  const bands = widget.bands || []
  // Not every option means something on every style, so the ones that don't
  // are disabled and explained rather than silently ignored -- which is how
  // a setting comes to look broken.
  const caps = chartCaps(widget.chartType || 'bar')
  const ignored = unsupportedNote(widget.chartType || 'bar')

  const setRules = (next) => set({ colorRules: next })
  const setRefs = (next) => set({ references: next })
  const setBands = (next) => set({ bands: next })

  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
        <p className="text-[11px] font-medium text-slate-500">Advanced</p>
        {ignored && <p className="text-[10px] text-amber-600">{ignored}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field
          label="Colour by"
          hint={caps.perDatumColor ? COLOR_MODES.find((m) => m.value === mode)?.hint : 'This style uses one colour.'}
        >
          <Select
            value={mode}
            onChange={(v) => set({ colorMode: v })}
            options={COLOR_MODES}
            disabled={!caps.perDatumColor}
          />
        </Field>

        <Field label="Palette" hint="The colours values are handed out from.">
          <Select
            value={widget.palette || 'default'}
            onChange={(v) => set({ palette: v })}
            options={SERIES_PALETTES}
          />
        </Field>

        <Field
          label="Axis steps"
          hint={caps.axisStep ? 'Ticks every N — 50, 100… Blank lets the chart choose.' : 'No axis on this style.'}
        >
          <TextInput
            type="number"
            value={widget.axisStep ?? ''}
            onChange={(v) => set({ axisStep: v === '' ? null : Number(v) })}
            placeholder="auto"
            disabled={!caps.axisStep}
          />
        </Field>

        <div className="flex flex-col justify-end gap-1 pb-1.5">
          {caps.axisStep && (
            <Toggle
              checked={widget.logScale === true}
              onChange={(v) => set({ logScale: v })}
              label="Log scale"
            />
          )}
          {caps.labels && (
            <Toggle checked={!!widget.showLabels} onChange={(v) => set({ showLabels: v })} label="Show values on the chart" />
          )}
          {caps.grid && (
            <Toggle checked={widget.showGrid !== false} onChange={(v) => set({ showGrid: v })} label="Grid lines" />
          )}
          {/* Not on a pie: there the category list beside the circle IS
              the legend, and it has its own switch. This one is not wired
              to anything in PiePanel, and a control that does nothing is
              worse than a missing one -- somebody will spend a minute
              proving it does nothing. */}
          {!isPieChart(widget.chartType || 'bar') && (
            <Toggle checked={!!widget.showLegend} onChange={(v) => set({ showLegend: v })} label="Legend" />
          )}
        </div>

        {mode === 'rank' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Best">
              <input
                type="color"
                value={widget.bestColor || '#059669'}
                onChange={(e) => set({ bestColor: e.target.value })}
                className="h-[30px] w-full rounded-lg border border-slate-200"
              />
            </Field>
            <Field label="Worst">
              <input
                type="color"
                value={widget.worstColor || '#DC2626'}
                onChange={(e) => set({ worstColor: e.target.value })}
                className="h-[30px] w-full rounded-lg border border-slate-200"
              />
            </Field>
          </div>
        )}
      </div>

      {/* A pinned colour belongs to the value and beats the mode above, so
          it sits directly under it rather than in its own far-off section. */}
      <div className="mt-2">
        <ValueColorEditor widget={widget} set={set} />
      </div>

      {/* --- Reference lines are the one thing worth explaining --------- */}
      {!caps.refLines && references.length > 0 && (
        <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[10px] text-amber-700">
          This style has no axis to draw a reference line against, so the {references.length} line
          {references.length === 1 ? '' : 's'} below {references.length === 1 ? 'is' : 'are'} kept but not shown.
          They’ll come back if you switch to bars, a line or an area.
        </p>
      )}

      {/* --- Conditional colours ------------------------------------- */}
      {mode === 'rules' && caps.perDatumColor && (
        <div className="mt-2 rounded-lg border border-slate-100 bg-white p-2">
          <div className="mb-1 flex items-center justify-between">
            <p className="text-[11px] font-medium text-slate-500">
              Colour rules <span className="font-normal text-slate-400">(first match wins)</span>
            </p>
            <Btn
              className="!py-0.5"
              onClick={() => setRules([...rules, { id: uid('cr'), operator: 'gte', value: 0, color: PALETTE[rules.length % PALETTE.length] }])}
            >
              <Plus size={11} /> Add rule
            </Btn>
          </div>

          {rules.length === 0 && (
            <p className="py-1 text-[10px] text-slate-400">
              No rules yet — every bar uses the fallback colour.
            </p>
          )}

          <div className="space-y-1.5">
            {rules.map((rule, ri) => {
              const setRule = (patch) => setRules(rules.map((r, i) => (i === ri ? { ...r, ...patch } : r)))
              return (
                <div key={rule.id || ri} className="flex flex-wrap items-center gap-1.5">
                  <span className="w-10 text-[10px] font-semibold uppercase text-slate-400">
                    {ri === 0 ? 'if' : 'else'}
                  </span>
                  <span className="text-[10px] text-slate-500">value</span>
                  <Select
                    value={rule.operator || 'gte'}
                    onChange={(v) => setRule({ operator: v })}
                    options={[
                      { value: 'gte', label: '≥' },
                      { value: 'gt', label: '>' },
                      { value: 'lte', label: '≤' },
                      { value: 'lt', label: '<' },
                      { value: 'eq', label: '=' },
                    ]}
                    className="w-20"
                  />
                  <TextInput
                    type="number"
                    value={rule.value ?? ''}
                    onChange={(v) => setRule({ value: Number(v) })}
                    className="w-28"
                  />
                  <input
                    type="color"
                    value={rule.color || PALETTE[0]}
                    onChange={(e) => setRule({ color: e.target.value })}
                    className="h-[30px] w-12 rounded-lg border border-slate-200"
                  />
                  <button
                    onClick={() => setRules(rules.filter((_, i) => i !== ri))}
                    className="text-slate-300 hover:text-rose-500"
                  >
                    <X size={13} />
                  </button>
                </div>
              )
            })}
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-[10px] text-slate-500">otherwise</span>
            <input
              type="color"
              value={widget.fallbackColor || widget.color || PALETTE[0]}
              onChange={(e) => set({ fallbackColor: e.target.value })}
              className="h-[26px] w-12 rounded-lg border border-slate-200"
            />
          </div>
        </div>
      )}

      {/* --- Reference lines ------------------------------------------ */}
      <div className="mt-2 rounded-lg border border-slate-100 bg-white p-2">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[11px] font-medium text-slate-500">Reference lines</p>
          <Btn className="!py-0.5" onClick={() => setRefs([...references, { ...DEFAULT_REFERENCE, id: uid('rl') }])}>
            <Plus size={11} /> Add line
          </Btn>
        </div>

        {references.length === 0 && (
          <p className="py-1 text-[10px] text-slate-400">
            None. A line at the average or at a target is what turns “here are the numbers” into “here’s who’s behind”.
          </p>
        )}

        <div className="space-y-1.5">
          {references.map((reference, ri) => {
            const setRef = (patch) => setRefs(references.map((r, i) => (i === ri ? { ...r, ...patch } : r)))
            const meta = REFERENCE_KINDS.find((k) => k.value === reference.kind)
            return (
              <div key={reference.id || ri} className="flex flex-wrap items-center gap-1.5">
                <Select
                  value={reference.kind}
                  onChange={(v) => setRef({ kind: v })}
                  options={REFERENCE_KINDS}
                  className="w-44"
                />
                {meta?.needsValue && (
                  <TextInput
                    type="number"
                    value={reference.value ?? ''}
                    onChange={(v) => setRef({ value: Number(v) })}
                    placeholder="value"
                    className="w-28"
                  />
                )}
                <TextInput
                  value={reference.label || ''}
                  onChange={(v) => setRef({ label: v })}
                  placeholder={meta?.label || 'Label'}
                  className="w-36"
                />
                <input
                  type="color"
                  value={reference.color || '#EF4444'}
                  onChange={(e) => setRef({ color: e.target.value })}
                  className="h-[30px] w-12 rounded-lg border border-slate-200"
                />
                <Toggle checked={reference.dashed !== false} onChange={(v) => setRef({ dashed: v })} label="dashed" />
                <button
                  onClick={() => setRefs(references.filter((_, i) => i !== ri))}
                  className="text-slate-300 hover:text-rose-500"
                >
                  <X size={13} />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* --- Reference bands ------------------------------------------ */}
      {/* "Between 80 and 120" is a different question from "at 100", and
          two lines make the reader do the shading in their head. */}
      <div className="mt-2 rounded-lg border border-slate-100 bg-white p-2">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[11px] font-medium text-slate-500">Shaded bands</p>
          <Btn className="!py-0.5" onClick={() => setBands([...bands, { ...DEFAULT_BAND, id: uid('bd') }])}>
            <Plus size={11} /> Add band
          </Btn>
        </div>

        {bands.length === 0 && (
          <p className="py-1 text-[10px] text-slate-400">
            None. A band says “this is the range we meant to be in”, which a line cannot.
          </p>
        )}

        <div className="space-y-1.5">
          {bands.map((band, bi) => {
            const setBand = (patch) => setBands(bands.map((b, i) => (i === bi ? { ...b, ...patch } : b)))
            const meta = BAND_KINDS.find((k) => k.value === band.kind)
            return (
              <div key={band.id || bi} className="flex flex-wrap items-center gap-1.5">
                <Select value={band.kind} onChange={(v) => setBand({ kind: v })} options={BAND_KINDS} className="w-52" />
                {meta?.needsBoth && (
                  <>
                    <TextInput
                      type="number"
                      value={band.from ?? ''}
                      onChange={(v) => setBand({ from: Number(v) })}
                      placeholder="from"
                      className="w-24"
                    />
                    <TextInput
                      type="number"
                      value={band.to ?? ''}
                      onChange={(v) => setBand({ to: Number(v) })}
                      placeholder="to"
                      className="w-24"
                    />
                  </>
                )}
                {meta?.needsValue && (
                  <TextInput
                    type="number"
                    value={band.value ?? ''}
                    onChange={(v) => setBand({ value: Number(v) })}
                    placeholder={meta.valueLabel || 'value'}
                    className="w-24"
                  />
                )}
                <TextInput
                  value={band.label || ''}
                  onChange={(v) => setBand({ label: v })}
                  placeholder={meta?.label || 'Label'}
                  className="w-32"
                />
                <input
                  type="color"
                  value={band.color || '#6366F1'}
                  onChange={(e) => setBand({ color: e.target.value })}
                  className="h-[30px] w-12 rounded-lg border border-slate-200"
                />
                <button
                  onClick={() => setBands(bands.filter((_, i) => i !== bi))}
                  className="text-slate-300 hover:text-rose-500"
                >
                  <X size={13} />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* --- Trend and running total ---------------------------------- */}
      {caps.trend ? (
        <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-slate-100 bg-white p-2">
          <Field label="Trend line" className="w-52" hint="Which way is this going, under the noise.">
            <Select value={widget.trend || ''} onChange={(v) => set({ trend: v })} options={TREND_KINDS} />
          </Field>
          {widget.trend === 'movingAvg' && (
            <Field label="Over how many" className="w-28">
              <TextInput
                type="number"
                value={widget.trendWindow ?? DEFAULT_TREND_WINDOW}
                onChange={(v) => set({ trendWindow: Math.max(2, Number(v) || DEFAULT_TREND_WINDOW) })}
              />
            </Field>
          )}
          {widget.trend && (
            <Field label="Colour" className="w-20">
              <input
                type="color"
                value={widget.trendColor || '#0F172A'}
                onChange={(e) => set({ trendColor: e.target.value })}
                className="h-[30px] w-full rounded-lg border border-slate-200"
              />
            </Field>
          )}
          <Field label="Running total" className="w-60" hint="Where the chart has got to, bar by bar.">
            <Select value={widget.cumulative || ''} onChange={(v) => set({ cumulative: v })} options={CUMULATIVE_MODES} />
          </Field>
          {widget.cumulative && (
            <Field label="Colour" className="w-20">
              <input
                type="color"
                value={widget.cumulativeColor || '#F59E0B'}
                onChange={(e) => set({ cumulativeColor: e.target.value })}
                className="h-[30px] w-full rounded-lg border border-slate-200"
              />
            </Field>
          )}
        </div>
      ) : (
        <p className="mt-2 text-[10px] text-slate-400">
          A trend line and a running total need a series to run along — this chart style has none.
        </p>
      )}
    </div>
  )
}

function ChartEditor({ widget, cols, set }) {
  const type = widget.chartType || 'bar'
  const caps = chartCaps(type)
  // Above the histogram's early return, so the hook count does not depend
  // on which chart style is selected.
  const [part, setPart] = useState('data')

  // A histogram bins ONE numeric column; it has no group-by and no
  // aggregation, so those fields are replaced rather than left to confuse.
  if (caps.binned) {
    return (
      <>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Field label="Chart type">
            <Select value={type} onChange={(v) => set({ chartType: v })} options={CHART_TYPES} />
          </Field>
          <Field label="Numeric column" hint="Rows without a number here are skipped.">
            <Select
              value={widget.column || ''}
              onChange={(v) => set({ column: v })}
              options={cols}
              placeholder="— pick a column —"
            />
          </Field>
          <Field label="Number of bins">
            <TextInput type="number" value={widget.bins ?? 12} onChange={(v) => set({ bins: Number(v) || 12 })} />
          </Field>
          <Field label="Height (px)">
            <TextInput type="number" value={widget.height || 260} onChange={(v) => set({ height: Number(v) || 260 })} />
          </Field>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Field label="Range from" hint="Blank reads it from the data.">
            <TextInput
              type="number"
              value={widget.binMin ?? ''}
              onChange={(v) => set({ binMin: v === '' ? null : Number(v) })}
              placeholder="auto"
            />
          </Field>
          <Field label="Range to" hint="Blank reads it from the data.">
            <TextInput
              type="number"
              value={widget.binMax ?? ''}
              onChange={(v) => set({ binMax: v === '' ? null : Number(v) })}
              placeholder="auto"
            />
          </Field>
          <Field label="Colour">
            <input
              type="color"
              value={widget.color || PALETTE[0]}
              onChange={(e) => set({ color: e.target.value })}
              className="h-[30px] w-full rounded-lg border border-slate-200"
            />
          </Field>
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          Clicking a bar filters the dashboard to that numeric <strong>range</strong> — “120–140” isn’t a value any row
          actually holds.
        </p>
        <ScrollEditor widget={widget} set={set} hasLegend={!!caps.legend} />

        <ChartAdvanced widget={widget} set={set} />
      </>
    )
  }

  return (
    <>
    <SectionTabs
      className="mb-2"
      active={part}
      onPick={setPart}
      sections={[
        { key: 'data', label: 'Data', hint: 'What it reads, groups by and counts' },
        { key: 'style', label: 'Style', hint: 'This chart style’s own options, and how it scrolls' },
        {
          key: 'advanced',
          label: 'Advanced',
          badge:
            (widget.references || []).length ||
            (widget.colorMode && widget.colorMode !== 'single') ||
            (widget.seriesColors || []).length > 0,
          hint: 'Colour rules, axis scaling and reference lines',
        },
      ]}
    />

    {part === 'data' && (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <Field label="Chart type">
        <Select value={type} onChange={(v) => set({ chartType: v })} options={CHART_TYPES} />
      </Field>
      <Field label="Group rows by">
        <Select value={widget.groupBy || ''} onChange={(v) => set({ groupBy: v })} options={cols} placeholder="— pick a column —" />
      </Field>
      <BucketPicker widget={widget} set={set} />
      {/* Levels to drill through: Model, then Variant, then Colour. A click
          goes one level down; the last filters the page. See
          lib/chartLevels.js. */}
      <div className="col-span-2 md:col-span-4">
        <p className="mb-1 text-[11px] font-medium text-slate-500">
          Drill into, on click{' '}
          <span className="font-normal text-slate-400">
            — in this order; each click on “{widget.groupBy || 'a bar'}” opens the next level, with a trail back up
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-1">
          {(widget.drillColumns || []).map((c, i) => (
            <span key={c} className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">
              {i + 1}. {c}
              <button
                onClick={() => set({ drillColumns: (widget.drillColumns || []).filter((x) => x !== c) })}
                className="text-indigo-400 hover:text-rose-500"
                title="Remove this level"
              >
                ×
              </button>
            </span>
          ))}
          <select
            value=""
            onChange={(e) => e.target.value && set({ drillColumns: [...(widget.drillColumns || []), e.target.value] })}
            className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px] text-slate-600"
          >
            <option value="">+ add a level…</option>
            {cols
              .filter((c) => c !== widget.groupBy && !(widget.drillColumns || []).includes(c))
              .map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
          </select>
          {(widget.drillColumns || []).length > 0 && (
            <label className="ml-2 inline-flex items-center gap-1 text-[11px] text-slate-500">
              <input
                type="checkbox"
                checked={!!widget.drillFiltersPage}
                onChange={(e) => set({ drillFiltersPage: e.target.checked })}
              />
              each step also filters the page
            </label>
          )}
        </div>
      </div>
      <Field label="Calculation">
        <Select value={widget.aggregation} onChange={(v) => set({ aggregation: v })} options={AGGREGATIONS} />
      </Field>
      <Field label="Value column">
        <Select
          value={widget.column || ''}
          onChange={(v) => set({ column: v })}
          options={cols}
          placeholder="— pick a column —"
          disabled={!aggNeedsColumn(widget.aggregation)}
        />
      </Field>
      <Field label="Max bars/slices" hint="0 = every category; the chart scrolls.">
        <TextInput type="number" value={widget.limit} onChange={(v) => set({ limit: Math.max(0, Number(v) || 0) })} />
      </Field>
      <SortFields widget={widget} cols={cols} set={set} className="" />
      <Field label="Height (px)">
        <TextInput type="number" value={widget.height || 260} onChange={(v) => set({ height: Number(v) || 260 })} />
      </Field>
      <Field label="Colour">
        <input
          type="color"
          value={widget.color || PALETTE[0]}
          onChange={(e) => set({ color: e.target.value })}
          className="h-[30px] w-full rounded-lg border border-slate-200"
        />
      </Field>
    </div>
    )}

    {/* --- Style-specific extras -------------------------------------- */}
    {part === 'style' && (
    <>
    {type === 'waterfall' && (
      <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2 md:grid-cols-4">
        <Field label="Rises">
          <input
            type="color"
            value={widget.bestColor || '#059669'}
            onChange={(e) => set({ bestColor: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
        <Field label="Falls">
          <input
            type="color"
            value={widget.worstColor || '#DC2626'}
            onChange={(e) => set({ worstColor: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
        <Field label="Total bar">
          <input
            type="color"
            value={widget.totalColor || '#334155'}
            onChange={(e) => set({ totalColor: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
        <div className="flex items-end pb-1.5">
          <Toggle
            checked={widget.showTotalBar !== false}
            onChange={(v) => set({ showTotalBar: v })}
            label="Closing total column"
          />
        </div>
      </div>
    )}

    {type === 'pareto' && (
      <div className="mt-2 flex flex-wrap items-end gap-3 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <Field label="Cumulative line" className="w-32">
          <input
            type="color"
            value={widget.lineColor || '#F59E0B'}
            onChange={(e) => set({ lineColor: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
        <div className="pb-1.5">
          <Toggle
            checked={widget.showPareto80 !== false}
            onChange={(v) => set({ showPareto80: v })}
            label="Mark the 80% line"
          />
        </div>
        <p className="max-w-sm pb-2 text-[10px] text-slate-400">
          Bars are always sorted highest-first here — a Pareto in any other order isn’t a Pareto.
        </p>
      </div>
    )}

    {isPieChart(type) && (
      <div className="mt-2 space-y-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Slice labels show" className="w-44">
            <Select
              value={widget.labelStyle || 'name_percent'}
              onChange={(v) => set({ labelStyle: v })}
              options={PIE_LABEL_STYLES}
            />
          </Field>
          <Field label="Label slices over" className="w-32" hint="% of the total.">
            <TextInput
              type="number"
              value={widget.pieLabelMinPercent ?? DEFAULT_PIE_OPTIONS.labelMinPercent}
              onChange={(v) => set({ pieLabelMinPercent: Number(v) || 0 })}
            />
          </Field>
          <div className="pb-1.5">
            <Toggle
              checked={widget.pieLegend !== false}
              onChange={(v) => set({ pieLegend: v })}
              label="Show the category list beside it"
            />
          </div>
          {widget.pieLegend !== false && (
            <>
              <Field label="Each row shows" className="w-44">
                <Select
                  value={widget.pieListStyle || 'name_value_percent'}
                  onChange={(v) => set({ pieListStyle: v })}
                  options={PIE_LIST_STYLES}
                />
              </Field>
              {/* Beside the circle is right for a tall card and wrong for a
                  wide, short one -- so it is a decision about the card, and
                  the admin is the one looking at the card. */}
              <Field label="And sits" className="w-44">
                <Select
                  value={widget.pieListPos || 'right'}
                  onChange={(v) => set({ pieListPos: v })}
                  options={PIE_LIST_POSITIONS}
                />
              </Field>
            </>
          )}
        </div>

        {(widget.chartType === 'pie3d' || widget.chartType === 'donut3d') && (
          <div className="flex flex-wrap items-end gap-3 border-t border-slate-200/70 pt-2">
            <Field label="Tilt" className="w-28" hint="1 is face-on; lower leans it away.">
              <TextInput
                type="number"
                step="0.05"
                value={widget.pie3dTilt ?? PIE3D_DEFAULTS.tilt}
                onChange={(v) => set({ pie3dTilt: Number(v) || PIE3D_DEFAULTS.tilt })}
              />
            </Field>
            <Field label="Thickness" className="w-28" hint="The side wall, in pixels.">
              <TextInput
                type="number"
                value={widget.pie3dDepth ?? PIE3D_DEFAULTS.depth}
                onChange={(v) => set({ pie3dDepth: Number(v) })}
              />
            </Field>
            {widget.chartType === 'donut3d' && (
              <Field label="Hole" className="w-28" hint="A share of the radius.">
                <TextInput
                  type="number"
                  step="0.05"
                  value={widget.pie3dHole ?? 0.5}
                  onChange={(v) => set({ pie3dHole: Number(v) })}
                />
              </Field>
            )}
            <p className="max-w-md text-[11px] leading-relaxed text-amber-700">
              Worth knowing: tilting a pie <strong>distorts its angles</strong> — a slice at the front covers more of
              the screen than the same slice behind it. Every slice is labelled with its percentage for that reason.
              Where the comparison matters more than the look, the flat pie is the honest one.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-3 border-t border-slate-200/70 pt-2">
          <div className="pb-1.5">
            <Select
              value={widget.pieOverflow === 'scroll' ? 'scroll' : 'rollup'}
              onChange={(v) => set({ pieOverflow: v })}
              options={[
                { value: 'rollup', label: 'Roll the tail into “Other”' },
                { value: 'scroll', label: 'List them all — scroll the pie through them' },
              ]}
            />
          </div>
          {widget.pieOverflow === 'scroll' && (
            <>
              <div className="pb-1.5">
                <Toggle
                  checked={widget.pieFillWindow !== false}
                  onChange={(v) => set({ pieFillWindow: v })}
                  label="Fill the circle with what is on screen"
                />
              </div>
              <Field label="A % means" className="w-52">
                <Select
                  value={widget.piePercentBase === 'shown' ? 'shown' : 'total'}
                  onChange={(v) => set({ piePercentBase: v })}
                  options={PIE_PERCENT_BASES}
                />
              </Field>
            </>
          )}
          {widget.pieOverflow !== 'scroll' && (
            <>
              <Field label="Slices to draw" className="w-32" hint="Including Other.">
                <TextInput
                  type="number"
                  value={widget.pieMaxSlices ?? DEFAULT_PIE_OPTIONS.maxSlices}
                  onChange={(v) => set({ pieMaxSlices: Number(v) || 0 })}
                />
              </Field>
              <Field label="Smallest slice" className="w-32" hint="% — under this goes to Other.">
                <TextInput
                  type="number"
                  value={widget.pieMinPercent ?? DEFAULT_PIE_OPTIONS.minPercent}
                  onChange={(v) => set({ pieMinPercent: Number(v) || 0 })}
                />
              </Field>
            </>
          )}
        </div>

        <p className="text-[10px] text-slate-400">
          {widget.pieOverflow !== 'scroll' ? (
            <>
              Everything past the cut is <strong>grouped</strong>, never dropped, so every percentage is a percentage
              of the real total. A pie that keeps its top 12 of 120 and throws the rest away is not a simpler chart —
              it is a wrong one, and nothing on screen says so.
            </>
          ) : (
            <>
              Every category is in the list, in order, with its own share — and the circle draws whichever are in
              view, so scrolling the list moves the pie through them. Everything outside the window is one grey
              wedge with its share on it, because a pie that quietly showed 6% of the data as a full circle would
              be confident, well drawn and wrong by a factor of sixteen.
            </>
          )}{' '}
          The list shows every slice with its value and share, and hovering either half highlights the other. A rose
          varies petal <strong>length</strong> instead of angle, which is easier to compare.
        </p>
      </div>
    )}

    <ScrollEditor
      widget={widget}
      set={set}
      horizontal={['hbar', 'arrowRow'].includes(type)}
      hasLegend={!!caps.legend}
    />
    </>
    )}

    {part === 'style' && !['waterfall', 'pareto'].includes(type) && !isPieChart(type) && (
      <p className="mt-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] text-slate-500">
        This style has no options of its own beyond the ones above — everything that shapes it lives under
        <strong> Data</strong> and <strong>Advanced</strong>.
      </p>
    )}

    {part === 'advanced' && <ChartAdvanced widget={widget} set={set} />}
    </>
  )
}

/**
 * Columns that pick from a list instead of being typed into.
 *
 * The list lives in another TAB, not in this editor: typing the salesmen in
 * here would mean maintaining the same list in two places, and the
 * spreadsheet is where the business already keeps it. Add a name to the
 * sheet and it is in the dropdown, with nobody touching the dashboard.
 */
/**
 * A 360° viewer: where its frames live, and how big it draws.
 *
 * The two key columns are the point of the whole thing. A model code
 * repeats across every colour it is sold in and a colour code repeats
 * across every model -- it takes the pair to name the vehicle a set of
 * photographs actually belongs to, which is exactly what a file called
 * `HDLHCDRSCFIBLK_005` is saying.
 */
/**
 * Which of THIS widget's columns hold the 360° viewer's key values.
 *
 * Shown on every widget on a page where a viewer is driving, because the
 * page cannot work it out: a tab calls the model "Model Name" here and
 * "Variant" there, and guessing wrong silently empties a card.
 *
 * A conditions cross-filter only touches the tabs it names -- that is the
 * filter engine's own rule, and it is what stops one drill emptying every
 * unrelated tab on the page. So a widget on another tab is reached by
 * naming its tab and its own column, which is what this collects.
 */
function MatchToSpin({ widget, driver, cols, set }) {
  const keys = keyColumnsOf(driver)
  const mine = matchColumnsOf(widget, driver)
  const on = mine.some(Boolean)

  const setAt = (i, value) => {
    const next = [...mine]
    next[i] = value
    set({ matchColumns: next })
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-2">
      <p className="text-[11px] font-medium text-amber-800">
        🏍️ Follow the 360° viewer
        {!on && <span className="ml-1 font-normal text-amber-700/70">— not following</span>}
      </p>
      <p className="mt-0.5 text-[11px] leading-snug text-amber-700/80">
        “{driver.title || '360° Viewer'}” is set to filter this page to the vehicle on screen.
        Say which of <strong>this widget’s own columns</strong> hold the same values and it will
        follow along; leave them blank and it ignores the viewer entirely.
      </p>

      <div className="mt-1.5 flex flex-wrap items-end gap-2">
        {keys.map((key, i) => (
          <Field key={key} label={`Where this tab keeps “${key}”`} className="w-52">
            <Select
              value={mine[i] || ''}
              onChange={(v) => setAt(i, v)}
              options={cols}
              placeholder="— ignore —"
            />
          </Field>
        ))}
        {on && (
          <Btn onClick={() => set({ matchColumns: [] })}>Stop following</Btn>
        )}
      </div>

      {on && mine.filter(Boolean).length < keys.length && (
        <p className="mt-1 text-[11px] leading-snug text-amber-700">
          Only {mine.filter(Boolean).length} of {keys.length} matched — this widget will narrow to
          every row sharing that one value. On the model alone, that is every colour of it.
        </p>
      )}
    </div>
  )
}

function SpinEditor({ widget, set, cols }) {
  const keys = widget.keyColumns || []
  const setKey = (i, value) => {
    const next = [...keys]
    next[i] = value
    set({ keyColumns: next.filter(Boolean).slice(0, 2) })
  }

  const px = (field, label, hint) => (
    <Field label={label} hint={hint} className="w-36">
      <TextInput
        type="number"
        value={widget[field] ?? DEFAULT_SPIN[field]}
        // `|| default` would turn a deliberate 0 back into the default,
        // and no padding is a perfectly reasonable thing to ask for.
        onChange={(v) => {
          const n = Number(v)
          set({ [field]: Number.isFinite(n) && v !== '' ? n : DEFAULT_SPIN[field] })
        }}
      />
    </Field>
  )

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-snug text-slate-400">
        Twelve photographs taken at even angles, dragged round with the pointer. Put them in
        one Drive folder named <code className="rounded bg-slate-100 px-1">…_001</code> to{' '}
        <code className="rounded bg-slate-100 px-1">…_012</code> — any number of frames works,
        the viewer counts them. Point it at a <strong>column of folder links</strong> and Next
        walks the rows one at a time. <strong>Share every folder with the service account</strong>{' '}
        the spreadsheets are shared with, or nothing will load.
      </p>

      {/* --- which vehicle ------------------------------------------- */}
      <div className="rounded-lg border border-slate-200 bg-white p-2">
        <p className="mb-1 text-[11px] font-medium text-slate-500">Which vehicle a row is</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Key column 1" hint="Model code" className="w-44">
            <Select value={keys[0] || ''} onChange={(v) => setKey(0, v)} options={cols} placeholder="— pick —" />
          </Field>
          <Field label="Key column 2" hint="Colour or variant code" className="w-44">
            <Select value={keys[1] || ''} onChange={(v) => setKey(1, v)} options={cols} placeholder="— pick —" />
          </Field>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Field
            label="…or just a name column"
            hint="Used when the key columns are blank"
            className="w-44"
          >
            <Select
              value={widget.labelColumn || ''}
              onChange={(v) => set({ labelColumn: v })}
              options={cols}
              placeholder="— none —"
            />
          </Field>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-slate-400">
          <strong>All of these are optional.</strong> The viewer walks the rows that have a
          folder link, whether or not it knows what to call them — these only decide the name
          shown above the Next button. Both key columns together are the most useful, because a
          model code repeats across every colour it is sold in and a colour code repeats across
          every model.
        </p>
      </div>

      {/* --- where the frames are ------------------------------------ */}
      <div className="rounded-lg border border-slate-200 bg-white p-2">
        <p className="mb-1 text-[11px] font-medium text-slate-500">Where the frames are</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="Folder id from this column"
            hint="One widget then serves every model in the table"
            className="w-56"
          >
            <Select
              value={widget.folderColumn || ''}
              onChange={(v) => set({ folderColumn: v })}
              options={cols}
              placeholder="— or type one below —"
            />
          </Field>
          <Field label="…or one fixed folder id" hint="For a viewer showing a single vehicle" className="flex-1">
            <TextInput
              value={widget.folderId || ''}
              onChange={(v) => set({ folderId: v })}
              placeholder="1AbC…"
            />
          </Field>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-slate-400">
          A column wins over a fixed id. Keeping the folder in the sheet means next year’s bike
          is a row somebody adds, not a dashboard somebody edits.
        </p>
      </div>

      {/* --- how big ------------------------------------------------- */}
      <div className="rounded-lg border border-slate-200 bg-white p-2">
        <p className="mb-1 text-[11px] font-medium text-slate-500">
          Size, in pixels ({MIN_SIZE}–{MAX_SIZE})
        </p>
        <div className="flex flex-wrap items-end gap-2">
          {px('imageWidth', 'Vehicle width')}
          {px('platformWidth', 'Platform width')}
          {px('platformDepth', 'Platform depth', 'How far above it you stand')}
          <Field label="Platform colour" className="w-32">
            <input
              type="color"
              value={widget.platformColor || DEFAULT_SPIN.platformColor}
              onChange={(e) => set({ platformColor: e.target.value })}
              className="h-8 w-full cursor-pointer rounded border border-slate-200"
            />
          </Field>
        </div>
      </div>

      {/* --- the image itself ---------------------------------------- */}
      <div className="rounded-lg border border-slate-200 bg-white p-2">
        <p className="mb-1 text-[11px] font-medium text-slate-500">The photographs</p>
        <div className="mb-1.5">
          <Toggle
            checked={widget.bare}
            onChange={(v) => set({ bare: v })}
            label="No card — stand it on the page itself"
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Stage behind it" hint="Product shots come on white" className="w-40">
            <Select
              value={widget.stageBg || 'transparent'}
              onChange={(v) => set({ stageBg: v })}
              options={[
                { value: 'transparent', label: 'Nothing (the page)' },
                { value: '#ffffff', label: 'White plate' },
                { value: '#f1f5f9', label: 'Light plate' },
                { value: '#0b0b0e', label: 'Black plate' },
              ]}
            />
          </Field>
          <Field label="Blend" hint="Only helps a photo with a flat background" className="w-36">
            <Select
              value={widget.blend || 'none'}
              onChange={(v) => set({ blend: v })}
              options={[
                { value: 'none', label: 'None' },
                { value: 'multiply', label: 'Drop white' },
                { value: 'screen', label: 'Drop black' },
              ]}
            />
          </Field>
          <Field label="Fit" className="w-32">
            <Select
              value={widget.fit || 'contain'}
              onChange={(v) => set({ fit: v })}
              options={[
                { value: 'contain', label: 'Whole vehicle' },
                { value: 'cover', label: 'Fill the card' },
              ]}
            />
          </Field>
          {px('padding', 'Padding')}
        </div>
        <p className="mt-1 text-[11px] leading-snug text-slate-400">
          Blending is not a substitute for a real cut-out: <strong>Drop white</strong> needs a
          light stage under it and <strong>Drop black</strong> a dark one, and either will eat
          part of a vehicle that happens to be the same colour. A transparent PNG beats both.
        </p>
      </div>

      {/* --- what it drives ------------------------------------------ */}
      <div className="rounded-lg border border-slate-200 bg-white p-2">
        <Toggle
          checked={widget.driveFilter}
          onChange={(v) => set({ driveFilter: v })}
          label="Filter the rest of the page to the vehicle on screen"
        />
        <p className="mt-1 text-[11px] leading-snug text-slate-400">
          Pressing Next then narrows every other widget on this page — KPI cards, tables,
          charts — to that row, matched on <strong>both key columns</strong>. On the model
          alone every colour of it would stay in the numbers.
          {!keys[0] && (
            <>
              {' '}
              <strong className="text-amber-700">Pick at least one key column above</strong>, or
              there is nothing to match on.
            </>
          )}
        </p>
      </div>

      {/* --- how it moves -------------------------------------------- */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
        <Toggle checked={widget.autoSpin} onChange={(v) => set({ autoSpin: v })} label="Turn by itself" />
        <Toggle checked={widget.reverse} onChange={(v) => set({ reverse: v })} label="Other way round" />
        <Toggle
          checked={widget.shadow !== false}
          onChange={(v) => set({ shadow: v })}
          label="Drop shadow"
        />
        <Toggle checked={widget.glide !== false} onChange={(v) => set({ glide: v })} label="Coast after a flick" />
        <Toggle checked={widget.zoom !== false} onChange={(v) => set({ zoom: v })} label="Zoom" />
        <Toggle
          checked={widget.fullscreen !== false}
          onChange={(v) => set({ fullscreen: v })}
          label="Fullscreen"
        />
        {widget.autoSpin && (
          <Field label="ms per frame" className="w-28">
            <TextInput
              type="number"
              value={widget.spinMs ?? DEFAULT_SPIN.spinMs}
              onChange={(v) => set({ spinMs: Number(v) || DEFAULT_SPIN.spinMs })}
            />
          </Field>
        )}
      </div>
    </div>
  )
}

function ChoiceEditor({ widget, set, cols }) {
  const { tabOptions, tabHeaders, labelFor } = useWorkspaceCtx()
  const list = widget.columnChoices || []
  const ops = listOps(list, (next) => set({ columnChoices: next }))

  // Only editable columns can use one, and saying which are editable here
  // saves an admin configuring a dropdown that will never appear.
  const editableOn = widget.editable

  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-snug text-slate-400">
        An editable cell is a free-text box, which is right for a note and wrong for a
        status: typed by hand, “Delivered”, “delivered” and “Deliverd” are three statuses,
        and every chart counting them says so. Point a column at a list on another tab and
        the cell becomes a dropdown of whatever that tab holds today.
      </p>

      {!editableOn && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-700">
          <strong>Inline editing is off for this table</strong>, so these dropdowns will not
          appear. Turn on “Allow inline editing” under Rows — and remember each person still
          needs the column granted to them under Users &amp; access.
        </p>
      )}

      {list.map((choice, i) => {
        const sourceColumns = tabHeaders?.[choice.tab] || []
        const problem = choiceProblem(choice, cols, sourceColumns)
        return (
          <div key={choice.id || i} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="This column" className="w-40">
                <Select
                  value={choice.column || ''}
                  onChange={(v) => ops.update(choice.id, { column: v })}
                  options={cols}
                  placeholder="— pick —"
                />
              </Field>
              <span className="pb-1.5 text-[11px] text-slate-400">picks from</span>
              <Field label="Tab" className="w-44">
                <Select
                  value={choice.tab || ''}
                  onChange={(v) => ops.update(choice.id, { tab: v, valueColumn: '' })}
                  options={tabOptions}
                  placeholder="— pick a tab —"
                />
              </Field>
              <Field label="Column" className="w-40">
                <Select
                  value={choice.valueColumn || ''}
                  onChange={(v) => ops.update(choice.id, { valueColumn: v })}
                  options={sourceColumns}
                  placeholder={choice.tab ? '— pick —' : '— tab first —'}
                />
              </Field>
              <div className="ml-auto pb-1">
                <RowControls
                  onUp={() => ops.move(i, -1)}
                  onDown={() => ops.move(i, 1)}
                  onDelete={() => ops.remove(choice.id)}
                  isFirst={i === 0}
                  isLast={i === list.length - 1}
                />
              </div>
            </div>

            {/* Said at the moment it is set up. A dropdown that turns out to
                be empty is otherwise discovered by whoever tries to use the
                table, which is a week later and somebody else. */}
            {problem ? (
              <p className="mt-1 text-[11px] text-rose-600">{problem}</p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-400">
                <strong className="text-slate-600">{choice.column}</strong> offers every value in{' '}
                <strong className="text-slate-600">{choice.valueColumn}</strong> on{' '}
                {labelFor(choice.tab)} — {(tabHeaders?.[choice.tab] || []).length > 0 ? 'live' : 'once that tab loads'}.
                A cell already holding something that list has lost keeps it, marked in amber.
              </p>
            )}
          </div>
        )
      })}

      {/* An id, because `listOps` keys by one -- and two dropdowns on the
          same column would otherwise edit each other. */}
      <Btn onClick={() => ops.add({ ...blankChoice(''), id: uid('cc') })}>+ Dropdown column</Btn>
    </div>
  )
}

/**
 * Fields that stop applying when a row changes state.
 *
 * The one editor in this panel that writes to the spreadsheet by itself, so
 * it says so, twice: once about needing inline editing at all (without it
 * nothing here can ever run) and once per rule about the per-user grant
 * (a rule naming a column this reader cannot write is skipped, not
 * attempted).
 *
 * The trigger and the target are deliberately different shapes -- one
 * dropdown against a grid of checkboxes -- because they are different
 * questions. "Which column changed" has one answer; "and what stops being
 * true" usually has three, and picking three from three dropdowns is three
 * times the clicking for the same sentence.
 */
function ClearEditor({ widget, set, cols }) {
  const { valuesFor } = useWorkspaceCtx()
  const list = widget.clearRules || []
  const ops = listOps(list, (next) => set({ clearRules: next }))

  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-snug text-slate-400">
        A job marked <em>Cancelled</em> still carries its delivery date, its finance company and
        the name of whoever was going to hand over the keys. None of it is true any more, and
        every one of those cells still counts in the charts and lands in Friday&rsquo;s export. Say
        it once here and those fields empty themselves on the row that changed &mdash; at the
        moment somebody changes it, never in a sweep over old rows.
      </p>

      {!widget.editable && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-700">
          <strong>Inline editing is off for this table</strong>, so nothing here can ever run: a rule
          fires on an edit and only on an edit. Turn on &ldquo;Allow inline editing&rdquo; under Rows.
        </p>
      )}

      {list.map((rule, i) => {
        const problem = ruleProblem(rule, cols)
        const targets = (rule.clear || []).filter(Boolean)
        return (
          <div key={rule.id || i} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap items-end gap-2">
              <span className="pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                when
              </span>
              <Field label="Column" className="w-44">
                <Select
                  value={rule.column || ''}
                  // A column cannot trigger a rule and be cleared by it, so
                  // becoming the trigger takes it off its own target list --
                  // rather than leaving it checked and quietly ignored.
                  onChange={(v) => ops.update(rule.id, { column: v, clear: targets.filter((c) => c !== v) })}
                  options={cols}
                  placeholder="— pick —"
                />
              </Field>
              <div className="flex flex-wrap items-center gap-1.5 pb-1.5">
                <OperatorValue
                  operator={rule.operator || 'equals'}
                  value={rule.value}
                  value2={rule.value2}
                  onChange={(patch) => ops.update(rule.id, patch)}
                  className="w-40"
                  // Everything that column has ever held, not just what the
                  // page is showing -- a rule about "Cancelled" is written
                  // before anything has been cancelled.
                  choices={valuesFor?.(widget.tab, rule.column)}
                  // For a formula rule: what the guided editor suggests and
                  // checks names against.
                  columns={cols}
                  valuesOf={(column) => valuesFor?.(widget.tab, column)}
                />
              </div>
              <div className="ml-auto pb-1">
                <RowControls
                  onUp={() => ops.move(i, -1)}
                  onDown={() => ops.move(i, 1)}
                  onDelete={() => ops.remove(rule.id)}
                  isFirst={i === 0}
                  isLast={i === list.length - 1}
                />
              </div>
            </div>

            <p className="mb-1 mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              then clear
            </p>
            <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-2 md:grid-cols-3">
              {cols
                .filter((col) => col !== rule.column)
                .map((col) => {
                  const on = targets.includes(col)
                  return (
                    <label key={col} className="flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          ops.update(rule.id, {
                            clear: on ? targets.filter((c) => c !== col) : [...targets, col],
                          })
                        }
                      />
                      <span className="truncate" title={col}>
                        {col}
                      </span>
                    </label>
                  )
                })}
            </div>

            {/* A status that erases itself. Deliberately a separate switch
                rather than a checkbox in the grid above: it is the one
                target that is not "another field", and every other rule in
                the app leaves the column it is triggered by alone. */}
            {rule.column && (
              <label className="mt-1.5 flex items-start gap-1.5 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={Boolean(rule.clearTrigger)}
                  onChange={(e) => ops.update(rule.id, { clearTrigger: e.target.checked })}
                />
                <span>
                  …and empty <strong>{rule.column}</strong> itself
                  <span className="block text-[10px] text-slate-400">
                    For a value that is an action rather than a state — “Return to PDI” resets the row and
                    puts the column back to blank, instead of staying on it.
                  </span>
                </span>
              </label>
            )}

            {problem ? (
              <p className="mt-1 text-[11px] text-rose-600">{problem}</p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-400">
                Changing <strong className="text-slate-600">{rule.column}</strong> so that it{' '}
                {operatorMeta(rule.operator).label.replace(/ \(.*\)$/, '')}{' '}
                {operatorMeta(rule.operator).arity >= 1 && (
                  <strong className="text-slate-600">{rule.value}</strong>
                )}{' '}
                empties{' '}
                <strong className="text-slate-600">
                  {[...targets, ...(rule.clearTrigger ? [rule.column] : [])].join(', ')}
                </strong>{' '}
                on that row. Only the fields that person is allowed to edit, and only the ones with
                something in them.
              </p>
            )}
          </div>
        )
      })}

      <Btn onClick={() => ops.add(newClearRule(uid('cr')))}>+ Clearing rule</Btn>
    </div>
  )
}

/**
 * What each column takes, and what counts as a sensible answer.
 *
 * Deliberately apart from Dropdowns, which answers a different question:
 * that one says WHICH VALUES a column may hold, from a list on another tab.
 * This says what KIND of thing it is and what shape it has to be in. A
 * column can want both -- a status from a list, a phone number that is a
 * phone number -- and folding them into one editor would mean the two had
 * to be configured together or not at all.
 */
function InputRulesEditor({ widget, set, cols }) {
  const list = widget[INPUT_RULES] || []
  const ops = listOps(list, (next) => set({ [INPUT_RULES]: next }))
  const named = list.map((r) => r.column).filter(Boolean)

  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-snug text-slate-400">
        Every editable cell is a text box until you say otherwise. That is right for a remark and
        wrong for everything else: a phone keypad never appears on a phone number, a date is typed in
        whichever order the typist happens to think in, and an amount with letters in it is counted
        by every chart that sums the column.
      </p>

      {!widget.editable && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-700">
          <strong>Inline editing is off for this table</strong>, so nothing here will appear. Turn on
          &ldquo;Allow inline editing&rdquo; under Rows.
        </p>
      )}

      {list.map((rule, i) => {
        const problem = inputRuleProblem(rule, cols)
        // Two rules on one column is two answers to one question, and which
        // wins is whichever happened to be added first.
        const clash = rule.column && named.filter((c) => c === rule.column).length > 1
        const type = rule.type || 'text'
        return (
          <div key={rule.id || i} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Column" className="w-44">
                <Select
                  value={rule.column || ''}
                  onChange={(v) => ops.update(rule.id, { column: v })}
                  options={cols}
                  placeholder="— pick —"
                />
              </Field>
              <Field label="Takes" className="w-40" hint={INPUT_TYPES.find((t) => t.value === type)?.hint}>
                <Select
                  value={type}
                  // The conditions belong to the TYPE, so changing it drops
                  // the ones that no longer mean anything rather than
                  // leaving a minimum length sitting on a date.
                  onChange={(v) => ops.update(rule.id, { ...newInputRule(rule.id), column: rule.column, type: v })}
                  options={INPUT_TYPES}
                />
              </Field>
              <div className="ml-auto pb-1">
                <RowControls
                  onUp={() => ops.move(i, -1)}
                  onDown={() => ops.move(i, 1)}
                  onDelete={() => ops.remove(rule.id)}
                  isFirst={i === 0}
                  isLast={i === list.length - 1}
                />
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-1.5">
              {type === 'number' && (
                <>
                  <Field label="At least" className="w-28">
                    <TextInput type="number" value={rule.min ?? ''} onChange={(v) => ops.update(rule.id, { min: v })} />
                  </Field>
                  <Field label="At most" className="w-28">
                    <TextInput type="number" value={rule.max ?? ''} onChange={(v) => ops.update(rule.id, { max: v })} />
                  </Field>
                  <div className="pb-1.5">
                    <Toggle
                      checked={Boolean(rule.integer)}
                      onChange={(v) => ops.update(rule.id, { integer: v })}
                      label="Whole numbers only"
                    />
                  </div>
                </>
              )}

              {type === 'date' && (
                <>
                  <Field label="Not before" className="w-36">
                    <TextInput type="date" value={rule.min ?? ''} onChange={(v) => ops.update(rule.id, { min: v })} />
                  </Field>
                  <Field label="Not after" className="w-36">
                    <TextInput type="date" value={rule.max ?? ''} onChange={(v) => ops.update(rule.id, { max: v })} />
                  </Field>
                  <div className="flex flex-wrap gap-3 pb-1.5">
                    <Toggle
                      checked={Boolean(rule.noPast)}
                      onChange={(v) => ops.update(rule.id, { noPast: v })}
                      label="Not in the past"
                    />
                    <Toggle
                      checked={Boolean(rule.noFuture)}
                      onChange={(v) => ops.update(rule.id, { noFuture: v })}
                      label="Not in the future"
                    />
                  </div>
                </>
              )}

              {type === 'phone' && (
                <>
                  <Field label="At least (digits)" className="w-32" hint="7 unless you say otherwise">
                    <TextInput
                      type="number"
                      value={rule.minDigits ?? ''}
                      onChange={(v) => ops.update(rule.id, { minDigits: v })}
                    />
                  </Field>
                  <Field label="At most (digits)" className="w-32">
                    <TextInput
                      type="number"
                      value={rule.maxDigits ?? ''}
                      onChange={(v) => ops.update(rule.id, { maxDigits: v })}
                    />
                  </Field>
                </>
              )}

              {['text', 'textarea', 'email', 'url', 'time'].includes(type) && (
                <>
                  <Field label="At least (characters)" className="w-36">
                    <TextInput
                      type="number"
                      value={rule.minLength ?? ''}
                      onChange={(v) => ops.update(rule.id, { minLength: v })}
                    />
                  </Field>
                  <Field label="At most (characters)" className="w-36">
                    <TextInput
                      type="number"
                      value={rule.maxLength ?? ''}
                      onChange={(v) => ops.update(rule.id, { maxLength: v })}
                    />
                  </Field>
                </>
              )}

              {['text', 'textarea'].includes(type) && (
                <>
                  <Field label="Pattern" className="w-44" hint="A regular expression — optional">
                    <TextInput
                      value={rule.pattern ?? ''}
                      onChange={(v) => ops.update(rule.id, { pattern: v })}
                      placeholder="^[A-Z]{2}[0-9]{4}$"
                    />
                  </Field>
                  {rule.pattern && (
                    <Field label="Say instead" className="w-52" hint="What to tell somebody who does not match it">
                      <TextInput
                        value={rule.patternNote ?? ''}
                        onChange={(v) => ops.update(rule.id, { patternNote: v })}
                        placeholder="is not in the right format"
                      />
                    </Field>
                  )}
                </>
              )}
            </div>

            {problem || clash ? (
              <p className="mt-1 text-[11px] text-rose-600">
                {problem || `Two rules name “${rule.column}” — only the first one runs.`}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-400">{describeRule(rule)}</p>
            )}
          </div>
        )
      })}

      <Btn onClick={() => ops.add(newInputRule(uid('ir')))}>+ Field rule</Btn>
    </div>
  )
}

/**
 * Which arrangement the table opens in, and what a card looks like.
 *
 * Only the DEFAULT is set here: whichever is chosen, a reader can switch
 * between the two on the table itself. They are two arrangements of the
 * identical rows -- same filters, same sort, same paging, same selection
 * -- so which one is on screen is a preference about reading rather than a
 * decision about the data, and preferences belong to whoever is reading.
 */
function ViewEditor({ widget, cols, set }) {
  const on = cardViewEnabled(widget)
  const mode = viewModeOf(widget)
  const title = cardTitleColumn(widget, cols)

  return (
    <div className="space-y-2">
      {/* Off until somebody turns it on. Cards want a heading worth
          reading and a handful of fields worth stacking; a forty-column
          register turned into cards is forty postage stamps saying "and 32
          more". So it is a decision about a particular table rather than
          something every table grows. */}
      <div>
        <Toggle
          checked={on}
          onChange={(v) => set({ cardView: v })}
          label="Offer a card view of these rows"
        />
        <p className="ml-5 text-[10px] leading-snug text-slate-400">
          Adds a table / cards switch to this table. Same rows, same filters, same sort, same selection — a
          different arrangement of them.
        </p>
      </div>

      {!on ? null : (
      <>
      <Field
        label="Opens as"
        className="w-56"
        hint={VIEW_MODES.find((v) => v.value === mode)?.hint}
      >
        <Select value={mode} onChange={(v) => set({ viewMode: v })} options={VIEW_MODES} />
      </Field>

      <p className="text-[10px] leading-snug text-slate-400">
        Only which one it OPENS in — whoever is reading can switch between the two whenever they like. A grid
        compares forty records on one number, a card reads one record whole, and which of those somebody needs
        changes hour to hour.
      </p>

      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2 md:grid-cols-3">
        <Field label="Card heading" hint="The value that names each card.">
          <Select
            value={widget.cardTitle || ''}
            onChange={(v) => set({ cardTitle: v })}
            options={cols}
            placeholder={`— ${title || 'first column'} —`}
          />
        </Field>

        <Field label="Second line" hint="Who, under the what.">
          <Select
            value={widget.cardSubtitle ?? ''}
            onChange={(v) => set({ cardSubtitle: v })}
            options={cols}
            placeholder="— the next column —"
          />
        </Field>

        <Field label="Card size" hint="Width and least height.">
          <Select
            value={widget.cardSize || 'md'}
            onChange={(v) => set({ cardSize: v })}
            options={CARD_SIZES}
          />
        </Field>
      </div>

      <p className="text-[10px] leading-snug text-slate-400">
        The colours look after themselves — twelve of them, cycled so no card matches the one beside it or the one
        under it. Nothing to set up and nothing to keep in step. Cards show the columns you chose under{' '}
        <strong>Columns</strong>, in that order, and say how many they are holding back; clicking one opens the
        whole record.
      </p>
      </>
      )}
    </div>
  )
}

/**
 * Where a table may send rows, and how the columns line up.
 *
 * A destination used to be a tick against a tab name, and the columns were
 * matched by name at write time. That works exactly when the two tabs were
 * built by the same person on the same day. Everywhere else the quotation
 * sheet says "Quotation No" and the booking sheet says "Booking Ref", and
 * matching by name carried four columns out of eleven and dropped the rest
 * without saying so.
 *
 * So a destination is a ROUTE: a tab, plus the pairs. Left empty it still
 * matches by name -- which keeps every route configured before this
 * behaving exactly as it did, and keeps two tabs that already agree from
 * needing any setup at all.
 *
 * "Match by name" fills the pairs in from the names the two tabs share, so
 * the common case is one press and then a few corrections rather than
 * eleven dropdowns.
 */
function RoutesEditor({ widget, set, choices, labelFor, sourceHeaders, headersFor }) {
  const routes = copyRoutesOf(widget)
  const [picking, setPicking] = useState('')
  const [open, setOpen] = useState('')

  const write = (next) => set({ copyTargets: next })
  const patch = (ref, pairs) => write(routes.map((r) => (r.ref === ref ? { ...r, pairs } : r)))

  // Only tabs that are not already destinations. A tab listed twice would
  // be two routes to one place, and which mapping applied would be
  // whichever came first in an array nobody can see.
  const available = choices.filter((ref) => !routes.some((r) => r.ref === ref))

  function addTarget() {
    if (!picking) return
    write([...routes, { ref: picking, pairs: [] }])
    // Opened straight away: adding a destination and mapping its columns is
    // one job, and a route that closes itself the moment it exists asks the
    // admin to find it again before they can finish.
    setOpen(picking)
    setPicking('')
  }

  return (
    <div className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      <p className="text-[11px] font-medium text-slate-500">
        Tabs rows may be sent to <span className="font-normal text-slate-400">({routes.length} set up)</span>
      </p>

      {/* --- pick a destination ------------------------------------------ */}
      {choices.length === 0 ? (
        <p className="py-2 text-center text-[11px] text-slate-300">
          This page draws on only one tab, so there is nowhere to send rows.
        </p>
      ) : (
        <div className="flex items-center gap-1.5">
          <Select
            value={picking}
            onChange={setPicking}
            options={available.map((ref) => ({ value: ref, label: labelFor ? labelFor(ref) : ref }))}
            placeholder={available.length ? '— pick a tab —' : 'every tab is already a destination'}
            disabled={available.length === 0}
            className="flex-1"
          />
          <Btn variant="accent" onClick={addTarget} disabled={!picking}>
            <Plus size={12} /> Add
          </Btn>
        </div>
      )}

      {/* --- the routes, each with its own column mapping ---------------- */}
      {routes.map((route) => {
        const targetHeaders = headersFor(route.ref)
        const resolved = resolvePairs(route.pairs, sourceHeaders, targetHeaders)
        const expanded = open === route.ref
        return (
          <div key={route.ref} className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-1.5 px-2 py-1.5">
              <ArrowRight size={11} className="shrink-0 text-slate-300" />
              <span className="min-w-0 flex-1 truncate text-[11px] font-medium" title={route.ref}>
                {labelFor ? labelFor(route.ref) : route.ref}
              </span>
              <span className="shrink-0 text-[10px] text-slate-400">
                {mappedCount(route.pairs) > 0 ? `${resolved.pairs.length} columns` : 'matched by name'}
              </span>
              <button
                onClick={() => setOpen(expanded ? '' : route.ref)}
                className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-indigo-600 hover:bg-indigo-50"
              >
                {expanded ? 'Hide' : 'Columns'}
              </button>
              <button
                onClick={() => {
                  write(routes.filter((r) => r.ref !== route.ref))
                  if (expanded) setOpen('')
                }}
                className="shrink-0 rounded p-0.5 text-slate-300 hover:text-rose-500"
                aria-label="Remove this destination"
                title="Remove this destination"
              >
                <X size={12} />
              </button>
            </div>

            {expanded && (
              <PairsEditor
                pairs={route.pairs}
                sourceHeaders={sourceHeaders}
                targetHeaders={targetHeaders}
                sourceLabel={labelFor ? labelFor(widget.tab) : widget.tab}
                targetLabel={labelFor ? labelFor(route.ref) : route.ref}
                note={routeNote(resolved, { known: targetHeaders.length > 0 })}
                onChange={(pairs) => patch(route.ref, pairs)}
              />
            )}
          </div>
        )
      })}

      <p className="text-[10px] leading-snug text-slate-400">
        Map no columns and they are matched <strong>by name</strong>. Map them and only those pairs travel. The
        mapping is <strong>yours alone</strong> — whoever sends the rows sees it and cannot change it, and the
        server reads it from here rather than from their browser. Moving also needs Delete granted on this tab,
        since that is the half it performs.
      </p>
    </div>
  )
}

/**
 * The column pairs of one route, read as the destination reads them.
 *
 * DESTINATION ON THE LEFT, source on the right: "Booking Ref is filled from
 * Quotation No". That is the direction the question is actually asked in --
 * somebody setting this up is working down the target's columns deciding
 * what goes in each, not down the source's wondering where each ends up.
 * It is also the only orientation in which the left-hand column is a fixed
 * list you can work through and tick off.
 *
 * The stored shape is unchanged (`from` is the source, `to` the target);
 * only the reading order is flipped, because the model is about where a
 * value travels and the form is about what fills a field.
 */
function PairsEditor({ pairs, sourceHeaders, targetHeaders, sourceLabel, targetLabel, note, onChange }) {
  const known = targetHeaders.length > 0

  const setPair = (i, next) => onChange(pairs.map((p, index) => (index === i ? { ...p, ...next } : p)))

  /** The names the two tabs already share, as a starting point. */
  function matchByName() {
    const there = new Set(targetHeaders)
    onChange(sourceHeaders.filter((c) => there.has(c)).map((c) => ({ from: c, to: c })))
  }

  return (
    <div className="space-y-1 border-t border-slate-100 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-slate-400">Columns</span>
        <div className="flex shrink-0 gap-2 text-[10px]">
          <button onClick={matchByName} className="text-indigo-600 underline disabled:text-slate-300" disabled={!known}>
            Match by name
          </button>
          {pairs.length > 0 && (
            <button onClick={() => onChange([])} className="text-slate-400 underline">
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Which side is which, said once, above the rows. Two dropdowns of
          column names look identical and are not interchangeable. */}
      {pairs.length > 0 && (
        <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-300">
          <span className="min-w-0 flex-1 truncate" title={targetLabel}>
            {targetLabel} — column to fill
          </span>
          <span className="w-3 shrink-0" />
          <span className="min-w-0 flex-1 truncate" title={sourceLabel}>
            {sourceLabel} — value taken from
          </span>
          <span className="w-4 shrink-0" />
        </div>
      )}

      {pairs.map((pair, i) => (
        <div key={i} className="flex items-center gap-1">
          <PairColumn
            value={pair.to}
            options={targetHeaders}
            free={!known}
            onChange={(v) => setPair(i, { to: v })}
          />
          <span className="w-3 shrink-0 text-center text-[10px] text-slate-300">←</span>
          <PairColumn value={pair.from} options={sourceHeaders} onChange={(v) => setPair(i, { from: v })} />
          <button
            onClick={() => onChange(pairs.filter((_, index) => index !== i))}
            className="w-4 shrink-0 rounded text-slate-300 hover:text-rose-500"
            aria-label="Remove this pair"
          >
            ×
          </button>
        </div>
      ))}

      <button
        onClick={() => onChange([...pairs, blankPair()])}
        className="flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-indigo-600 hover:bg-indigo-50"
      >
        <Plus size={10} /> Add column
      </button>

      <p className="text-[10px] text-slate-400">
        {mappedCount(pairs) === 0 ? 'No columns mapped — they are matched by name.' : note}
      </p>
    </div>
  )
}

function PairColumn({ value, options, onChange, free = false }) {
  if (free) {
    return (
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="type a column name"
        className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-[11px]"
      />
    )
  }
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px]"
    >
      <option value="">— column —</option>
      {/* A column the sheet no longer has stays visible, or the row would
          silently repoint itself at whatever happens to be first. */}
      {value && !options.includes(value) && <option value={value}>{value} (missing)</option>}
      {options.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  )
}

/**
 * Whole-row operations, per table.
 *
 * Two switches govern each of them and they belong to different people. An
 * admin says whether this TABLE offers the action at all; the Users tab
 * says whether a given reader holds the right on that tab. Both, always --
 * a table with Delete switched on is not a table anybody can delete from,
 * and a reader granted Delete cannot use it on a table that does not offer
 * it. Admins are the exception, as they are everywhere: they hold every
 * grant, so for them the switch here is the whole answer.
 *
 * Said explicitly under the switches, because the failure it prevents is an
 * admin turning Delete on, seeing nothing appear for the person who asked
 * for it, and concluding it does not work.
 */
function RowActionsEditor({ widget, set, tabOptions, labelFor, tabHeaders }) {
  const sourceHeaders = tabHeaders?.[widget.tab] || []
  const headersFor = (ref) => tabHeaders?.[ref] || []
  // `tabOptions` is [{ value, label }] for a <Select>, not a list of refs
  // -- reading it as refs put "[object Object]" in every row of the
  // destination list and made none of them tickable.
  //
  // A table cannot send rows to the tab it is already on: that is not a
  // copy, it is two of the same record.
  const choices = (tabOptions || [])
    .map((option) => (typeof option === 'string' ? option : option?.value))
    .filter((ref) => ref && ref !== widget.tab)

  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-snug text-slate-400">
        A cell edit changes a value; these change which records exist. They are switched on per table and granted
        per person, and one of them cannot be undone — so each is off until somebody turns it on deliberately.
      </p>

      <div className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        {ROW_OP_SWITCHES.map((action) => (
          <div key={action.key}>
            <Toggle
              checked={Boolean(widget[action.key])}
              onChange={(v) => set({ [action.key]: v })}
              label={action.label}
            />
            <p className="ml-5 text-[10px] leading-snug text-slate-400">{action.hint}</p>
          </div>
        ))}
      </div>

      {/* How much one press may do. Only once something is switched on:
          a cap on nothing is a number nobody can act on.

          It belongs per TABLE because the right answer is not the same
          twice -- a master register wants ten, so a slip with select-all
          cannot take the month out, and a staging tab emptied every
          Friday wants five hundred, where a cap of two hundred just means
          doing it three times and losing count. */}
      {offersRowOps(widget) && (
        <div className="flex flex-wrap items-end gap-3">
          <Field
            label="Most rows in one action"
            className="w-40"
            hint={`Blank for ${MAX_ROWS_PER_OP}. ${ROW_LIMIT_CEILING} is the ceiling.`}
          >
            <TextInput
              type="number"
              value={widget[ROW_LIMIT] ?? ''}
              onChange={(v) => set({ [ROW_LIMIT]: v === '' ? null : Number(v) })}
              placeholder={String(MAX_ROWS_PER_OP)}
            />
          </Field>
          <p className="pb-1.5 text-[10px] leading-snug text-slate-400">
            The reader is told before they press, and the server refuses anything past it — so this is a limit
            rather than a warning. Above {ROW_LIMIT_CEILING} the request itself becomes the risk: a move is two
            reads, an append and a delete, and one that runs out of time half way through has landed rows on the
            other tab and taken none off this one.
          </p>
        </div>
      )}

      {/* Said only next to the field that sets it. A number the model
          clamped is a disagreement between the form and what will
          actually happen, and the one place it has to be visible is where
          somebody is looking at what they typed. */}
      {offersRowOps(widget) && rowLimitOf(widget) !== Number(widget[ROW_LIMIT] ?? MAX_ROWS_PER_OP) && (
        <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-[10px] leading-snug text-amber-700">
          Saved as {widget[ROW_LIMIT]}, applied as {rowLimitOf(widget)}.
        </p>
      )}

      {/* Only once there is something to send -- copy and move share one
          list of destinations, because they differ in what happens HERE
          rather than in where the rows go. */}
      {sendsRows(widget) && (
        <RoutesEditor
          widget={widget}
          set={set}
          choices={choices}
          labelFor={labelFor}
          sourceHeaders={sourceHeaders}
          headersFor={headersFor}
        />
      )}

      <p className="rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] leading-snug text-slate-500">
        These switches only make an action possible in principle; each still needs a per-user grant in the{' '}
        <strong>Users</strong> tab. <em>Delete rows</em> is granted on <strong>this</strong> tab — and{' '}
        <em>Receive rows</em> on the <strong>destination</strong>, because that is where copied rows land.{' '}
        <em>Clear rows</em> has no grant of its own: it empties cells, so it follows the{' '}
        <strong>editable columns</strong> this person already holds here, and never a column marked below as one
        a record must always have. Admins can always do all of it.
      </p>

      {/* Said next to the switch rather than in the paragraph above,
          because the thing an admin needs to know about clearing is not
          that it is dangerous -- it is what it will and will not touch on
          a reader who holds three columns of eleven. */}
      {widget.canClearRows && (
        <p className="rounded-lg border border-amber-100 bg-amber-50/60 px-2 py-1.5 text-[10px] leading-snug text-amber-700">
          Clearing empties the cells and leaves the rows where they are — their position, formatting and dropdowns
          are kept, so anything pointing at those rows still points at them. Each person empties only the columns
          they may edit, which is shown to them before it runs, and it cannot be undone.
        </p>
      )}

      {widget.canDeleteRows && (
        <p className="rounded-lg border border-rose-100 bg-rose-50/60 px-2 py-1.5 text-[10px] leading-snug text-rose-700">
          Deleting removes rows from the spreadsheet itself and cannot be undone. The reader is shown the records
          first and has to confirm, and the server refuses the whole operation if any of them has changed since the
          page was loaded — but there is no way back once it runs.
        </p>
      )}
    </div>
  )
}

function TableEditor({ widget, cols, set }) {
  const { tabOptions, labelFor, tabHeaders, sources } = useWorkspaceCtx()
  // The tab's calculated columns: one added after the columns were ticked
  // shows until somebody decides about it -- see lib/tableColumns.js.
  const calculated = useMemo(() => {
    const { sourceId, tab } = parseRef(widget.tab)
    const source = (sources || []).find((s) => s.id === sourceId)
    return computedFor(source, tab).map((d) => d.name)
  }, [sources, widget.tab])
  const selected = shownTableColumns(widget, cols, calculated)
  const [part, setPart] = useState('rows')
  // Every change records what was on offer, so a calculated column left
  // unticked stays hidden rather than coming back as "new".
  const choose = (next) => set(chooseTableColumns(next, cols))
  function toggle(col) {
    const next = selected.includes(col) ? selected.filter((c) => c !== col) : [...selected, col]
    choose(next)
  }

  return (
    <div className="space-y-2">
      <SectionTabs
        active={part}
        onPick={setPart}
        sections={[
          { key: 'rows', label: 'Rows', hint: 'Paging, height, sorting and inline editing' },
          {
            key: 'view',
            label: 'View',
            badge: cardViewEnabled(widget),
            hint: 'Rows and columns, or a card per record',
          },
          {
            key: 'actions',
            label: 'Actions',
            badge: ROW_OP_SWITCHES.filter((a) => widget[a.key]).length,
            hint: 'Adding, duplicating, deleting and sending rows to another tab',
          },
          { key: 'columns', label: 'Columns', badge: selected.length, hint: 'Which ones, and in what order' },
          { key: 'detail', label: 'Detail', badge: Boolean(widget.rowDetail), hint: 'The panel a clicked row opens' },
          {
            key: 'remarks',
            label: 'Remarks',
            badge: Boolean(widget.rowNotes),
            hint: 'A shared note on each row',
          },
          {
            key: 'sharing',
            label: 'Sharing',
            badge: widget[ROW_SHARE] ? shareColumnsOf(widget).length : 0,
            hint: 'Sending a row to somebody in Messages, and which columns go with it',
          },
          {
            key: 'choices',
            label: 'Dropdowns',
            badge: (widget.columnChoices || []).length,
            hint: 'Editable columns that pick from a list on another tab',
          },
          {
            key: 'files',
            label: 'Files',
            badge: (widget.downloadButtons ? 1 : 0) + mediaColumnsOf(widget).length,
            hint: 'Showing and downloading what is behind a link column',
          },
          {
            key: 'pills',
            label: 'Pills',
            badge: (widget.badgeColumns || []).length,
            hint: 'Columns shown as coloured pills',
          },
          {
            key: 'fields',
            label: 'Fields',
            badge: inputRulesOf(widget).length,
            hint: 'What each column takes — a number, a date, a phone — and what counts as valid',
          },
          {
            key: 'clearing',
            label: 'Clearing',
            badge: (widget.clearRules || []).length,
            hint: 'Fields that empty themselves when a status changes',
          },
        ]}
      />

      {part === 'rows' && (
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Rows per page" className="w-32">
          <TextInput type="number" value={widget.pageSize || 25} onChange={(v) => set({ pageSize: Number(v) || 25 })} />
        </Field>
        <Field
          label="Card height"
          className="w-44"
          hint={
            (widget.heightMode || 'fixed') === 'auto'
              ? 'Grows to fit the rows — no scrollbar inside the card.'
              : (widget.heightMode || 'fixed') === 'full'
                ? 'Fills the screen; the grid scrolls inside it.'
                : 'A set height; the grid scrolls inside it.'
          }
        >
          <Select
            value={widget.heightMode || 'fixed'}
            onChange={(v) => set({ heightMode: v })}
            options={[
              { value: 'fixed', label: 'Fixed height' },
              { value: 'auto', label: 'Fit the table' },
              { value: 'full', label: 'Full screen height' },
            ]}
          />
        </Field>
        {(widget.heightMode || 'fixed') === 'fixed' && (
          <Field label="Height (px)" className="w-28">
            <TextInput type="number" value={widget.height || 560} onChange={(v) => set({ height: Number(v) || 560 })} />
          </Field>
        )}
        <Field label="Sort by" className="w-32">
          <Select
            value={widget.sortBy || ''}
            onChange={(v) => set({ sortBy: v })}
            options={cols}
            placeholder="— none —"
          />
        </Field>
        <Field label="Direction" className="w-28">
          <Select
            value={widget.sortDir || 'asc'}
            onChange={(v) => set({ sortDir: v })}
            options={[
              { value: 'asc', label: 'Ascending' },
              { value: 'desc', label: 'Descending' },
            ]}
          />
        </Field>
        <div className="pb-1.5">
          <Toggle
            checked={widget.editable}
            onChange={(v) => set({ editable: v })}
            label="Allow inline editing (writes back to Google Sheets)"
          />
        </div>
        {/* A line under the table that adds it all up -- every row the
            filters left, not only the page on screen. See lib/tableTotals.js. */}
        <div className="pb-1.5">
          <Toggle
            checked={!!widget.totalsRow}
            onChange={(v) => set({ totalsRow: v })}
            label="Totals row (sums the number columns)"
          />
        </div>
      </div>
      )}
      {widget.totalsRow && (
        <details className="mt-1 rounded-lg border border-slate-100 bg-slate-50/50 px-2 py-1">
          <summary className="cursor-pointer text-[11px] text-slate-500">
            What each column shows in the totals row — automatic sums the columns holding amounts, and skips codes
            like IDs, phone numbers and VINs
          </summary>
          <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {(widget.columns?.length ? widget.columns : cols).map((col) => (
              <label key={col} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <span className="min-w-0 flex-1 truncate" title={col}>
                  {col}
                </span>
                <select
                  value={widget.columnTotals?.[col] || 'auto'}
                  onChange={(e) => {
                    const next = { ...(widget.columnTotals || {}) }
                    if (e.target.value === 'auto') delete next[col]
                    else next[col] = e.target.value
                    set({ columnTotals: next })
                  }}
                  className="w-28 rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px]"
                >
                  {TOTAL_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </details>
      )}

      {part === 'view' && <ViewEditor widget={widget} cols={cols} set={set} />}

      {part === 'actions' && (
        <RowActionsEditor
          widget={widget}
          set={set}
          tabOptions={tabOptions}
          labelFor={labelFor}
          tabHeaders={tabHeaders}
        />
      )}

      {part === 'columns' && (
      <div>
        <div className="mb-1 flex items-center gap-3">
          <span className="text-[11px] font-medium text-slate-500">
            Visible columns ({selected.length} of {cols.length})
          </span>
          <button className="text-[11px] text-indigo-600 underline" onClick={() => choose(cols)}>
            All
          </button>
          <button className="text-[11px] text-slate-400 underline" onClick={() => choose([])}>
            None
          </button>
          <button
            className="text-[11px] text-slate-400 underline"
            onClick={() => choose(cols.filter((c) => !looksLikeDateColumn(c)))}
            title="Hide every column that looks like a date"
          >
            Hide dates
          </button>
        </div>
        <div className="grid max-h-52 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-2 md:grid-cols-3">
          {cols.map((col) => (
            <label key={col} className="flex items-center gap-1.5 text-[11px]">
              <input type="checkbox" checked={selected.includes(col)} onChange={() => toggle(col)} />
              <span className="truncate" title={col}>
                {col}
              </span>
            </label>
          ))}
          {cols.length === 0 && <p className="col-span-3 py-2 text-center text-[11px] text-slate-300">No columns known yet</p>}
        </div>

        <ColumnOrderEditor columns={selected} allColumns={cols} onChange={choose} />
      </div>
      )}

      {/* The grant note belongs with the switch that raises the question,
          and the switch is under Rows. */}
      {part === 'rows' && widget.editable && (
        <p className="rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] text-slate-500">
          Editing still requires a per-user grant in the Users tab — this switch only makes the table editable in
          principle. Admins can always edit.
        </p>
      )}

      {/* --- Fields that cannot be left empty --------------------------- */}
      {part === 'rows' && widget.editable && (
        <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
          <p className="mb-1 text-[11px] font-medium text-slate-500">
            Required <span className="font-normal text-slate-400">(cannot be left empty)</span>
          </p>
          <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-3">
            {cols.map((col) => {
              const on = requiredColumnsOf(widget).includes(col)
              return (
                <label key={col} className="flex items-center gap-1.5 text-[11px]">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      const current = requiredColumnsOf(widget)
                      set({
                        [REQUIRED_COLUMNS]: on ? current.filter((c) => c !== col) : [...current, col],
                      })
                    }}
                  />
                  <span className="truncate" title={col}>
                    {col}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="mt-1 text-[10px] text-slate-400">
            Marked with a red <strong>*</strong> on the detail form, which will not save while one is empty. It
            binds only where somebody can actually fill it in — a person without that column granted is never
            stopped by it — and it only ever refuses <em>emptying</em>: a clearing rule that names a required
            column leaves it alone and says so, and Clear skips it.
          </p>
        </div>
      )}

      {/* --- Drag to fill ----------------------------------------------
          Under Rows, and only once editing is on, for the same reason as
          the note above: it is the switch that makes the question mean
          anything. */}
      {part === 'rows' && widget.editable && (
        <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
          <p className="mb-1 text-[11px] font-medium text-slate-500">
            Drag to fill down{' '}
            <span className="font-normal text-slate-400">
              (a square at the corner of the cell, like a spreadsheet)
            </span>
          </p>
          <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-3">
            {cols.map((col) => {
              const on = fillColumnsOf(widget).includes(col)
              return (
                <label key={col} className="flex items-center gap-1.5 text-[11px]">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      const current = fillColumnsOf(widget)
                      set({ fillColumns: on ? current.filter((c) => c !== col) : [...current, col] })
                    }}
                  />
                  <span className="truncate" title={col}>
                    {col}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="mt-1 text-[10px] text-slate-400">
            Off everywhere until you pick a column here. One drag can rewrite a hundred cells, so it belongs on
            Status or Stage — the columns where a run of rows genuinely shares an answer — and not on a chassis
            number. It still obeys each person&rsquo;s own grant, it fills only the rows on screen, and it stops
            at {FILL_LIMIT.toLocaleString('en-IN')} cells.
          </p>
        </div>
      )}

      {/* --- Dropdowns -------------------------------------------------- */}
      {part === 'choices' && <ChoiceEditor widget={widget} set={set} cols={cols} />}

      {/* --- What each column takes ------------------------------------- */}
      {part === 'fields' && <InputRulesEditor widget={widget} set={set} cols={cols} />}

      {/* --- Fields that stop applying ---------------------------------- */}
      {part === 'clearing' && <ClearEditor widget={widget} set={set} cols={cols} />}

      {/* --- Remarks ---------------------------------------------------- */}
      {part === 'remarks' && (
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <Toggle
          checked={widget.rowNotes}
          onChange={(v) => set({ rowNotes: v })}
          label="Give every row a note people can write remarks on"
        />
        <p className="mt-1 text-[11px] leading-snug text-slate-400">
          A small button appears on each row. Anyone who can see this table can open it,
          read what others have written and add their own — with their name and the time
          against it. Rows that already have remarks show an amber button and a count.
        </p>

        {widget.rowNotes && (
          <div className="mt-2 space-y-2">
            <Field
              label="Attach remarks to this column"
              hint="The column that identifies the record — a deal id, chassis number, invoice number"
              className="max-w-xs"
            >
              <Select
                value={widget.noteKeyColumn || ''}
                onChange={(v) => set({ noteKeyColumn: v })}
                options={cols}
                placeholder="— the sheet row number —"
              />
            </Field>

            {/* The one thing an admin must understand before switching this
                on, said where the decision is made rather than in a manual
                nobody opens. */}
            {widget.noteKeyColumn ? (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] leading-snug text-emerald-700">
                Remarks follow the value in <strong>{widget.noteKeyColumn}</strong>. Rows can be
                sorted, filtered or moved in the sheet and each note stays with its record — and
                the same record shows the same remarks in every table built on this tab.
              </p>
            ) : (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-700">
                <strong>Without a column, remarks are pinned to the sheet row number.</strong>{' '}
                Insert a row in Google Sheets and every remark below it moves onto the wrong
                record. Pick a column that will not change.
              </p>
            )}

            <p className="text-[11px] leading-snug text-slate-400">
              Everyone deletes their own remarks and nobody else’s. Nothing is ever edited after
              it is saved, so a remark somebody has already acted on cannot quietly become a
              different sentence.
            </p>
          </div>
        )}
      </div>
      )}

      {/* --- Sending a row in a message ------------------------------- */}
      {part === 'sharing' && (
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <Toggle
          checked={widget[ROW_SHARE]}
          onChange={(v) => set({ [ROW_SHARE]: v })}
          label="Let people send a row to someone in Messages"
        />
        <p className="mt-1 text-[11px] leading-snug text-slate-400">
          A send button appears on each row, on each card and in the row panel. The reader picks who it goes
          to and can add a note; it arrives in that person&rsquo;s chat as a card holding the columns below,
          with the values as they were when it was sent.
        </p>

        {widget[ROW_SHARE] && (
          <div className="mt-2 space-y-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">
                  Columns that go with a row{' '}
                  <span className="font-normal text-slate-400">
                    ({shareColumnsOf(widget).length} of {cols.length})
                  </span>
                </p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => set({ [SHARE_COLUMNS]: [...cols] })}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => set({ [SHARE_COLUMNS]: [] })}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50"
                  >
                    None
                  </button>
                </div>
              </div>
              <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-3">
                {cols.map((col) => {
                  const on = shareColumnsOf(widget).includes(col)
                  return (
                    <label key={col} className="flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => set({ [SHARE_COLUMNS]: toggleShareColumn(widget, col, cols) })}
                      />
                      <span className="truncate" title={col}>
                        {col}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>

            <Field
              label="Card heading"
              hint="The value a sent row is titled with. Only a column that is sent can head it."
              className="max-w-xs"
            >
              <Select
                value={shareColumnsOf(widget).includes(widget[SHARE_TITLE]) ? widget[SHARE_TITLE] : ''}
                onChange={(v) => set({ [SHARE_TITLE]: v })}
                options={shareColumnsOf(widget)}
                placeholder="— the first sent column with a value —"
              />
            </Field>

            {/* The two things an admin must know before this goes live,
                where the decision is made. */}
            {shareColumnsOf(widget).length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-700">
                <strong>Tick at least one column.</strong> Until you do, no send button appears.
              </p>
            ) : (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] leading-snug text-rose-700">
                <strong>Whoever receives a row sees these values in their messages</strong> — even if they
                cannot open this page. Leave out anything they should not see: phone numbers, margins,
                customer details. Columns you do not tick are never sent, not even as the heading.
              </p>
            )}
          </div>
        )}
      </div>
      )}

      {/* --- Row detail panel ------------------------------------------ */}
      {part === 'detail' && (
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <Toggle
          checked={widget.rowDetail}
          onChange={(v) => set({ rowDetail: v })}
          label="Open a detail panel when a row is clicked"
        />

        {widget.rowDetail && (
          <div className="mt-2 space-y-2">
            <Field label="Panel heading uses this column" className="max-w-xs">
              <Select
                value={widget.detailTitleColumn || ''}
                onChange={(v) => set({ detailTitleColumn: v })}
                options={cols}
                placeholder="— first visible column —"
              />
            </Field>

            <div>
              <div className="mb-1 flex items-center gap-3">
                <span className="text-[11px] font-medium text-slate-500">
                  Fields shown in the panel ({(widget.detailColumns || cols).length} of {cols.length})
                </span>
                <button className="text-[11px] text-indigo-600 underline" onClick={() => set({ detailColumns: cols })}>
                  All
                </button>
                <button
                  className="text-[11px] text-slate-400 underline"
                  onClick={() => set({ detailColumns: widget.columns?.length ? widget.columns : cols })}
                >
                  Match table
                </button>
              </div>
              <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-3">
                {cols.map((col) => {
                  const chosen = (widget.detailColumns || cols).includes(col)
                  return (
                    <label key={col} className="flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={chosen}
                        onChange={() => {
                          const current = widget.detailColumns || cols
                          set({
                            detailColumns: chosen ? current.filter((c) => c !== col) : [...current, col],
                          })
                        }}
                      />
                      <span className="truncate" title={col}>
                        {col}
                      </span>
                    </label>
                  )
                })}
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                The panel can show more fields than the table itself — useful for keeping the grid narrow while still
                exposing everything on click.
              </p>
            </div>
          </div>
        )}
      </div>

      )}

      {/* --- File download actions ------------------------------------- */}
      {part === 'files' && (
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <Toggle
          checked={!!widget.downloadButtons}
          onChange={(v) => set({ downloadButtons: v, downloadColumns: v ? widget.downloadColumns || [] : [] })}
          label="Show row download button for file-link columns"
        />

        {widget.downloadButtons && (
          <div className="mt-2 space-y-2">
            <div className="mb-1 flex items-center gap-3">
              <span className="text-[11px] font-medium text-slate-500">Link columns for download buttons</span>
            </div>
            <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-3">
              {cols.map((col) => {
                const on = (widget.downloadColumns || []).includes(col)
                return (
                  <label key={col} className="flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => {
                        const current = widget.downloadColumns || []
                        set({
                          downloadColumns: on ? current.filter((c) => c !== col) : [...current, col],
                        })
                      }}
                    />
                    <span className="truncate" title={col}>
                      {col}
                    </span>
                  </label>
                )
              })}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              Each row gets a direct-download action. If multiple link columns are selected, the button opens a small
              submenu with one download per column.
            </p>
          </div>
        )}

        {/* Showing a file and downloading one are two different things to
            want from the same link, so they are two lists rather than one
            switch: the damage photo is looked at and never downloaded,
            the signed invoice is downloaded and rarely looked at, and
            plenty of columns are both. */}
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="mb-1 text-[11px] font-medium text-slate-500">
            Show these columns as the file itself{' '}
            <span className="font-normal text-slate-400">(photos, PDFs, Drive links…)</span>
          </p>
          <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-3">
            {cols.map((col) => {
              const on = mediaColumnsOf(widget).includes(col)
              return (
                <label key={col} className="flex items-center gap-1.5 text-[11px]">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      const current = mediaColumnsOf(widget)
                      set({
                        [MEDIA_COLUMNS]: on ? current.filter((c) => c !== col) : [...current, col],
                      })
                    }}
                  />
                  <span className="truncate" title={col}>
                    {col}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="mt-1 text-[10px] leading-snug text-slate-400">
            The cell shows a thumbnail instead of the link, and clicking it opens the file over the page — a photo,
            a PDF, a video, or Google Drive&rsquo;s own preview for anything held there. In card view the same files
            are drawn large on the card. The kind is worked out from each link, so one column can hold a photo on
            one row and a PDF on the next.
          </p>
        </div>

      </div>

      )}

      {/* --- Coloured status pills ------------------------------------- */}
      {part === 'pills' && (
      <div>
        <p className="mb-1 text-[11px] font-medium text-slate-500">
          Show these columns as coloured pills{' '}
          <span className="font-normal text-slate-400">(good for Status, Stage, Priority…)</span>
        </p>
        <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-2 md:grid-cols-3">
          {cols.map((col) => {
            const on = (widget.badgeColumns || []).includes(col)
            return (
              <label key={col} className="flex items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const current = widget.badgeColumns || []
                    set({ badgeColumns: on ? current.filter((c) => c !== col) : [...current, col] })
                  }}
                />
                <span className="truncate" title={col}>
                  {col}
                </span>
              </label>
            )
          })}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          Each distinct value gets its own stable colour automatically — no colour picking per value.
        </p>
      </div>
      )}
    </div>
  )
}

/**
 * Which of the page's controls narrow this widget -- one by one, date
 * filters first. Unticked means "as if it were not set, for this widget
 * only". See lib/controlReach.js.
 */
function ControlReachEditor({ widget, pageControls, set }) {
  const controls = narrowingControls(pageControls)
  if (controls.length === 0) return null
  const dates = controls.filter(isDateControl)
  const allOff = widget.ignoreFilters === true
  const apply = (control, on) => {
    const next = toggleSkip(widget, control.id, on)
    set({ skipControls: next.length ? next : null })
  }
  return (
    <div className={`mt-1 rounded-lg border border-slate-100 bg-slate-50/60 p-2 ${allOff ? 'opacity-50' : ''}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-medium text-slate-600">Page controls that narrow this widget</p>
        {dates.length > 0 && !allOff && (
          <button
            type="button"
            onClick={() => {
              const anyOn = dates.some((c) => controlApplies(widget, c))
              let next = Array.isArray(widget.skipControls) ? widget.skipControls : []
              for (const c of dates) next = toggleSkip({ skipControls: next }, c.id, !anyOn)
              set({ skipControls: next.length ? next : null })
            }}
            className="ml-auto text-[10px] font-medium text-indigo-600 hover:underline"
          >
            {dates.some((c) => controlApplies(widget, c)) ? 'Ignore every date filter' : 'Follow the date filters again'}
          </button>
        )}
      </div>
      <div className="grid gap-0.5 sm:grid-cols-2">
        {controls.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[11px] text-slate-600 hover:bg-white">
            <input
              type="checkbox"
              disabled={allOff}
              checked={!allOff && controlApplies(widget, c)}
              onChange={(e) => apply(c, e.target.checked)}
            />
            <span className="truncate">{c.label || c.column || 'Control'}</span>
            <span className={`shrink-0 rounded px-1 text-[9px] ${isDateControl(c) ? 'bg-sky-50 text-sky-700' : 'text-slate-400'}`}>
              {isDateControl(c) ? 'date' : c.kind === 'button' ? 'button' : c.kind}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-slate-400">
        {allOff
          ? 'This widget ignores every page control — switch that off above to choose one by one.'
          : 'Unticked: that control is not applied to this widget only — every other widget still follows it. A note on the card says so while it is set.'}
      </p>
    </div>
  )
}
