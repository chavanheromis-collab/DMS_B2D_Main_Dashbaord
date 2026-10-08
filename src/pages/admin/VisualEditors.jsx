import { AGGREGATIONS, NUMBER_FORMATS, aggNeedsColumn } from '../../lib/config'
import { SPARK_GRAINS } from '../../lib/kpiValue'
import { PACE_PERIODS, TILE_SORTS, ageingBands } from '../../lib/visualWidgets'
import { Field, Select, TextInput, Toggle } from './ui.jsx'

// =====================================================================
// Editors for the ageing ladder, target pace and tile board
// =====================================================================

/** What is measured: the calculation, its column, and how it is written. */
function Measure({ widget, cols, set }) {
  const agg = widget.aggregation || 'count'
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
      <Field label="Calculation">
        <Select value={agg} onChange={(v) => set({ aggregation: v })} options={AGGREGATIONS} />
      </Field>
      <Field label="Of column">
        <Select
          value={widget.column || ''}
          onChange={(v) => set({ column: v })}
          options={cols}
          placeholder="— column —"
          disabled={!aggNeedsColumn(agg)}
        />
      </Field>
      <Field label="Number format">
        <Select value={widget.format || 'comma'} onChange={(v) => set({ format: v })} options={NUMBER_FORMATS} />
      </Field>
    </div>
  )
}

export function AgeingEditor({ widget, cols, set }) {
  const bands = ageingBands(widget.bands)
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Field label="Waiting since (date column)" hint="Stock-in date, enquiry date, due date…">
          <Select value={widget.dateColumn || ''} onChange={(v) => set({ dateColumn: v })} options={cols} placeholder="— date column —" />
        </Field>
        <Field label="Done when filled" hint="Rows with something here are finished and not counted. Blank counts every row.">
          <Select
            value={widget.closedColumn || ''}
            onChange={(v) => set({ closedColumn: v })}
            options={[{ value: '', label: 'Count every row' }, ...cols]}
          />
        </Field>
        <Field label="Name the oldest by">
          <Select
            value={widget.labelColumn || ''}
            onChange={(v) => set({ labelColumn: v })}
            options={[{ value: '', label: '— none —' }, ...cols]}
          />
        </Field>
        <Field label="Age bands (days)" hint={`Gives: ${bands.map((b) => b.label).join(' · ')}`}>
          <TextInput value={widget.bands ?? '7, 15, 30, 60, 90'} onChange={(v) => set({ bands: v })} placeholder="7, 15, 30, 60, 90" />
        </Field>
        <Field label="Alarm after (days)" hint="Counted in red as “over N days”. Blank for none.">
          <TextInput
            type="number"
            value={widget.stuckDays ?? ''}
            onChange={(v) => set({ stuckDays: v === '' ? null : Number(v) })}
            placeholder="60"
          />
        </Field>
      </div>
      <Measure widget={widget} cols={cols} set={set} />
      <p className="text-[10px] text-slate-500">Clicking a band filters the page to the rows that old.</p>
    </div>
  )
}

export function PaceEditor({ widget, cols, set }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="Count by date column">
          <Select value={widget.dateColumn || ''} onChange={(v) => set({ dateColumn: v })} options={cols} placeholder="— date column —" />
        </Field>
        <Field label="Period">
          <Select value={widget.period || 'month'} onChange={(v) => set({ period: v })} options={PACE_PERIODS} />
        </Field>
        <Field label="Target" hint="For the whole period. Blank shows the pace without one.">
          <TextInput type="number" value={widget.target ?? ''} onChange={(v) => set({ target: v })} placeholder="e.g. 300" />
        </Field>
        <Field label="Colour">
          <input
            type="color"
            value={widget.color || '#4F46E5'}
            onChange={(e) => set({ color: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
      </div>
      <Toggle
        checked={widget.skipSundays !== false}
        onChange={(v) => set({ skipSundays: v })}
        label="Sundays are not working days (pace counts working days only)"
      />
      <Measure widget={widget} cols={cols} set={set} />
    </div>
  )
}

export function TileBoardEditor({ widget, cols, set }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="One tile per">
          <Select value={widget.groupBy || ''} onChange={(v) => set({ groupBy: v })} options={cols} placeholder="— column —" />
        </Field>
        <Field label="Order">
          <Select value={widget.sort || 'value_desc'} onChange={(v) => set({ sort: v })} options={TILE_SORTS} />
        </Field>
        <Field label="Most tiles" hint="0 = all of them.">
          <TextInput type="number" value={widget.maxTiles ?? 12} onChange={(v) => set({ maxTiles: Number(v) || 0 })} />
        </Field>
        <Field label="Colour">
          <input
            type="color"
            value={widget.color || '#4F46E5'}
            onChange={(e) => set({ color: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
        <Field label="Trend line by" hint="A small line per tile along a date column.">
          <Select
            value={widget.sparkColumn || ''}
            onChange={(v) => set({ sparkColumn: v })}
            options={[{ value: '', label: 'No trend line' }, ...cols]}
          />
        </Field>
        {widget.sparkColumn && (
          <Field label="Each point is">
            <Select value={widget.sparkGrain || 'week'} onChange={(v) => set({ sparkGrain: v })} options={SPARK_GRAINS} />
          </Field>
        )}
      </div>
      <Measure widget={widget} cols={cols} set={set} />
      <p className="text-[10px] text-slate-500">
        The top quarter gets a green edge, the bottom quarter a red one. Clicking a tile filters the page to it.
      </p>
    </div>
  )
}
