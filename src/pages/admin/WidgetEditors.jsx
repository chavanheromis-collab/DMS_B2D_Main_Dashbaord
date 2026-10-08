import { Plus, ChevronDown, ChevronUp, X, GripVertical, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  AGGREGATIONS,
  KPI_PALETTE,
  NUMBER_FORMATS,
  PALETTE,
  STAGE_PALETTE,
  aggNeedsColumn,
  uid,
} from '../../lib/config'
import { DATE_BUCKETS, bucketNeeds, looksLikeDateColumn } from '../../lib/dataUtils'
import {
  DEFAULT_STAGE_WIDTH,
  MAX_DEPTH,
  MAX_STAGE_WIDTH,
  MIN_STAGE_WIDTH,
  KPI_SCOPES,
  followsStage,
  kpiSummary,
  kpiTab,
  stageSummary,
  subStages,
} from '../../lib/pipelineNav'
import { activeSection } from '../../lib/sectionTabs'
import { Btn, Field, RowControls, SectionTabs, Select, TextInput, Toggle, listOps, optValue } from './ui.jsx'
import { ALL_TIME_GRAINS, BREAKDOWN_GRAINS, SERIES_MODES, SERIES_PALETTES, SERIES_SORTS } from '../../lib/seriesData'
import {
  DEFAULT_GRAIN_BUTTONS,
  GRAIN_BUTTONS,
  GRAIN_BUTTON_GROUPS,
  cleanGrainButtons,
  drillSummary,
  grainButtonsFor,
} from '../../lib/trendZoom'
import { clashingPins, nextPinColor } from '../../lib/valueColors'
import { DEFAULT_REDUCER, GROUP_SORTS, SORT_REDUCERS, sortsByColumn } from '../../lib/groupSort'
import { MEASURE_FILTERS, defaultMeasureLabel, emptyMeasure, measureFilters } from '../../lib/pivotMeasures'
import {
  MAX_ROW_RULES,
  ROW_RULES,
  ROW_TESTS,
  newRowCondition,
  newRowRule,
  rowRulesOf,
  ruleProblem,
  testNeedsValue,
} from '../../lib/pivotRows'
import ConditionBuilder from './ConditionBuilder.jsx'
import EmojiPicker from './EmojiPicker.jsx'
import { PIVOT_SHOW_AS, showAsOf } from '../../lib/pivotShowAs'

/**
 * Pipeline stages. Each stage is a label + colour + a condition set, so
 * the funnel matches whatever your sheet actually records rather than a
 * process baked into the code.
 */
/**
 * A stage, ready to be added -- at the top level or inside another.
 *
 * A sub-stage inherits its parent's tab because it divides its parent's
 * rows, and rows from another sheet cannot be divided by these ones. It also
 * starts with no KPIs: a stage that owns stages opens them instead of a
 * pop-up, so KPIs on it would be configuration nobody can reach.
 */
function newStage({ tab, index, nested }) {
  return {
    id: uid('s'),
    label: nested ? `Sub-stage ${index + 1}` : `Stage ${index + 1}`,
    icon: '',
    color: STAGE_PALETTE[index % STAGE_PALETTE.length],
    tab,
    match: 'all',
    conditions: [{ tab, column: '', operator: 'is_not_empty', value: '', value2: '' }],
    dateColumn: '',
    kpis: nested
      ? []
      : [
          {
            id: uid('sk'),
            label: 'Rows in stage',
            icon: '',
            color: KPI_PALETTE[0],
            aggregation: 'count',
            column: null,
            format: 'comma',
            match: 'all',
            conditions: [],
          },
        ],
  }
}

/**
 * One level of stages, and -- through itself -- every level below it.
 *
 * Recursive because the thing being edited is: a sub-pipeline is a pipeline,
 * with the same fields, the same conditions and the same KPIs. Writing the
 * nested form out separately would mean two forms to keep in step, and the
 * second one always ends up missing whatever the first one gained.
 */
