import { useMemo, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Plus, Sigma } from 'lucide-react'
import { TextInput } from '../pages/admin/ui.jsx'
import { checkLiveText, hasLiveText, liveFunctionHelp } from '../lib/liveText'

/**
 * A name that can carry live numbers -- a widget's title, a control's or a
 * button's label.
 *
 * Plain text stays plain text. A `{formula}` inside it is worked out over
 * the rows the thing is showing (see lib/liveText.js). The ƒx button opens
 * a builder, so nobody has to learn the syntax to write "Pending (42)":
 * pick what to measure, which column, and insert.
 *
 *   kind     'widget' | 'control' | 'button' -- which shortcuts make sense
 *   columns  the columns it can read, to build with and to check against
 */
const MEASURES = [
  { value: 'count', label: 'Count rows', needs: '', make: () => 'COUNT()' },
  { value: 'countif', label: 'Count rows where…', needs: 'column+value', make: (c, v) => `COUNTIF([${c}] = ${quote(v)})` },
  { value: 'filled', label: 'Count where filled', needs: 'column', make: (c) => `COUNT([${c}])` },
  { value: 'blank', label: 'Count where empty', needs: 'column', make: (c) => `COUNTBLANK([${c}])` },
  { value: 'distinct', label: 'Distinct values', needs: 'column', make: (c) => `DISTINCT([${c}])` },
  { value: 'percent', label: '% of rows where…', needs: 'column+value', make: (c, v) => `PERCENT([${c}] = ${quote(v)})` },
  { value: 'sum', label: 'Sum', needs: 'column', make: (c) => `SUM([${c}])` },
  { value: 'avg', label: 'Average', needs: 'column', make: (c) => `AVG([${c}])` },
  { value: 'max', label: 'Largest', needs: 'column', make: (c) => `MAXOF([${c}])` },
  { value: 'min', label: 'Smallest', needs: 'column', make: (c) => `MINOF([${c}])` },
  { value: 'top', label: 'Most common value', needs: 'column', make: (c) => `TOPVALUE([${c}])` },
  { value: 'latest', label: 'Latest date', needs: 'column', make: (c) => `LATEST([${c}])` },
  { value: 'unfiltered', label: 'Count before filters', needs: '', make: () => 'UNFILTERED(COUNT())' },
]

const FORMATS = [
  { value: '', label: 'Auto' },
  { value: 'comma', label: '1,23,456' },
  { value: 'compact', label: '1.2L / 3.4K' },
  { value: 'lakh', label: '₹12.5 L' },
  { value: 'crore', label: '₹1.25 Cr' },
  { value: 'inr', label: '₹1,23,456' },
  { value: '0.0', label: 'One decimal' },
  { value: '0', label: 'Whole number' },
  { value: 'percent', label: '12%' },
  { value: 'date', label: 'Date' },
]

const quote = (v) => (v !== '' && !Number.isNaN(Number(v)) ? String(v) : `"${String(v ?? '').replace(/"/g, "'")}"`)

