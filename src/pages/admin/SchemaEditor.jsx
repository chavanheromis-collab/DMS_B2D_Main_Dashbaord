import { AGGREGATIONS, NUMBER_FORMATS, aggNeedsColumn } from '../../lib/config'
import { VISUALS } from '../../lib/visualRegistry'
import { Field, Select, TextInput, Toggle } from './ui.jsx'

/**
 * The form for any of the decision visuals, built from its spec in
 * lib/moreVisuals.js or lib/extraVisuals.js -- so a field added there is a field here, with no
 * second list to keep in step.
 */
export default function SchemaEditor({ widget, cols, set }) {
  const spec = VISUALS[widget.type]
  if (!spec) return null
  const shown = spec.fields.filter((f) => !f.showIf || Object.entries(f.showIf).every(([k, v]) => (widget[k] ?? '') === v))

  const measures = shown.filter((f) => f.kind === 'measure')
  const toggles = shown.filter((f) => f.kind === 'toggle')
  const lists = shown.filter((f) => f.kind === 'columns')
  const plain = shown.filter((f) => f.kind !== 'measure' && f.kind !== 'toggle' && f.kind !== 'columns')

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-slate-500">{spec.hint}</p>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {plain.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            {f.kind === 'date' || f.kind === 'group' || f.kind === 'column' ? (
              <Select
                value={widget[f.key] || ''}
                onChange={(v) => set({ [f.key]: v })}
                options={f.optional ? [{ value: '', label: '— none —' }, ...cols] : cols}
                placeholder={f.optional ? undefined : '— column —'}
              />
            ) : f.kind === 'select' ? (
              <Select value={widget[f.key] ?? f.def ?? ''} onChange={(v) => set({ [f.key]: v })} options={f.options} />
            ) : f.kind === 'number' ? (
              <TextInput
                type="number"
                value={widget[f.key] ?? ''}
                onChange={(v) => set({ [f.key]: v === '' ? '' : Number(v) })}
                placeholder={f.def !== undefined ? String(f.def) : ''}
              />
            ) : (
              <TextInput value={widget[f.key] ?? ''} onChange={(v) => set({ [f.key]: v })} placeholder={f.def !== undefined ? String(f.def) : ''} />
            )}
          </Field>
        ))}
        <Field label="Colour">
          <input
            type="color"
            value={widget.color || '#4F46E5'}
            onChange={(e) => set({ color: e.target.value })}
            className="h-[30px] w-full rounded-lg border border-slate-200"
          />
        </Field>
      </div>

      {lists.map((f) => (
        <ColumnList key={f.key} field={f} value={widget[f.key] || []} cols={cols} onChange={(v) => set({ [f.key]: v })} />
      ))}

      {measures.map((m) => {
        const p = m.prefix || ''
        const aggKey = p ? `${p}Aggregation` : 'aggregation'
        const colKey = p ? `${p}Column` : 'column'
        const fmtKey = p ? `${p}Format` : 'format'
        const agg = widget[aggKey] || 'count'
        return (
          <div key={p || 'm'} className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
            <p className="mb-1 text-[11px] font-medium text-slate-500">{m.label || 'What is measured'}</p>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              <Field label="Calculation">
                <Select value={agg} onChange={(v) => set({ [aggKey]: v })} options={AGGREGATIONS} />
              </Field>
              <Field label="Of column">
                <Select
                  value={widget[colKey] || ''}
                  onChange={(v) => set({ [colKey]: v })}
                  options={cols}
                  placeholder="— column —"
                  disabled={!aggNeedsColumn(agg)}
                />
              </Field>
              <Field label="Written as">
                <Select value={widget[fmtKey] || 'comma'} onChange={(v) => set({ [fmtKey]: v })} options={NUMBER_FORMATS} />
              </Field>
            </div>
          </div>
        )
      })}

      {toggles.map((f) => (
        <Toggle key={f.key} checked={widget[f.key] ?? f.def ?? false} onChange={(v) => set({ [f.key]: v })} label={f.label} />
      ))}
    </div>
  )
}

/** An ordered list of columns -- steps of a journey: add, move, remove. */
function ColumnList({ field, value, cols, onChange }) {
  const list = value.filter(Boolean)
  const move = (i, by) => {
    const next = [...list]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    onChange(next)
  }
  const left = cols.filter((c) => !list.includes(typeof c === 'string' ? c : c.value))
  return (
    <Field label={field.label} hint={field.hint}>
      <div className="flex flex-wrap items-center gap-1.5">
        {list.map((c, i) => (
          <span key={c} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs text-indigo-700">
            <span className="font-semibold text-indigo-400">{i + 1}.</span> {c}
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="px-0.5 disabled:opacity-25" aria-label={`Move ${c} earlier`}>
              ←
            </button>
            <button type="button" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="px-0.5 disabled:opacity-25" aria-label={`Move ${c} later`}>
              →
            </button>
            <button type="button" onClick={() => onChange(list.filter((x) => x !== c))} className="px-0.5 text-rose-500" aria-label={`Remove ${c}`}>
              ×
            </button>
          </span>
        ))}
        <div className="w-44">
          <Select value="" onChange={(v) => v && onChange([...list, v])} options={left} placeholder="+ add a step" />
        </div>
      </div>
    </Field>
  )
}