function StageList({ stages, onChange, widget, tabs, tabHeaders, depth = 0, parentTab, tab, addLabel }) {
  const ops = listOps(stages, onChange)

  // One stage open at a time. Six stages, each with its conditions, its KPIs
  // and its sub-stages all unrolled, is a form nobody can see the end of --
  // and the thing an admin does most is find ONE stage, not read them all.
  const [openId, setOpenId] = useState(null)
  const [section, setSection] = useState('rules')

  function add() {
    const fresh = newStage({ tab: parentTab || tab, index: stages.length, nested: depth > 0 })
    onChange([...stages, fresh])
    // Opened straight away: adding a stage is the one moment you certainly
    // do want it unrolled.
    setOpenId(fresh.id)
    setSection('rules')
  }

  return (
    <div className="space-y-1">
      {stages.map((stage, i) => {
        const setStage = (patch) => ops.update(stage.id, patch)
        const dateCols = (tabHeaders?.[stage.tab] || []).filter(looksLikeDateColumn)
        const kids = subStages(stage)
        const open = openId === stage.id
        const color = stage.color || '#4F46E5'

        const sections = [
          { key: 'rules', label: 'Rules', badge: (stage.conditions || []).filter((c) => c.column).length },
          // A stage that owns stages opens them; its pop-up would be one
          // nobody can get to, so it is not offered.
          kids.length === 0 && { key: 'popup', label: 'Pop-up', badge: (stage.kpis || []).length },
          (kids.length > 0 || depth + 1 < MAX_DEPTH) && { key: 'inside', label: 'Inside', badge: kids.length },
        ]
        const here = activeSection(sections, section)

        return (
          <div
            key={stage.id}
            className={`rounded-lg border bg-white ${open ? 'border-indigo-200 shadow-sm' : 'border-slate-200'}`}
          >
            {/* Collapsed, a stage is one line you can scan: what it is
                called, and enough about it to know it is the one. */}
            <div className="flex items-center gap-1.5 p-1.5">
              <button
                onClick={() => setOpenId(open ? null : stage.id)}
                title={open ? 'Collapse' : `Edit ${stage.label || 'this stage'}`}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                {open ? (
                  <ChevronUp size={12} className="shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown size={12} className="shrink-0 text-slate-400" />
                )}
                {depth > 0 && <span className="shrink-0 text-[10px] text-slate-300">↳</span>}
                <span className="h-4 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span className="shrink-0 text-[13px] leading-none">{stage.icon || '•'}</span>
                <span className="truncate text-[12px] font-semibold text-slate-700">
                  {stage.label || 'Untitled stage'}
                </span>
                <span className="truncate text-[10px] text-slate-400">{stageSummary(stage)}</span>
              </button>
              <RowControls
                onUp={() => ops.move(i, -1)}
                onDown={() => ops.move(i, 1)}
                onDelete={() => ops.remove(stage.id)}
                isFirst={i === 0}
                isLast={i === stages.length - 1}
              />
            </div>

            {open && (
              <div className="space-y-2 border-t border-slate-100 p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <TextInput
                    value={stage.label}
                    onChange={(v) => setStage({ label: v })}
                    placeholder="Stage name"
                    className="w-40"
                  />
                  <EmojiPicker
                    value={stage.icon}
                    onChange={(v) => setStage({ icon: v })}
                    placeholder="🏍️"
                    className="w-14"
                  />
                  <input
                    type="color"
                    value={stage.color}
                    onChange={(e) => setStage({ color: e.target.value })}
                    className="h-[30px] w-9 rounded-lg border border-slate-200"
                    title="Stage colour"
                  />
                  {widget.showSparkline && (
                    <Select
                      value={stage.dateColumn || ''}
                      onChange={(v) => setStage({ dateColumn: v })}
                      options={dateCols}
                      placeholder="— trend date column —"
                      className="w-48"
                    />
                  )}
                </div>

                <SectionTabs sections={sections} active={section} onPick={setSection} />

                {here === 'rules' && (
                  <div className="space-y-1.5">
                    <Select
                      value={stage.match || 'all'}
                      onChange={(v) => setStage({ match: v })}
                      options={[
                        { value: 'all', label: 'Match ALL (AND)' },
                        { value: 'any', label: 'Match ANY (OR)' },
                      ]}
                      className="w-40"
                    />
                    <ConditionBuilder
                      compact
                      name={stage.conditionsName}
                      onName={(conditionsName) => setStage({ conditionsName })}
                      conditions={stage.conditions || []}
                      match={stage.match || 'all'}
                      tabs={depth > 0 ? tabs.filter((t) => optValue(t) === parentTab) : tabs}
                      tabHeaders={tabHeaders}
                      onChange={(next) =>
                        setStage({ conditions: next, tab: depth > 0 ? parentTab : next[0]?.tab || stage.tab })
                      }
                    />
                  </div>
                )}

                {here === 'popup' && kids.length === 0 && (
                  <StageKpiEditor stage={stage} tabs={tabs} tabHeaders={tabHeaders} setStage={setStage} />
                )}

                {here === 'inside' && (
                  <div className="space-y-1.5">
                    <StageList
                      stages={kids}
                      onChange={(next) => setStage({ stages: next })}
                      widget={widget}
                      tabs={tabs}
                      tabHeaders={tabHeaders}
                      depth={depth + 1}
                      parentTab={stage.tab}
                      addLabel="Add sub-stage"
                    />
                    {kids.length > 0 && (
                      <p className="text-[10px] text-slate-400">
                        Clicking {stage.label || 'this stage'} on the page opens these instead of filtering. Each one
                        counts only rows already inside it, so they add up to the number that was clicked.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}

      {depth < MAX_DEPTH ? (
        <Btn onClick={add}>
          <Plus size={12} /> {addLabel || 'Add stage'}
        </Btn>
      ) : (
        <p className="text-[10px] text-slate-400">As deep as it goes.</p>
      )}
    </div>
  )
}

export function PipelineEditor({ widget, tabs, tabHeaders, set }) {
  const stages = widget.stages || []

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Percentages measured against" className="w-56">
          <Select
            value={widget.percentBase || 'first'}
            onChange={(v) => set({ percentBase: v })}
            options={[
              { value: 'first', label: 'The first stage (funnel conversion)' },
              { value: 'total', label: "Each stage's own tab total" },
            ]}
          />
        </Field>
        <Field
          label="Stage box width (px)"
          className="w-36"
          hint={`${MIN_STAGE_WIDTH}–${MAX_STAGE_WIDTH}. Blank is ${DEFAULT_STAGE_WIDTH}.`}
        >
          <TextInput
            type="number"
            value={widget.stageWidth ?? ''}
            onChange={(v) => set({ stageWidth: Number(v) || null })}
            placeholder={String(DEFAULT_STAGE_WIDTH)}
          />
        </Field>
        <Field label="Stage box height (px)" className="w-36" hint="Blank fits the contents.">
          <TextInput
            type="number"
            value={widget.stageHeight ?? ''}
            onChange={(v) => set({ stageHeight: Number(v) || null })}
            placeholder="auto"
          />
        </Field>
        <div className="pb-1.5">
          <Toggle
            checked={widget.showSparkline}
            onChange={(v) => set({ showSparkline: v })}
            label="Show 30-day trend line under each stage"
          />
        </div>
      </div>

      <StageList
        stages={stages}
        onChange={(next) => set({ stages: next })}
        widget={widget}
        tabs={tabs}
        tabHeaders={tabHeaders}
        tab={widget.tab || optValue(tabs[0])}
      />

      <p className="text-[10px] text-slate-400">
        A stage counts every row matching its conditions — stages are independent, so a row can appear in several.
        Clicking a stage on the dashboard filters everything to those rows, unless it has stages of its own, in which
        case it opens them.
      </p>
    </div>
  )
}

/**
 * Leaderboard: rank any column by any set of metrics. This is the generic
 * form of the old "Top Performers · Model-wise" panel.
 */
export function LeaderboardEditor({ widget, cols, set }) {
  const metrics = widget.metrics || []
  const ops = listOps(metrics, (next) => set({ metrics: next }))

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <BucketPicker widget={widget} set={set} label="Bucket the ranked column" />
        <Field label="Rank by column">
          <Select value={widget.groupBy || ''} onChange={(v) => set({ groupBy: v })} options={cols} placeholder="— pick a column —" />
        </Field>
        <Field label="Show top">
          <TextInput type="number" value={widget.limit || 10} onChange={(v) => set({ limit: Number(v) || 10 })} />
        </Field>
        <Field label="Sort by metric">
          <Select
            value={widget.sortBy || metrics[0]?.id || ''}
            onChange={(v) => set({ sortBy: v })}
            options={metrics.map((m) => ({ value: m.id, label: m.label }))}
          />
        </Field>
        <Field label="Bar colour">
          <input
            type="color"
            value={widget.color || PALETTE[0]}
            onChange={(e) => set({ color: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
      </div>

      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <p className="mb-1.5 text-[11px] font-medium text-slate-500">Columns shown for each rank</p>
        <div className="space-y-1.5">
          {metrics.map((m, i) => (
            <div key={m.id} className="flex flex-wrap items-center gap-1.5">
              <TextInput
                value={m.label}
                onChange={(v) => ops.update(m.id, { label: v })}
                placeholder="Bookings"
                className="w-32"
              />
              <Select
                value={m.aggregation}
                onChange={(v) => ops.update(m.id, { aggregation: v })}
                options={AGGREGATIONS}
                className="w-56"
              />
              <Select
                value={m.column || ''}
                onChange={(v) => ops.update(m.id, { column: v })}
                options={cols}
                placeholder="— column —"
                disabled={!aggNeedsColumn(m.aggregation)}
                className="w-48"
              />
              <Select
                value={m.format || 'comma'}
                onChange={(v) => ops.update(m.id, { format: v })}
                options={NUMBER_FORMATS}
                className="w-40"
              />
              <RowControls
                onUp={() => ops.move(i, -1)}
                onDown={() => ops.move(i, 1)}
                onDelete={() => ops.remove(m.id)}
                isFirst={i === 0}
                isLast={i === metrics.length - 1}
              />
            </div>
          ))}
        </div>
        <Btn
          className="mt-1.5"
          onClick={() =>
            ops.add({ id: uid('m'), label: 'Metric', aggregation: 'count', column: null, format: 'comma' })
          }
        >
          <Plus size={12} /> Add metric
        </Btn>
      </div>
    </div>
  )
}

// =====================================================================
// Stage KPIs (the pop-up)
// =====================================================================
/**
 * KPIs attached to one pipeline stage. They're measured against the rows in
 * that stage, and each can narrow further with its own conditions -- "of
 * the bookings, how many are financed" -- which is why every KPI carries an
 * optional condition set of its own on top of the stage's.
 */
/**
 * What a reader gets when they click a stage: some KPIs, a pivot, a ranked
 * list. Three separate things, so three buttons -- stacked, they were two
 * hundred lines under one stage, and a stage is already one of six.
 */
export function StageKpiEditor({ stage, tabs, tabHeaders, setStage }) {
  const [part, setPart] = useState('kpis')
  const [openKpi, setOpenKpi] = useState(null)
  const kpis = stage.kpis || []
  const cols = tabHeaders?.[stage.tab] || []

  const update = (id, patch) => setStage({ kpis: kpis.map((k) => (k.id === id ? { ...k, ...patch } : k)) })
  const remove = (id) => setStage({ kpis: kpis.filter((k) => k.id !== id) })
  const pivotConfig = stage.pivot || {}
  const updatePivot = (patch) => setStage({ pivot: { ...pivotConfig, ...patch } })
  const leaderboardConfig = stage.leaderboard || {}
  const updateLeaderboard = (patch) => setStage({ leaderboard: { ...leaderboardConfig, ...patch } })
  const leaderboardMetrics = leaderboardConfig.metrics || []

  function add() {
    const fresh = {
      id: uid('sk'),
      label: `KPI ${kpis.length + 1}`,
      icon: '',
      color: KPI_PALETTE[kpis.length % KPI_PALETTE.length],
      aggregation: 'count',
      column: null,
      format: 'comma',
      match: 'all',
      conditions: [],
    }
    setStage({ kpis: [...kpis, fresh] })
    setOpenKpi(fresh.id)
  }

  const sections = [
    { key: 'kpis', label: 'KPIs', badge: kpis.length },
    // A dot rather than a count: a pivot is configured or it is not, and
    // "1" would be a number that never changes.
    { key: 'pivot', label: 'Pivot', badge: Boolean(pivotConfig.rowColumn && pivotConfig.colColumn) },
    { key: 'board', label: 'Leaderboard', badge: Boolean(leaderboardConfig.groupBy) },
  ]
  const here = activeSection(sections, part)

  return (
    <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <SectionTabs sections={sections} active={part} onPick={setPart} />
        <span className="ml-auto text-[10px] text-slate-400">Shown when a reader clicks this stage</span>
      </div>

      {here === 'kpis' && (
        <div className="mt-2 space-y-1">
          {kpis.length === 0 && (
            <p className="py-2 text-center text-[11px] text-slate-400">
              No KPIs yet — without any, clicking this stage filters the dashboard directly.
            </p>
          )}

          {kpis.map((kpi) => {
            const open = openKpi === kpi.id
            const color = kpi.color || KPI_PALETTE[0]

            return (
              <div
                key={kpi.id}
                className={`rounded-lg border bg-white ${open ? 'border-indigo-200' : 'border-slate-200'}`}
              >
                <div className="flex items-center gap-1.5 p-1.5">
                  <button
                    onClick={() => setOpenKpi(open ? null : kpi.id)}
                    title={open ? 'Collapse' : `Edit ${kpi.label || 'this KPI'}`}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    {open ? (
                      <ChevronUp size={12} className="shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown size={12} className="shrink-0 text-slate-400" />
                    )}
                    <span className="h-4 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                    <span className="shrink-0 text-[13px] leading-none">{kpi.icon || '•'}</span>
                    <span className="truncate text-[12px] font-semibold text-slate-700">{kpi.label || 'Untitled'}</span>
                    <span className="truncate text-[10px] text-slate-400">{kpiSummary(kpi, AGGREGATIONS)}</span>
                  </button>
                  <button onClick={() => remove(kpi.id)} className="text-slate-300 hover:text-rose-500" title="Delete">
                    <X size={14} />
                  </button>
                </div>

                {open && (
                  <div className="space-y-1.5 border-t border-slate-100 p-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TextInput
                        value={kpi.label}
                        onChange={(v) => update(kpi.id, { label: v })}
                        placeholder="Label"
                        className="w-36"
                      />
                      <EmojiPicker
                        value={kpi.icon}
                        onChange={(v) => update(kpi.id, { icon: v })}
                        placeholder="💰"
                        className="w-14"
                      />
                      <input
                        type="color"
                        value={kpi.color}
                        onChange={(e) => update(kpi.id, { color: e.target.value })}
                        className="h-[30px] w-9 rounded-lg border border-slate-200"
                        title="KPI colour"
                      />
                      <Select
                        value={kpi.aggregation}
                        onChange={(v) => update(kpi.id, { aggregation: v })}
                        options={AGGREGATIONS}
                        className="w-48"
                      />
                      <Select
                        value={kpi.column || ''}
                        onChange={(v) => update(kpi.id, { column: v })}
                        options={cols}
                        placeholder="— column —"
                        disabled={!aggNeedsColumn(kpi.aggregation)}
                        className="w-40"
                      />
                      <Select
                        value={kpi.format || 'comma'}
                        onChange={(v) => update(kpi.id, { format: v })}
                        options={NUMBER_FORMATS}
                        className="w-36"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Select
                        value={kpi.scope || 'stage'}
                        onChange={(v) => update(kpi.id, { scope: v })}
                        options={KPI_SCOPES}
                        className="w-56"
                      />
                      {!followsStage(kpi) && (
                        <Select
                          value={kpi.tab || stage.tab}
                          onChange={(v) => update(kpi.id, { tab: v, conditions: [] })}
                          options={tabs}
                          className="w-56"
                        />
                      )}
                    </div>

                    <p className="text-[10px] font-medium text-slate-500">
                      {followsStage(kpi)
                        ? 'Narrow further (optional) — leave empty to measure the whole stage'
                        : 'Narrow further (optional) — leave empty to measure the whole tab'}
                    </p>
                    <ConditionBuilder
                      name={kpi.conditionsName}
                      onName={(conditionsName) => update(kpi.id, { conditionsName })}
                      conditions={kpi.conditions || []}
                      match={kpi.match || 'all'}
                      tabs={[kpiTab(kpi, stage)]}
                      tabHeaders={tabHeaders}
                      onChange={(conditions) => update(kpi.id, { conditions })}
                      compact
                    />
                  </div>
                )}
              </div>
            )
          })}

          <Btn onClick={add} className="!py-0.5">
            <Plus size={11} /> Add KPI
          </Btn>
        </div>
      )}

      {here === 'pivot' && (
        <div className="mt-2 space-y-2">
          <PivotBuckets
            columns={[pivotConfig.rowColumn, pivotConfig.colColumn]}
            widget={pivotConfig}
            set={(patch) => setStage({ pivot: { ...pivotConfig, ...patch } })}
          />
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Field label="Rows">
              <Select
                value={pivotConfig.rowColumn || ''}
                onChange={(v) => updatePivot({ rowColumn: v })}
                options={cols}
                placeholder="— row column —"
              />
            </Field>
            <Field label="Columns">
              <Select
                value={pivotConfig.colColumn || ''}
                onChange={(v) => updatePivot({ colColumn: v })}
                options={cols}
                placeholder="— column column —"
              />
            </Field>
            <Field label="Value column">
              <Select
                value={pivotConfig.column || ''}
                onChange={(v) => updatePivot({ column: v })}
                options={cols}
                placeholder="— value column —"
                disabled={!aggNeedsColumn(pivotConfig.aggregation)}
              />
            </Field>
            <Field label="Aggregation">
              <Select
                value={pivotConfig.aggregation || 'count'}
                onChange={(v) => updatePivot({ aggregation: v })}
                options={AGGREGATIONS}
              />
            </Field>
            <Field label="Number format" className="md:col-span-2">
              <Select
                value={pivotConfig.format || 'comma'}
                onChange={(v) => updatePivot({ format: v })}
                options={NUMBER_FORMATS}
              />
            </Field>
            <Field label="Display mode" className="md:col-span-2">
              <Select
                value={pivotConfig.display || 'matrix'}
                onChange={(v) => updatePivot({ display: v })}
                options={[
                  { value: 'matrix', label: 'Full pivot matrix' },
                  { value: 'totals', label: 'Totals only' },
                ]}
              />
            </Field>
          </div>
          <p className="text-[10px] text-slate-400">Both a row and a column are needed before anything is drawn.</p>
        </div>
      )}

      {here === 'board' && (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Field label="Group by">
              <Select
                value={leaderboardConfig.groupBy || ''}
                onChange={(v) => updateLeaderboard({ groupBy: v })}
                options={cols}
                placeholder="— group by column —"
              />
            </Field>
            <Field label="Top rows">
              <TextInput
                type="number"
                value={leaderboardConfig.limit || 10}
                onChange={(v) => updateLeaderboard({ limit: Number(v) || 10 })}
              />
            </Field>
            <Field label="Sort metric" className="md:col-span-2">
              <Select
                value={leaderboardConfig.sortBy || 'first'}
                onChange={(v) => updateLeaderboard({ sortBy: v === 'first' ? null : v })}
                options={[
                  { value: 'first', label: 'First metric' },
                  ...leaderboardMetrics.map((metric) => ({ value: metric.id, label: metric.label })),
                ]}
              />
            </Field>
          </div>

          {leaderboardMetrics.map((metric, index) => (
            <div key={metric.id} className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-white p-2 md:grid-cols-4">
              <TextInput
                value={metric.label}
                onChange={(v) =>
                  updateLeaderboard({
                    metrics: leaderboardMetrics.map((m, i) => (i === index ? { ...m, label: v } : m)),
                  })
                }
                placeholder="Label"
                className="w-full"
              />
              <Select
                value={metric.aggregation}
                onChange={(v) =>
                  updateLeaderboard({
                    metrics: leaderboardMetrics.map((m, i) => (i === index ? { ...m, aggregation: v } : m)),
                  })
                }
                options={AGGREGATIONS}
                className="w-full"
              />
              <Select
                value={metric.column || ''}
                onChange={(v) =>
                  updateLeaderboard({
                    metrics: leaderboardMetrics.map((m, i) => (i === index ? { ...m, column: v } : m)),
                  })
                }
                options={cols}
                placeholder="— column —"
                disabled={!aggNeedsColumn(metric.aggregation)}
                className="w-full"
              />
              <Select
                value={metric.format || 'comma'}
                onChange={(v) =>
                  updateLeaderboard({
                    metrics: leaderboardMetrics.map((m, i) => (i === index ? { ...m, format: v } : m)),
                  })
                }
                options={NUMBER_FORMATS}
                className="w-full"
              />
            </div>
          ))}

          <Btn
            className="!py-0.5"
            onClick={() =>
              updateLeaderboard({
                metrics: [
                  ...leaderboardMetrics,
                  {
                    id: uid('sm'),
                    label: `Metric ${leaderboardMetrics.length + 1}`,
                    aggregation: 'count',
                    column: null,
                    format: 'comma',
                  },
                ],
              })
            }
          >
            <Plus size={11} /> Add metric
          </Btn>
        </div>
      )}
    </div>
  )
}

// =====================================================================
// Drag-to-reorder column list
// =====================================================================
/**
 * The saved column order for a table. Dragging here writes the order into
 * the layout, so it applies to every user -- unlike dragging headers on the
 * dashboard, which is that person's own temporary view until an admin saves it.
 */
export function ColumnOrderEditor({ columns, allColumns, onChange }) {
  const [dragId, setDragId] = useState(null)
  const [overId, setOverId] = useState(null)
  const list = columns?.length ? columns : allColumns

  function drop(target) {
    if (!dragId || dragId === target) return
    const next = list.filter((c) => c !== dragId)
    next.splice(next.indexOf(target), 0, dragId)
    onChange(next)
    setDragId(null)
    setOverId(null)
  }

  return (
    <div className="mt-1.5">
      <p className="mb-1 text-[10px] text-slate-400">Drag to set the order everyone sees</p>
      <div className="flex flex-wrap gap-1">
        {list.map((col) => (
          <div
            key={col}
            draggable
            onDragStart={() => setDragId(col)}
            onDragOver={(e) => {
              e.preventDefault()
              setOverId(col)
            }}
            onDrop={() => drop(col)}
            onDragEnd={() => {
              setDragId(null)
              setOverId(null)
            }}
            className={`flex cursor-grab items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${dragId === col
              ? 'border-indigo-400 bg-indigo-100 opacity-50'
              : overId === col
                ? 'border-indigo-400 bg-indigo-50'
                : 'border-slate-200 bg-white text-slate-600'
              }`}
          >
            <GripVertical size={11} className="text-slate-300" />
            <span className="max-w-[140px] truncate">{col}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// =====================================================================
// Trend / Pivot / Gauge editors
// =====================================================================

/**
 * The buttons a reader switches a trend with.
 *
 * Chips rather than a multi-select: the admin is choosing what a small row
 * of buttons on the chart will look like, and a row of those same buttons,
 * lit or not, IS that row. The chart's own bucket is lit and fixed -- it is
 * always offered, or a reader who pressed Week could never get back to the
 * Month the chart opened on.
 */
function GrainButtonsEditor({ widget, set }) {
  const own = widget.grain || 'month'
  const chosen = Array.isArray(widget.grainButtons) ? cleanGrainButtons(widget.grainButtons) : DEFAULT_GRAIN_BUTTONS
  const offered = grainButtonsFor(widget)
  const choose = (list) => set({ grainButtons: cleanGrainButtons(list) })
  const toggle = (value) => choose(chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value])

  const presets = [
    { label: 'Timeline (default)', list: DEFAULT_GRAIN_BUTTONS },
    { label: 'Month · Week · Day', list: ['month', 'week', 'day'] },
    { label: 'Everything', list: GRAIN_BUTTONS.map((b) => b.value) },
    { label: 'No buttons', list: [] },
  ]

  return (
    <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      {GRAIN_BUTTON_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="mb-1 text-[11px] font-medium text-slate-500">{group.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {group.buttons.map((b) => {
              const fixed = b.value === own
              // The chart's own bucket is only "on" while there is a row of
              // buttons for it to be in.
              const on = (fixed && offered.length > 0) || chosen.includes(b.value)
              return (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => toggle(b.value)}
                  disabled={fixed}
                  aria-pressed={on}
                  title={
                    fixed
                      ? 'The chart’s own bucket (set on the Data tab) — always offered, so readers can get back to it'
                      : b.title
                  }
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    on
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  } ${fixed ? 'cursor-default' : ''}`}
                >
                  {b.label}
                  {fixed && <span className="ml-1 text-[9px] font-normal opacity-75">default</span>}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] text-slate-400">Quick picks:</span>
        {presets.map((p) => (
          <Btn key={p.label} onClick={() => choose(p.list)}>
            {p.label}
          </Btn>
        ))}
      </div>

      <div className="space-y-0.5 rounded-md border border-indigo-100 bg-indigo-50/50 px-2 py-1.5">
        <p className="text-[11px] text-slate-700">
          {offered.length > 0
            ? `Readers see: ${offered.map((b) => b.label).join(' · ')}`
            : 'Readers see no buttons — the chart stays on its own bucket.'}
        </p>
        <p className="text-[11px] text-slate-700">{drillSummary(widget)}</p>
      </div>
      <p className="text-[10px] text-slate-400">
        A reader’s choice is theirs alone and lasts until the page is reloaded. Inside a period, a finer or folded
        button re-reads that period — 2026 by month, 2026 by weekday — instead of starting over.
      </p>
    </div>
  )
}

export function TrendEditor({ widget, cols, set }) {
  const breakdown = widget.breakdown || ''
  const [part, setPart] = useState('data')

  return (
    <div className="space-y-2">
      <SectionTabs
        active={part}
        onPick={setPart}
        sections={[
          { key: 'data', label: 'Data', hint: 'The date column, the bucket and the calculation' },
          {
            key: 'buttons',
            label: 'Buttons',
            badge: Array.isArray(widget.grainButtons),
            hint: 'Which buckets readers can switch the chart to, and where a click drills',
          },
          {
            key: 'series',
            label: 'Series',
            badge: Boolean(breakdown),
            hint: 'Splitting the line into several, and their colours',
          },
          { key: 'size', label: 'Size', hint: 'How tall it is and how the legend scrolls' },
          {
            key: 'readings',
            label: 'Readings',
            badge: Boolean(widget.cumulative) || Boolean(widget.movingAverage),
            hint: 'Running totals and moving averages',
          },
        ]}
      />

      {part === 'data' && (
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="Date column">
          <Select
            value={widget.dateColumn || ''}
            onChange={(v) => set({ dateColumn: v })}
            options={cols}
            placeholder="— pick a date column —"
          />
        </Field>
        <Field label="Bucket by">
          <Select value={widget.grain || 'month'} onChange={(v) => set({ grain: v })} options={ALL_TIME_GRAINS} />
        </Field>
        <Field label="Calculation">
          <Select
            value={widget.aggregation || 'count'}
            onChange={(v) => set({ aggregation: v })}
            options={AGGREGATIONS}
          />
        </Field>
        <Field label="Value column">
          <Select
            value={widget.column || ''}
            onChange={(v) => set({ column: v })}
            options={cols}
            placeholder="— column —"
            disabled={!aggNeedsColumn(widget.aggregation || 'count')}
          />
        </Field>
      </div>
      )}

      {part === 'buttons' && <GrainButtonsEditor widget={widget} set={set} />}

      {/* --- the breakdown ------------------------------------------------ */}
      {part === 'series' && (
      <>
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Split into series by" className="w-52" hint="One line per value.">
            <Select
              value={breakdown}
              onChange={(v) => set({ breakdown: v })}
              options={cols}
              placeholder="— no breakdown —"
            />
          </Field>

          {breakdown && (
            <Field label="Bucket the breakdown by" className="w-48" hint="When that column holds dates.">
              <Select
                value={widget.breakdownGrain || ''}
                onChange={(v) => set({ breakdownGrain: v })}
                options={BREAKDOWN_GRAINS}
              />
            </Field>
          )}

          {breakdown ? (
            <>
              <Field label="Draw them as" className="w-48">
                <Select
                  value={widget.seriesMode || 'area'}
                  onChange={(v) => set({ seriesMode: v })}
                  options={SERIES_MODES}
                />
              </Field>
              <Field label="Series to draw" className="w-32" hint="Rest become Other.">
                <TextInput
                  type="number"
                  value={widget.maxSeries ?? 6}
                  onChange={(v) => set({ maxSeries: Number(v) || 0 })}
                />
              </Field>
              <Field label="Order the series" className="w-40">
                <Select
                  value={widget.seriesSort || 'total'}
                  onChange={(v) => set({ seriesSort: v })}
                  options={SERIES_SORTS}
                />
              </Field>
              <Field label="Palette" className="w-36" hint="For anything unassigned.">
                <Select
                  value={widget.palette || 'default'}
                  onChange={(v) => set({ palette: v })}
                  options={SERIES_PALETTES}
                />
              </Field>
            </>
          ) : (
            <>
              <Field label="Style" className="w-36">
                <Select
                  value={widget.chartType || 'area'}
                  onChange={(v) => set({ chartType: v })}
                  options={[
                    { value: 'area', label: 'Area' },
                    { value: 'line', label: 'Line' },
                    { value: 'bar', label: 'Bar' },
                  ]}
                />
              </Field>
              <Field label="Colour" className="w-24">
                <input
                  type="color"
                  value={widget.color || PALETTE[0]}
                  onChange={(e) => set({ color: e.target.value })}
                  className="h-[30px] w-full rounded-lg border border-slate-200"
                />
              </Field>
            </>
          )}
        </div>

        <p className="mt-1 text-[10px] text-slate-400">
          {breakdown
            ? SERIES_MODES.find((m) => m.value === (widget.seriesMode || 'area'))?.hint +
              ' Smaller series are grouped into “Other” rather than dropped, so the stack still adds up — and readers can switch any series off by clicking the legend.'
            : 'A flat total can hide one category collapsing while another takes its place. Splitting by a column is usually the next question anyone asks.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-2">
        <Btn
          onClick={() =>
            set({
              grain: 'monthOfYear',
              breakdown: widget.dateColumn,
              breakdownGrain: 'year',
              seriesMode: 'line',
              seriesSort: 'name_desc',
              cumulative: false,
              maxSeries: 6,
            })
          }
          disabled={!widget.dateColumn}
        >
          <Plus size={11} /> Set up a year-on-year comparison
        </Btn>
        <p className="max-w-lg text-[10px] text-slate-500">
          Folds every year onto one Jan–Dec axis and draws a line per year, newest first — the seasonal question
          ("how does this November compare with the last three") in one click. It is six settings; this is the
          combination that answers it.
        </p>
      </div>

      {breakdown && <ValueColorEditor widget={widget} set={set} />}
      </>
      )}

      {part === 'size' && <ScrollEditor widget={widget} set={set} hasLegend={Boolean(breakdown)} />}

      {/* --- readings ----------------------------------------------------- */}
      {part === 'readings' && (
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <div className="pb-1.5">
          <Toggle
            checked={!!widget.cumulative}
            onChange={(v) => set({ cumulative: v })}
            label="Running total"
          />
        </div>
        <div className="pb-1.5">
          <Toggle
            checked={!!widget.movingAverage}
            onChange={(v) => set({ movingAverage: v })}
            label="Moving-average line"
          />
        </div>
        <div className="pb-1.5">
          <Toggle
            checked={!!widget.showValues}
            onChange={(v) => set({ showValues: v })}
            label="Print the value at each point"
          />
        </div>
        {widget.movingAverage && (
          <Field label="Over how many periods" className="w-40">
            <TextInput
              type="number"
              value={widget.maWindow ?? 3}
              onChange={(v) => set({ maWindow: Number(v) || 3 })}
            />
          </Field>
        )}
        <p className="max-w-md pb-1.5 text-[10px] text-slate-400">
          A running total answers "how are we doing against the year" without making anyone add up twelve bars.
          The average is <strong>trailing</strong>, so the newest period is always drawable, and it only appears
          once one series is showing — six smoothed lines on top of six real ones is not a chart.
        </p>
      </div>
      )}
    </div>
  )
}

/**
 * "Group these values first."
 *
 * The same control wherever a widget groups a column -- a chart's bars, a
 * leaderboard's rows, a pivot axis, a stacked chart's segments. One
 * component rather than five copies, because five copies of a picker is how
 * three of them end up missing the option somebody needs.
 *
 * `prefix` lets one widget carry two of these: a stacked chart buckets its
 * groups and its segments independently.
 */
export function BucketPicker({ widget, set, prefix = '', label = 'Bucket the values' }) {
  const key = (name) => (prefix ? `${prefix}${name[0].toUpperCase()}${name.slice(1)}` : name)
  const grain = widget[key('bucket')] || ''
  const needs = bucketNeeds(grain)

  return (
    <>
      <Field label={label} className="w-52" hint="Optional — groups instead of listing.">
        <Select value={grain} onChange={(v) => set({ [key('bucket')]: v })} options={DATE_BUCKETS} />
      </Field>
      {needs === 'size' && (
        <Field label={grain === 'prefix' ? 'How many characters' : 'Band size'} className="w-32">
          <TextInput
            type="number"
            value={widget[key('bucketSize')] ?? ''}
            onChange={(v) => set({ [key('bucketSize')]: Number(v) || null })}
            placeholder={grain === 'prefix' ? '3' : '100'}
          />
        </Field>
      )}
      {needs === 'breaks' && (
        <Field label="Breakpoints" className="w-44" hint="Comma separated.">
          <TextInput
            value={widget[key('bucketBreaks')] ?? ''}
            onChange={(v) => set({ [key('bucketBreaks')]: v })}
            placeholder="0, 100, 250"
          />
        </Field>
      )}
    </>
  )
}

/**
 * What may scroll, and how much room a category gets.
 *
 * Both halves are the admin's call. Squashing forty bars into the height of
 * twelve is a bad default but a legitimate choice -- a wall display nobody
 * can walk up to would rather have the shape than the detail -- and a chart
 * of twelve categories only ever scrolls because somebody asked for wider
 * bars, which is the lever this exposes.
 */
export function ScrollEditor({ widget, set, horizontal = false, hasLegend = true }) {
  const chartOn = widget.scrollChart !== false
  const legendOn = widget.scrollLegend !== false

  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      <p className="mb-1 text-[11px] font-medium text-slate-500">
        Scrolling <span className="font-normal text-slate-400">(when there is more than fits)</span>
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div className="pb-1.5">
          <Toggle
            checked={chartOn}
            onChange={(v) => set({ scrollChart: v })}
            label={horizontal ? 'Chart scrolls down' : 'Chart scrolls across'}
          />
        </div>
        {chartOn && (
          <Field
            label={horizontal ? 'Height per bar' : 'Width per bar'}
            className="w-36"
            hint="Pixels. Blank uses the default."
          >
            <TextInput
              type="number"
              value={widget.categorySize ?? ''}
              onChange={(v) => set({ categorySize: Number(v) || null })}
            />
          </Field>
        )}
        {hasLegend && (
          <>
            <div className="pb-1.5">
              <Toggle checked={legendOn} onChange={(v) => set({ scrollLegend: v })} label="Legend scrolls" />
            </div>
            {legendOn && (
              <Field label="Legend height" className="w-32" hint="Pixels.">
                <TextInput
                  type="number"
                  value={widget.legendMax ?? ''}
                  onChange={(v) => set({ legendMax: Number(v) || null })}
                />
              </Field>
            )}
          </>
        )}
      </div>

      <p className="mt-1 text-[10px] text-slate-400">
        {chartOn ? (
          <>
            A chart only outgrows its card when its categories need more room than there is — so if it is not
            scrolling, either there are few enough to fit (raise <strong>{horizontal ? 'height' : 'width'} per bar
            </strong>) or the cap is hiding the rest (<strong>Max bars/slices</strong> above — set it to 0 for every
            category). Given the room, every bar is also labelled.
          </>
        ) : (
          <>Off: every category is squeezed into the card, however many there are.</>
        )}
      </p>
    </div>
  )
}

/**
 * How a list of groups is ordered.
 *
 * Two of the options need a second answer -- WHICH column, and how a group's
 * many rows become the one value it sorts on -- so those selects appear only
 * once such an option is chosen. Showing them always would put two dead
 * boxes on every chart in the app.
 *
 * See lib/groupSort.js for why a reducer has to be asked for at all.
 */
export function SortFields({ widget, cols, set, className = 'w-44', label = 'Sort by' }) {
  const sort = widget.sort || 'value_desc'
  return (
    <>
      <Field label={label} className={className}>
        <Select value={sort} onChange={(v) => set({ sort: v })} options={GROUP_SORTS} />
      </Field>
      {sortsByColumn(sort) && (
        <>
          <Field label="Order column" className={className}>
            <Select
              value={widget.sortColumn || ''}
              onChange={(v) => set({ sortColumn: v })}
              options={cols}
              placeholder="— column —"
            />
          </Field>
          <Field label="Read as" className={className} hint="A group is many rows; this picks the one it sorts on.">
            <Select
              value={widget.sortReducer || DEFAULT_REDUCER}
              onChange={(v) => set({ sortReducer: v })}
              options={SORT_REDUCERS}
            />
          </Field>
        </>
      )}
    </>
  )
}

/**
 * Fixed colours for the values that have a meaning.
 *
 * Red for "Cancelled" is not decoration -- a reader who has learned the
 * colour reads the chart without the legend. That only works if the colour
 * belongs to the VALUE, so a pin here beats the chart's colour mode, holds
 * across every chart it is set on, and survives filtering.
 *
 * Anything unpinned takes a palette colour, and keeps it: see
 * lib/valueColors.js for what "keeps" means when the data is filtered.
 */
export function ValueColorEditor({ widget, set }) {
  const rules = widget.seriesColors || []
  const ops = listOps(rules, (next) => set({ seriesColors: next }))
  const clashes = clashingPins(rules)

  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-[11px] font-medium text-slate-500">
          Fixed colours <span className="font-normal text-slate-400">(by value — optional)</span>
        </p>
        <Btn onClick={() => ops.add({ id: uid('sc'), value: '', color: nextPinColor(rules, widget.palette) })}>
          <Plus size={11} /> Add
        </Btn>
      </div>

      {rules.length === 0 && (
        <p className="py-1 text-[10px] text-slate-400">
          None — every value takes the next palette colour. Pin one where the colour carries meaning: red for
          Cancelled, green for Delivered.
        </p>
      )}

      <div className="space-y-1.5">
        {rules.map((rule, i) => (
          <div key={rule.id || i} className="flex flex-wrap items-center gap-1.5">
            <TextInput
              value={rule.value}
              onChange={(v) => ops.update(rule.id, { value: v })}
              placeholder="The value, e.g. Cancelled"
              className="w-52"
            />
            <input
              type="color"
              value={rule.color || PALETTE[0]}
              onChange={(e) => ops.update(rule.id, { color: e.target.value })}
              className="h-[30px] w-10 rounded-lg border border-slate-200"
            />
            <div className="ml-auto">
              <RowControls
                onUp={() => ops.move(i, -1)}
                onDown={() => ops.move(i, 1)}
                onDelete={() => ops.remove(rule.id)}
                isFirst={i === 0}
                isLast={i === rules.length - 1}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Two values painted the same colour is not a crash -- it is worse: a
          chart that reads fine and means nothing. Which of the two should
          move is the admin's call, so this says it rather than renumbering. */}
      {clashes.map((names, i) => (
        <p key={i} className="mt-1 rounded bg-amber-50 px-2 py-1 text-[10px] text-amber-700">
          {names.join(' and ')} are pinned to the same colour — on one chart they’ll be impossible to tell apart.
        </p>
      ))}

      <div className="mt-1.5 border-t border-slate-200 pt-1.5">
        <Toggle
          checked={widget.lockColors !== false}
          onChange={(v) => set({ lockColors: v })}
          label="Keep each value’s colour when filtered"
        />
        <p className="mt-1 text-[10px] text-slate-400">
          {widget.lockColors === false ? (
            <>
              Off: colours are handed out by position, so filtering the page shifts every colour up as categories
              drop out.
            </>
          ) : (
            <>
              Filtering narrows the chart without repainting it — a value keeps the colour it had before the filter,
              so two charts of the same column agree with each other. Pins above are matched on the value, ignoring
              case and surrounding spaces. “Other” is always grey, so a roll-up never looks like a category of its
              own.
            </>
          )}
        </p>
      </div>
    </div>
  )
}

/**
 * Picks any number of columns for one pivot axis, in order.
 *
 * Order matters and is therefore explicit: "Region then DSE" and "DSE then
 * Region" produce the same counts but read as completely different reports,
 * so chosen columns are listed in sequence with move controls rather than
 * left as an unordered set of ticks.
 */
function AxisColumns({ label, hint, chosen, cols, onChange }) {
  const list = chosen || []
  const available = cols.filter((c) => !list.includes(c))

  const move = (index, delta) => {
    const target = index + delta
    if (target < 0 || target >= list.length) return
    const next = [...list]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-slate-500">{label}</span>

      <div className="space-y-1">
        {list.map((column, i) => (
          <div key={column} className="flex items-center gap-1">
            <span className="w-4 text-center text-[10px] text-slate-400">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate rounded border border-slate-200 bg-white px-2 py-1 text-[11px]">
              {column}
            </span>
            <button
              onClick={() => move(i, -1)}
              disabled={i === 0}
              className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-25"
              title="Move up"
            >
              <ChevronUp size={12} />
            </button>
            <button
              onClick={() => move(i, 1)}
              disabled={i === list.length - 1}
              className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-25"
              title="Move down"
            >
              <ChevronDown size={12} />
            </button>
            <button
              onClick={() => onChange(list.filter((c) => c !== column))}
              className="text-slate-300 hover:text-rose-500"
              title="Remove"
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>

      <Select
        value=""
        onChange={(v) => v && onChange([...list, v])}
        options={[{ value: '', label: list.length ? '+ add another…' : '— pick a column —' }, ...available]}
        className="mt-1"
      />
      {hint && <span className="mt-1 block text-[10px] text-slate-400">{hint}</span>}
    </div>
  )
}

/**
 * Rules that swap the row axis when the page's controls say so.
 *
 * The row axis of a pivot is the question it answers, and "by branch"
 * and "by salesman" are the same table with one column changed. Two
 * widgets side by side is the alternative, and the second one is the
 * one nobody keeps in step.
 *
 * The rules are the ADMIN's; the controls are the reader's. Nothing
 * here puts a column picker on the dashboard -- that would be a pivot
 * builder, and a dashboard that turns into one has stopped being a
 * dashboard. The reader presses the buttons that were already there.
 */
function RowRulesEditor({ widget, cols, controls, set }) {
  const rules = rowRulesOf(widget)
  const byId = Object.fromEntries((controls || []).map((c) => [c.id, c]))

  const write = (next) => set({ [ROW_RULES]: next })
  const update = (id, patch) => write(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  return (
    <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      <div className="flex items-center gap-2">
        <p className="text-[11px] font-medium text-slate-500">
          Group the rows differently when a control says so
        </p>
        <Btn
          className="ml-auto"
          onClick={() => write([...rules, newRowRule()])}
          disabled={rules.length >= MAX_ROW_RULES}
        >
          <Plus size={12} /> Add rule
        </Btn>
      </div>

      {rules.length === 0 && (
        <p className="mt-1 text-[10px] leading-snug text-slate-400">
          Nothing set — the table always groups by the columns above. A rule lets it re-ask itself: “while the
          Region chips are in use, group by salesman instead”. The first rule that fits wins, and if none fits the
          table is exactly what it is now.
        </p>
      )}

      {rules.map((rule, index) => {
        const problem = ruleProblem(rule, byId)
        return (
          <div key={rule.id} className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">
                {index + 1}
              </span>
              <TextInput
                value={rule.label}
                onChange={(v) => update(rule.id, { label: v })}
                placeholder="What to call this grouping (optional)"
                className="!py-1 !text-[11px]"
              />
              <button
                onClick={() => write(rules.filter((r) => r.id !== rule.id))}
                className="shrink-0 rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                aria-label="Delete this rule"
              >
                <Trash2 size={13} />
              </button>
            </div>

            {/* What it groups by. The same picker the fixed axis uses,
                so the two cannot mean different things. */}
            <div className="mt-1.5">
              <AxisColumns
                label="Group by"
                hint="While this rule is in force."
                chosen={rule.columns}
                cols={cols}
                onChange={(next) => update(rule.id, { columns: next })}
              />
            </div>

            {/* When. */}
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">While</span>
              <Select
                value={rule.match}
                onChange={(v) => update(rule.id, { match: v })}
                options={[
                  { value: 'all', label: 'all of these' },
                  { value: 'any', label: 'any of these' },
                ]}
                className="!py-1 !text-[11px]"
              />
              <Btn
                className="ml-auto"
                onClick={() => update(rule.id, { when: [...rule.when, newRowCondition()] })}
              >
                <Plus size={11} /> Condition
              </Btn>
            </div>

            {rule.when.map((condition, i) => (
              <div key={i} className="mt-1 flex flex-wrap items-center gap-1.5">
                <Select
                  value={condition.control}
                  onChange={(v) =>
                    update(rule.id, {
                      when: rule.when.map((c, j) => (j === i ? { ...c, control: v } : c)),
                    })
                  }
                  options={(controls || []).map((c) => ({
                    value: c.id,
                    label: c.label || c.column || c.kind,
                  }))}
                  placeholder="— which control —"
                  className="!py-1 !text-[11px]"
                />
                <Select
                  value={condition.test}
                  onChange={(v) =>
                    update(rule.id, {
                      when: rule.when.map((c, j) => (j === i ? { ...c, test: v } : c)),
                    })
                  }
                  options={ROW_TESTS}
                  className="!py-1 !text-[11px]"
                />
                {testNeedsValue(condition.test) && (
                  <TextInput
                    value={condition.value}
                    onChange={(v) =>
                      update(rule.id, {
                        when: rule.when.map((c, j) => (j === i ? { ...c, value: v } : c)),
                      })
                    }
                    placeholder="value"
                    className="w-32 !py-1 !text-[11px]"
                  />
                )}
                <button
                  onClick={() =>
                    update(rule.id, { when: rule.when.filter((_, j) => j !== i) })
                  }
                  className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                  aria-label="Delete this condition"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}

            {/* Said here rather than discovered on the page, where the
                only symptom is a table that never changes. */}
            {problem && (
              <p className="mt-1.5 rounded bg-amber-50 px-1.5 py-1 text-[10px] text-amber-700">{problem}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function PivotEditor({ widget, cols, set, pageControls = [] }) {
  // Back-compat: a pivot saved before multi-column support has the single
  // props, which are simply the one-element case.
  const rowColumns = widget.rowColumns?.length ? widget.rowColumns : [widget.rowColumn].filter(Boolean)
  const colColumns = widget.colColumns?.length ? widget.colColumns : [widget.colColumn].filter(Boolean)
  const totalsOnly = widget.display === 'totals'
  const [part, setPart] = useState('layout')

  return (
    <div className="space-y-2">
      <SectionTabs
        active={part}
        onPick={setPart}
        sections={[
          { key: 'layout', label: 'Layout', hint: 'What shape the table is, and what it counts' },
          {
            key: 'axes',
            label: 'Axes',
            badge: rowColumns.length + colColumns.length + rowRulesOf(widget).length,
            hint: 'The columns down the side and across the top, and when the rows change',
          },
          {
            key: 'values',
            label: 'Values',
            badge: totalsOnly ? (widget.measures || []).length : 0,
            hint: 'Several numbers beside each group',
          },
        ]}
      />

      {part === 'values' && <MeasuresEditor widget={widget} cols={cols} set={set} />}

      {part === 'layout' && (
      <>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
        <Field
          label="Show as"
          hint={
            totalsOnly
              ? 'One column per level, parent values merged down their children.'
              : 'The full rows × columns grid.'
          }
        >
          <Select
            value={widget.display || 'matrix'}
            onChange={(v) => set({ display: v })}
            options={[
              { value: 'matrix', label: 'Full matrix (rows × columns)' },
              { value: 'totals', label: 'Grouped list (no column axis)' },
            ]}
          />
        </Field>
        <Field label="Calculation">
          <Select value={widget.aggregation || 'count'} onChange={(v) => set({ aggregation: v })} options={AGGREGATIONS} />
        </Field>
        <Field label="Value column">
          <Select
            value={widget.column || ''}
            onChange={(v) => set({ column: v })}
            options={cols}
            placeholder="— column —"
            disabled={!aggNeedsColumn(widget.aggregation || 'count')}
          />
        </Field>
        {/* Figures, or shares of a total -- see lib/pivotShowAs.js. */}
        <Field
          label="Show the numbers as"
          hint={
            showAsOf({ ...widget, showAs: 'pct_total' }) === 'value'
              ? 'Shares need a figure that adds up (a count or a sum).'
              : 'Shading still follows the figure.'
          }
        >
          <Select
            value={widget.showAs || 'value'}
            onChange={(v) => set({ showAs: v })}
            options={PIVOT_SHOW_AS.filter((o) => !(totalsOnly && o.matrixOnly))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Max rows">
            <TextInput type="number" value={widget.maxRows ?? 25} onChange={(v) => set({ maxRows: Number(v) || 25 })} />
          </Field>
          {totalsOnly ? (
            <Field label="Max groups" hint="Top-level only. 0 = all.">
              <TextInput
                type="number"
                value={widget.maxGroups ?? 0}
                onChange={(v) => set({ maxGroups: Number(v) || 0 })}
              />
            </Field>
          ) : (
            <Field label="Max cols">
              <TextInput type="number" value={widget.maxCols ?? 12} onChange={(v) => set({ maxCols: Number(v) || 12 })} />
            </Field>
          )}
        </div>
      </div>

      {totalsOnly && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
          <SortFields widget={widget} cols={cols} set={set} className="w-52" label="Sort each level by" />
          <Field label="Heading for the value column" className="w-48">
            <TextInput value={widget.valueLabel || ''} onChange={(v) => set({ valueLabel: v })} placeholder="Total" />
          </Field>
          <div className="flex flex-col gap-1 pb-1.5">
            <Toggle
              checked={widget.showBars !== false}
              onChange={(v) => set({ showBars: v })}
              label="Proportional bar behind each number"
            />
            <Toggle
              checked={!!widget.showGroupTotals}
              onChange={(v) => set({ showGroupTotals: v })}
              label="Group subtotal under each merged cell"
            />
          </div>
        </div>
      )}

      </>
      )}

      {part === 'axes' && (
      <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <AxisColumns
          label="Rows (down the side)"
          hint="Several columns cross into one row each — “West › Ravi”."
          chosen={rowColumns}
          cols={cols}
          onChange={(next) => set({ rowColumns: next, rowColumn: next[0] || '' })}
        />
        {!totalsOnly && (
          <AxisColumns
            label="Columns (across the top)"
            hint="Leave empty, or switch to “Totals only”, for a ranked list."
            chosen={colColumns}
            cols={cols}
            onChange={(next) => set({ colColumns: next, colColumn: next[0] || '' })}
          />
        )}
      </div>

      <PivotBuckets columns={[...rowColumns, ...colColumns]} widget={widget} set={set} />

      {/* The row axis is a question, and it can be several. See
          lib/pivotRows.js. */}
      <RowRulesEditor
        widget={widget}
        cols={cols}
        controls={[...(pageControls || []), ...(widget.controls || [])]}
        set={set}
      />
      </>
      )}
    </div>
  )
}

/**
 * Several value columns down one grouped list.
 *
 * A grouped pivot -- Region › DSE, and a number -- invites a question the
 * single number cannot answer: not "the same number again" but "how many,
 * worth how much, over how many days". Three DIFFERENT measurements of the
 * same groups, side by side.
 *
 * Only offered where there is no column axis. A matrix already spends its
 * width on the columns, and a second number in every cell of one is not a
 * table anybody can read.
 *
 * The list starts EMPTY, and empty means the single aggregation the widget
 * already had -- so a pivot nobody has touched renders exactly as it did,
 * through the same code path, with a list of one.
 */
function MeasuresEditor({ widget, cols, set }) {
  const measures = widget.measures || []
  const ops = listOps(measures, (next) => set({ measures: next }))

  // A matrix already spends its width on the column axis, and a second
  // number in every cell of one is not a table anybody can read. Saying so
  // -- and offering the switch -- beats hiding the button and leaving an
  // admin to work out why the feature they read about is not there.
  if (widget.display !== 'totals') {
    return (
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <p className="text-[11px] text-slate-500">
          Several value columns need the <strong>grouped list</strong>: a matrix already spends its width on the
          columns across the top, and a second number in every cell of one is not a table anybody can read.
        </p>
        <Btn className="mt-1.5" onClick={() => set({ display: 'totals' })}>
          Switch to the grouped list
        </Btn>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-slate-500">
          Value columns <span className="font-normal text-slate-400">(one per number you want beside the groups)</span>
        </p>
        <Btn onClick={() => ops.add(emptyMeasure(widget, measures.length))}>
          <Plus size={11} /> Add value column
        </Btn>
      </div>

      {measures.length === 0 && (
        <p className="py-1 text-[10px] text-slate-400">
          None — the list shows the one calculation set under <strong>Layout</strong>. Add columns here when the
          question is “how many, worth how much, over how many days” rather than one number three times.
        </p>
      )}

      <div className="space-y-1.5">
        {measures.map((measure, i) => {
          const setM = (patch) => ops.update(measure.id, patch)
          const needsColumn = aggNeedsColumn(measure.aggregation || 'count')
          return (
            <div key={measure.id || i} className="flex flex-wrap items-center gap-1.5">
              <Select
                value={measure.aggregation || 'count'}
                onChange={(v) => setM({ aggregation: v })}
                options={AGGREGATIONS}
                className="w-52"
              />
              <Select
                value={measure.column || ''}
                onChange={(v) => setM({ column: v })}
                options={cols}
                placeholder={needsColumn ? '— pick a column —' : 'not used'}
                disabled={!needsColumn}
                className="w-40"
              />
              <TextInput
                value={measure.label || ''}
                onChange={(v) => setM({ label: v })}
                placeholder={defaultMeasureLabel(measure)}
                className="w-40"
              />
              <Select
                value={measure.format || 'comma'}
                onChange={(v) => setM({ format: v })}
                options={NUMBER_FORMATS}
                className="w-40"
              />
              {/* Filtered or not, per value: "present today" follows the
                  date, "headcount" does not. Unset is "all", which is what
                  every value did before -- and removing the choice stores
                  nothing, rather than the word for the default. */}
              <Select
                value={measureFilters(measure)}
                onChange={(v) => setM({ filters: v === 'all' ? undefined : v })}
                options={MEASURE_FILTERS}
                className="w-44"
              />
              <div className="ml-auto">
                <RowControls
                  onUp={() => ops.move(i, -1)}
                  onDown={() => ops.move(i, 1)}
                  onDelete={() => ops.remove(measure.id)}
                  isFirst={i === 0}
                  isLast={i === measures.length - 1}
                />
              </div>
            </div>
          )
        })}
      </div>

      {measures.length > 0 && (
        <p className="mt-1 text-[10px] text-slate-400">
          The <strong>first</strong> one orders the rows and is what the bar behind the number is drawn from — a bar
          drawn from one scale under a number from another would be a lie about both. Blank labels take a sensible
          name (“Sum of Amount”). The footer re-works each total out over the rows shown rather than adding the
          column up, because a column of averages does not add up to an average.
        </p>
      )}
      {measures.length > 0 && (
        <p className="mt-1 text-[10px] text-slate-400">
          <strong>Filters</strong> is per value. <em>Ignores page filters</em> leaves out the page's dates, dropdowns
          and drill-downs but keeps this widget's own rule; <em>Ignores all filters</em> counts every row of the tab.
          So “Present” can follow the date while “Headcount” stays put. A group shows if any value has rows for it —
          a department with nobody present still shows its headcount beside a 0.
        </p>
      )}
    </div>
  )
}

/**
 * A bucket per pivot column, rather than one for the axis.
 *
 * A "Region / Sold" axis wants the region as it is and the date by month --
 * one setting for the pair would force the wrong answer on one of them.
 */
export function PivotBuckets({ columns, widget, set }) {
  const buckets = widget.buckets || {}
  const used = columns.filter(Boolean)
  if (used.length === 0) return null

  const setFor = (column, patch) =>
    set({ buckets: { ...buckets, [column]: { ...(buckets[column] || {}), ...patch } } })

  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      <p className="mb-1 text-[11px] font-medium text-slate-500">
        Bucket a column <span className="font-normal text-slate-400">(optional, per column)</span>
      </p>
      <div className="space-y-1.5">
        {used.map((column) => {
          const spec = buckets[column] || {}
          const needs = bucketNeeds(spec.bucket)
          return (
            <div key={column} className="flex flex-wrap items-center gap-1.5">
              <span className="w-32 shrink-0 truncate text-[11px] text-slate-600">{column}</span>
              <Select
                value={spec.bucket || ''}
                onChange={(v) => setFor(column, { bucket: v })}
                options={DATE_BUCKETS}
                className="w-56"
              />
              {needs === 'size' && (
                <TextInput
                  type="number"
                  value={spec.bucketSize ?? ''}
                  onChange={(v) => setFor(column, { bucketSize: Number(v) || null })}
                  placeholder={spec.bucket === 'prefix' ? 'chars' : 'band'}
                  className="w-20"
                />
              )}
              {needs === 'breaks' && (
                <TextInput
                  value={spec.bucketBreaks ?? ''}
                  onChange={(v) => setFor(column, { bucketBreaks: v })}
                  placeholder="0, 100, 250"
                  className="w-36"
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function GaugeEditor({ widget, cols, tabs, tabHeaders, set }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="Calculation">
          <Select value={widget.aggregation || 'count'} onChange={(v) => set({ aggregation: v })} options={AGGREGATIONS} />
        </Field>
        <Field label="Column">
          <Select
            value={widget.column || ''}
            onChange={(v) => set({ column: v })}
            options={cols}
            placeholder="— column —"
            disabled={!aggNeedsColumn(widget.aggregation || 'count')}
          />
        </Field>
        <Field label={widget.lowerIsBetter ? 'Ceiling' : 'Target'} hint={widget.lowerIsBetter ? 'Value should stay under this' : 'The number this should reach'}>
          <TextInput type="number" value={widget.target} onChange={(v) => set({ target: v })} placeholder="1000" />
        </Field>
        <Field label="Icon">
          <EmojiPicker value={widget.icon} onChange={(v) => set({ icon: v })} placeholder="🎯" />
        </Field>
        <Field label="Colour">
          <input
            type="color"
            value={widget.color || PALETTE[0]}
            onChange={(e) => set({ color: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
        <div className="col-span-2 flex items-end pb-1.5">
          <Toggle
            checked={widget.lowerIsBetter}
            onChange={(v) => set({ lowerIsBetter: v })}
            label="Lower is better (e.g. pending count, avg. days to close)"
          />
        </div>
      </div>

      <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[11px] font-medium text-indigo-700">Only count rows where — optional</p>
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
      </div>
    </div>
  )
}

// =====================================================================
// Activity Feed editor
// =====================================================================
export function ActivityFeedEditor({ widget, cols, set }) {
  const subtitle = widget.subtitleColumns || []
  const toggleSubtitle = (col) => {
    const next = subtitle.includes(col) ? subtitle.filter((c) => c !== col) : [...subtitle, col]
    set({ subtitleColumns: next })
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="Date column" hint="Newest first">
          <Select value={widget.dateColumn || ''} onChange={(v) => set({ dateColumn: v })} options={cols} placeholder="— pick a date column —" />
        </Field>
        <Field label="Title column" hint="Shown as the headline of each entry">
          <Select value={widget.titleColumn || ''} onChange={(v) => set({ titleColumn: v })} options={cols} placeholder="— column —" />
        </Field>
        <Field label="Show last">
          <TextInput type="number" value={widget.limit || 15} onChange={(v) => set({ limit: Number(v) || 15 })} />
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

      <div>
        <p className="mb-1 text-[11px] font-medium text-slate-500">Subtitle columns (shown under the title, optional)</p>
        <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-2 md:grid-cols-3">
          {cols.map((col) => (
            <label key={col} className="flex items-center gap-1.5 text-[11px]">
              <input type="checkbox" checked={subtitle.includes(col)} onChange={() => toggleSubtitle(col)} />
              <span className="truncate">{col}</span>
            </label>
          ))}
        </div>
      </div>

      <p className="text-[10px] text-slate-400">
        By default this feed ignores page filters, so it always shows the latest activity even when something else on
        the dashboard is filtered. Untick "Ignore filters" below to make it follow the page instead.
      </p>
    </div>
  )
}

// =====================================================================
// Scorecard editor
// =====================================================================
export function ScorecardEditor({ widget, tabs, tabHeaders, set }) {
  const cols = tabHeaders?.[widget.tab] || []

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="Calculation">
          <Select value={widget.aggregation || 'count'} onChange={(v) => set({ aggregation: v })} options={AGGREGATIONS} />
        </Field>
        <Field label="Value column">
          <Select
            value={widget.column || ''}
            onChange={(v) => set({ column: v })}
            options={cols}
            placeholder="— column —"
            disabled={!aggNeedsColumn(widget.aggregation || 'count')}
          />
        </Field>
        <Field label="Number format">
          <Select value={widget.format || 'comma'} onChange={(v) => set({ format: v })} options={NUMBER_FORMATS} />
        </Field>
        <div className="flex items-end pb-1.5">
          <Toggle checked={widget.lowerIsBetter} onChange={(v) => set({ lowerIsBetter: v })} label="Lower is better" />
        </div>
      </div>

      {['A', 'B'].map((side) => (
        <div key={side} className="rounded-lg border border-slate-200 bg-slate-50/50 p-2">
          <div className="mb-1.5 grid grid-cols-2 gap-2 md:grid-cols-3">
            <Field label={`Side ${side} label`}>
              <TextInput
                value={widget[`label${side}`]}
                onChange={(v) => set({ [`label${side}`]: v })}
                placeholder={side === 'A' ? 'This Month' : 'Last Month'}
              />
            </Field>
            <Field label="Colour">
              <input
                type="color"
                value={widget[`color${side}`] || (side === 'A' ? PALETTE[0] : '#94A3B8')}
                onChange={(e) => set({ [`color${side}`]: e.target.value })}
                className="h-[30px] w-full rounded-lg border border-slate-200"
              />
            </Field>
            <Field label="Match" className="w-28">
              <Select
                value={widget[`match${side}`] || 'all'}
                onChange={(v) => set({ [`match${side}`]: v })}
                options={[
                  { value: 'all', label: 'ALL (AND)' },
                  { value: 'any', label: 'ANY (OR)' },
                ]}
              />
            </Field>
          </div>
          <ConditionBuilder
            name={widget[`conditions${side}Name`]}
            onName={(v) => set({ [`conditions${side}Name`]: v })}
            conditions={widget[`conditions${side}`] || []}
            match={widget[`match${side}`] || 'all'}
            tabs={[widget.tab]}
            tabHeaders={tabHeaders}
            onChange={(conditions) => set({ [`conditions${side}`]: conditions })}
            compact
          />
        </div>
      ))}
    </div>
  )
}