export default function LiveTextField({ value, onChange, columns = [], kind = 'widget', className = '', placeholder }) {
  const [open, setOpen] = useState(false)
  const [measure, setMeasure] = useState('count')
  const [column, setColumn] = useState('')
  const [match, setMatch] = useState('')
  const [format, setFormat] = useState('')
  const [help, setHelp] = useState(false)

  const live = hasLiveText(value)
  const problems = useMemo(() => checkLiveText(value, columns), [value, columns])
  const spec = MEASURES.find((m) => m.value === measure) || MEASURES[0]
  const col = column || columns[0] || ''
  const ready = !spec.needs || (col && (spec.needs !== 'column+value' || match !== ''))
  const snippet = ready ? `{${spec.make(col, match)}${format ? ` | ${format}` : ''}}` : ''

  const insert = (piece) => {
    const base = String(value || '')
    onChange(base && !/\s$/.test(base) ? `${base} ${piece}` : `${base}${piece}`)
  }

  // The ones that only make sense on this kind of thing.
  const shortcuts = [
    kind === 'button' && { label: 'Rows it selects', piece: '({MATCHING()})' },
    kind === 'control' && { label: 'What is picked', piece: '· {VALUE()}' },
    { label: 'Row count', piece: '({COUNT()})' },
    { label: 'Shown of total', piece: '({COUNT()} of {UNFILTERED(COUNT())})' },
  ].filter(Boolean)

  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-center gap-1">
        <TextInput value={value} onChange={onChange} placeholder={placeholder} className="min-w-0 flex-1" />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title="Add a live number — a count, a sum, a share — that follows the data"
          className={`shrink-0 rounded-lg border px-1.5 py-1 text-[11px] font-semibold ${
            open || live ? 'border-violet-300 bg-violet-50 text-violet-700' : 'border-slate-200 text-slate-400 hover:text-violet-600'
          }`}
        >
          <Sigma size={12} className="inline" /> ƒx
        </button>
      </div>

      {live && (
        <p className={`mt-0.5 flex items-start gap-1 text-[10px] ${problems.length ? 'text-rose-600' : 'text-emerald-600'}`}>
          {problems.length ? <AlertTriangle size={10} className="mt-px shrink-0" /> : <Check size={10} className="mt-px shrink-0" />}
          <span className="min-w-0 break-words">
            {problems.length ? problems.join(' · ') : 'Live — the numbers follow the data and the filters.'}
          </span>
        </p>
      )}

      {open && (
        <div className="mt-1 space-y-1.5 rounded-lg border border-violet-200 bg-violet-50/60 p-2 text-[11px]">
          <div className="flex flex-wrap gap-1">
            {shortcuts.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => insert(s.piece)}
                className="rounded-full border border-violet-200 bg-white px-2 py-0.5 text-violet-700 hover:bg-violet-100"
              >
                + {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <select value={measure} onChange={(e) => setMeasure(e.target.value)} className="rounded border border-slate-200 bg-white px-1 py-0.5">
              {MEASURES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            {spec.needs && (
              <select value={col} onChange={(e) => setColumn(e.target.value)} className="max-w-[160px] rounded border border-slate-200 bg-white px-1 py-0.5">
                {columns.length === 0 && <option value="">No columns known</option>}
                {columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            {spec.needs === 'column+value' && (
              <input
                value={match}
                onChange={(e) => setMatch(e.target.value)}
                placeholder="equals…"
                className="w-24 rounded border border-slate-200 bg-white px-1 py-0.5"
              />
            )}
            <select value={format} onChange={(e) => setFormat(e.target.value)} className="rounded border border-slate-200 bg-white px-1 py-0.5" title="How the number is written">
              {FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!ready}
              onClick={() => insert(snippet)}
              className="inline-flex items-center gap-0.5 rounded bg-violet-600 px-2 py-0.5 font-semibold text-white disabled:opacity-40"
            >
              <Plus size={11} /> Insert
            </button>
          </div>
          {snippet && <code className="block break-all text-[10px] text-violet-800">{snippet}</code>}

          <p className="text-slate-500">
            Anything in <code>{'{ }'}</code> is a formula over the rows shown — e.g.{' '}
            <code>{'Pending ({COUNTIF([Status] = "Pending")})'}</code> or <code>{'Sales {SUM([Amount]) | lakh}'}</code>.
            Write <code>{'{{'}</code> for a plain brace.
          </p>

          <button type="button" onClick={() => setHelp((h) => !h)} className="inline-flex items-center gap-0.5 text-violet-700 underline">
            <ChevronDown size={11} className={help ? 'rotate-180' : ''} /> Every function
          </button>
          {help && (
            <div className="grid gap-1 sm:grid-cols-2">
              {liveFunctionHelp().map((g) => (
                <div key={g.group}>
                  <p className="font-semibold text-slate-600">{g.group}</p>
                  {g.items.map((f) => (
                    <p key={f.name} className="text-[10px] text-slate-500">
                      {f.hint}
                    </p>
                  ))}
                </div>
              ))}
              <p className="text-[10px] text-slate-500 sm:col-span-2">
                Inside them, every calculated-column function works too: ROUND, IF, DAYSSINCE, CONTAINS, INLASTDAYS…
                Formats after a bar: comma, compact, lakh, crore, inr, percent, 0, 0.0, date, upper.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
