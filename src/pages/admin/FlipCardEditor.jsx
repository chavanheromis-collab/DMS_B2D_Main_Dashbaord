import { useState } from 'react'
import { ChevronDown, ChevronRight, ClipboardList, Copy, Plus, Sparkles, Trash2 } from 'lucide-react'
import { AGGREGATIONS, NUMBER_FORMATS, aggNeedsColumn, uid } from '../../lib/config'
import { looksLikeDateColumn } from '../../lib/dataUtils'
import {
  CALC_OPS,
  CARD_VIEWS,
  DEFAULT_FLIP,
  FACE_LOOKS,
  FLIP_DIRECTIONS,
  FLIP_SPEEDS,
  FLIP_TRIGGERS,
  LINE_ACTIONS,
  LINE_KINDS,
  LINE_TONES,
  SECTION_KINDS,
  STATUS_OPS,
  STATUS_TONES,
  VALUE_PICKS,
  VALUE_SHOWS,
  allLines,
  docketSetup,
  faceOf,
  guessDocket,
  guessLedger,
  guessMatch,
  guessSetup,
  newColumn,
  newLine,
  newSection,
  newStatus,
  quickSetup,
  sectionLabel,
  sectionsOf,
  toneColor,
} from '../../lib/flipCard'
import ConditionBuilder from './ConditionBuilder.jsx'
import EmojiPicker from './EmojiPicker.jsx'
import { Btn, Field, RowControls, SectionTabs, Select, TextInput, Toggle, listOps, optValue } from './ui.jsx'

// =====================================================================
// The Flip Card's form
// =====================================================================
// Quick setup first -- a few dropdowns and one button give a finished card
// -- and everything it made is then ordinary lines to change by hand.

const two = 'grid grid-cols-1 gap-2 sm:grid-cols-2'

/** The columns of the tab a line reads. */
const colsFor = (line, widget, cols, tabHeaders) =>
  !line.tab || line.tab === widget.tab ? cols : tabHeaders?.[line.tab] || []

function QuickSetup({ widget, cols, tabs, tabHeaders, set, onDone }) {
  const here = guessSetup(cols)
  const [q, setQ] = useState(() => ({
    mode: widget.mode || 'one',
    groupBy: widget.groupBy || here.groupBy,
    nameColumn: widget.nameColumn || here.nameColumn,
    totalColumn: here.totalColumn,
    paidTab: widget.tab,
    paidColumn: here.paidColumn,
    paidMatch: '',
    paidDate: here.paidDate,
    format: 'inr',
    detailColumns: [],
  }))
  const put = (patch) => setQ((was) => ({ ...was, ...patch }))
  const away = q.paidTab && q.paidTab !== widget.tab
  const paidCols = away ? tabHeaders?.[q.paidTab] || [] : cols
  const each = q.mode === 'each'
  const ready =
    q.totalColumn && q.paidColumn && (!each || (q.groupBy && (!away || q.paidMatch)))

  const build = () => {
    const used = allLines(widget).length > 0
    if (used && !window.confirm('Replace both sides and the statuses with this setup?')) return
    set(quickSetup({ ...q, tab: widget.tab, isDate: looksLikeDateColumn }))
    onDone()
  }

  return (
    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
        <Sparkles size={13} /> Quick setup — Total, Received, Pending and a status
      </p>
      <div className={two}>
        <Field label="Cards">
          <Select
            value={q.mode}
            onChange={(mode) => put({ mode })}
            options={[
              { value: 'one', label: 'One card for everything' },
              { value: 'each', label: 'One card for each customer / item' },
            ]}
          />
        </Field>
        <Field label="Amount format">
          <Select value={q.format} onChange={(format) => put({ format })} options={NUMBER_FORMATS} />
        </Field>
        {each && (
          <>
            <Field label="One card for each…" hint="The number or ID, rather than a name two people can share.">
              <Select
                value={q.groupBy}
                onChange={(groupBy) => put({ groupBy, ...(away ? { paidMatch: guessMatch(groupBy, paidCols) } : {}) })}
                options={cols}
                placeholder="— pick a column —"
              />
            </Field>
            <Field label="Name shown on the card">
              <Select value={q.nameColumn} onChange={(nameColumn) => put({ nameColumn })} options={cols} placeholder="— same column —" />
            </Field>
          </>
        )}
        <Field label="Total amount column">
          <Select value={q.totalColumn} onChange={(totalColumn) => put({ totalColumn })} options={cols} placeholder="— pick a column —" />
        </Field>
        <Field label="Money received is on tab">
          <Select
            value={q.paidTab}
            onChange={(paidTab) => {
              const next = paidTab === widget.tab ? cols : tabHeaders?.[paidTab] || []
              const g = guessSetup(next)
              put({
                paidTab,
                paidColumn: g.paidColumn,
                paidDate: g.paidDate,
                paidMatch: paidTab === widget.tab ? '' : guessMatch(q.groupBy, next),
              })
            }}
            options={tabs}
          />
        </Field>
        <Field label="Received amount column">
          <Select value={q.paidColumn} onChange={(paidColumn) => put({ paidColumn })} options={paidCols} placeholder="— pick a column —" />
        </Field>
        <Field label="Received date column (optional)">
          <Select value={q.paidDate} onChange={(paidDate) => put({ paidDate })} options={paidCols} placeholder="— none —" />
        </Field>
        {each && away && (
          <Field label={`Which column there matches “${q.groupBy || 'the card'}”?`}>
            <Select value={q.paidMatch} onChange={(paidMatch) => put({ paidMatch })} options={paidCols} placeholder="— pick a column —" />
          </Field>
        )}
        <Field label="Add details to the back (optional)">
          <Select
            value=""
            onChange={(c) => c && put({ detailColumns: [...q.detailColumns, c] })}
            options={cols.filter((c) => !q.detailColumns.includes(c))}
            placeholder="+ add a column"
          />
        </Field>
      </div>
      {q.detailColumns.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {q.detailColumns.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => put({ detailColumns: q.detailColumns.filter((x) => x !== c) })}
              className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[11px] text-indigo-700"
              title="Remove"
            >
              {c} ×
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Btn variant="accent" onClick={build} disabled={!ready}>
          <Sparkles size={12} /> Build the card
        </Btn>
        <Btn onClick={onDone}>Cancel</Btn>
        {!ready && <span className="text-[11px] text-slate-500">Fill in every box not marked optional.</span>}
      </div>
    </div>
  )
}

/** Columns as chips: press one to take it off, pick another to put it on. */
function ColumnChips({ label, hint, value, cols, onChange }) {
  return (
    <div>
      <Field label={label} hint={hint}>
        <Select
          value=""
          onChange={(c) => c && onChange([...value, c])}
          options={cols.filter((c) => !value.includes(c))}
          placeholder="+ add a column"
        />
      </Field>
      {value.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {value.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange(value.filter((x) => x !== c))}
              className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[11px] text-indigo-700"
              title="Remove"
            >
              {c} ×
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The whole printed form, from four questions. */
function DocketSetup({ widget, cols, tabs, tabHeaders, set, onDone }) {
  const [q, setQ] = useState(() => {
    const g = guessDocket(cols)
    return { groupBy: g.groupBy, nameColumn: g.nameColumn, charges: g.charges, deductions: g.deductions, ledgerTab: '', ledgerMatch: '', format: 'inr' }
  })
  const put = (patch) => setQ((was) => ({ ...was, ...patch }))
  const ledgerCols = tabHeaders?.[q.ledgerTab] || []
  const ready = q.groupBy && (!q.ledgerTab || q.ledgerMatch)

  const build = () => {
    if (allLines(widget).length > 0 && !window.confirm('Replace both sides and the statuses with this docket?')) return
    set(docketSetup({ ...q, tab: widget.tab, cols, ledgerCols, isDate: looksLikeDateColumn }))
    onDone()
  }

  return (
    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
        <ClipboardList size={13} /> Full docket — like the printed booking form
      </p>
      <p className="text-[11px] text-slate-500">
        Details, vehicle, invoice and progress on the front; receipts, price break-up and balance on the back. Boxes are
        filled from the columns this tab has.
      </p>
      <div className={two}>
        <Field label="One card for each…" hint="The booking, order or customer number.">
          <Select
            value={q.groupBy}
            onChange={(groupBy) => put({ groupBy, ...(q.ledgerTab ? { ledgerMatch: guessMatch(groupBy, ledgerCols) } : {}) })}
            options={cols}
            placeholder="— pick a column —"
          />
        </Field>
        <Field label="Name shown on the card">
          <Select value={q.nameColumn} onChange={(nameColumn) => put({ nameColumn })} options={cols} placeholder="— same column —" />
        </Field>
        <Field label="Receipts are on tab (optional)">
          <Select
            value={q.ledgerTab}
            onChange={(ledgerTab) => put({ ledgerTab, ledgerMatch: ledgerTab ? guessMatch(q.groupBy, tabHeaders?.[ledgerTab] || []) : '' })}
            options={tabs.filter((t) => t.value !== widget.tab)}
            placeholder="— none —"
          />
        </Field>
        {q.ledgerTab && (
          <Field label={`Which column there matches “${q.groupBy || 'the card'}”?`}>
            <Select value={q.ledgerMatch} onChange={(ledgerMatch) => put({ ledgerMatch })} options={ledgerCols} placeholder="— pick a column —" />
          </Field>
        )}
        <Field label="Amount format">
          <Select value={q.format} onChange={(format) => put({ format })} options={NUMBER_FORMATS} />
        </Field>
      </div>
      <div className={two}>
        <ColumnChips label="Charges — added up" value={q.charges} cols={cols} onChange={(charges) => put({ charges })} />
        <ColumnChips
          label="Deductions — taken off"
          hint="A total, or its parts. Not both."
          value={q.deductions}
          cols={cols}
          onChange={(deductions) => put({ deductions })}
        />
      </div>
      <div className="flex items-center gap-2">
        <Btn variant="accent" onClick={build} disabled={!ready}>
          <ClipboardList size={12} /> Build the docket
        </Btn>
        <Btn onClick={onDone}>Cancel</Btn>
      </div>
    </div>
  )
}

/** Lines added, taken away, multiplied, divided -- read left to right. */
function CalcTerms({ line, lines, onChange }) {
  const terms = line.terms || []
  const options = lines.filter((l) => l.id !== line.id).map((l) => ({ value: l.id, label: l.label || 'Untitled' }))
  const edit = (i, patch) => onChange(terms.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  return (
    <div className="space-y-1.5">
      {terms.map((t, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1.5">
          <Select
            value={t.op || '+'}
            onChange={(op) => edit(i, { op })}
            options={i === 0 ? CALC_OPS.slice(0, 2) : CALC_OPS}
            className="!w-28"
          />
          <Select
            value={t.fixed ? '__fixed' : t.lineId || ''}
            onChange={(v) => edit(i, v === '__fixed' ? { fixed: true, lineId: '', number: t.number ?? 1 } : { fixed: false, lineId: v })}
            options={[...options, { value: '__fixed', label: 'A number I type' }]}
            placeholder="— pick a line —"
            className="!w-44"
          />
          {t.fixed && <TextInput type="number" value={t.number ?? ''} onChange={(number) => edit(i, { number })} className="!w-24" />}
          <button
            type="button"
            onClick={() => onChange(terms.filter((_, j) => j !== i))}
            className="rounded p-1 text-slate-300 hover:text-rose-500"
            title="Remove"
          >
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <Btn onClick={() => onChange([...terms, { op: '+', lineId: '' }])}>
        <Plus size={12} /> Add to the sum
      </Btn>
      {terms.length > 2 && <p className="text-[10px] text-slate-400">Worked out in this order, top to bottom.</p>}
    </div>
  )
}

function LineForm({ line, section, widget, cols, tabs, tabHeaders, lines, update }) {
  const kind = line.kind || 'number'
  const away = Boolean(line.tab && line.tab !== widget.tab)
  const mine = colsFor(line, widget, cols, tabHeaders)
  const reads = kind === 'number' || kind === 'value'
  const others = lines.filter((l) => l.id !== line.id).map((l) => ({ value: l.id, label: l.label || 'Untitled' }))

  return (
    <div className="space-y-2 border-t border-slate-100 pt-2">
      <div className={two}>
        <Field label="Name">
          <div className="flex gap-1.5">
            <EmojiPicker value={line.icon || ''} onChange={(icon) => update({ icon })} placeholder="🏷️" />
            <TextInput value={line.label} onChange={(label) => update({ label })} placeholder="Received" />
          </div>
        </Field>
        <Field label="What it shows">
          <Select value={kind} onChange={(v) => update({ kind: v })} options={LINE_KINDS} />
        </Field>

        {reads && (
          <Field label="From tab">
            <Select
              value={line.tab || widget.tab}
              onChange={(tab) => {
                const same = tab === widget.tab
                update({
                  tab: same ? '' : tab,
                  column: '',
                  conditions: [],
                  matchColumn: same || widget.mode !== 'each' ? '' : guessMatch(widget.groupBy, tabHeaders?.[tab] || []),
                })
              }}
              options={tabs}
            />
          </Field>
        )}
        {reads && away && widget.mode === 'each' && (
          <Field label={`Column there that matches “${widget.groupBy || 'the card'}”`}>
            <Select value={line.matchColumn || ''} onChange={(matchColumn) => update({ matchColumn })} options={mine} placeholder="— pick a column —" />
          </Field>
        )}

        {kind === 'number' && (
          <Field label="Calculation">
            <Select value={line.aggregation || 'count'} onChange={(aggregation) => update({ aggregation })} options={AGGREGATIONS} />
          </Field>
        )}
        {reads && (kind === 'value' || aggNeedsColumn(line.aggregation || 'count')) && (
          <Field label="Column">
            <Select value={line.column || ''} onChange={(column) => update({ column })} options={mine} placeholder="— pick a column —" />
          </Field>
        )}
        {kind === 'value' && (
          <>
            <Field label="If there are several">
              <Select value={line.pick || 'first'} onChange={(pick) => update({ pick })} options={VALUE_PICKS} />
            </Field>
            {line.pick !== 'list' && (
              <Field label="Show it">
                <Select value={line.show || 'text'} onChange={(show) => update({ show })} options={VALUE_SHOWS} />
              </Field>
            )}
          </>
        )}
        {kind === 'percent' && (
          <>
            <Field label="This line">
              <Select value={line.partId || ''} onChange={(partId) => update({ partId })} options={others} placeholder="— pick a line —" />
            </Field>
            <Field label="as a percent of">
              <Select value={line.wholeId || ''} onChange={(wholeId) => update({ wholeId })} options={others} placeholder="— pick a line —" />
            </Field>
          </>
        )}
        {(kind === 'number' || kind === 'calc') && (
          <Field label="Number format">
            <Select value={line.format || 'comma'} onChange={(format) => update({ format })} options={NUMBER_FORMATS} />
          </Field>
        )}
        {section.kind === 'items' && (
          <Field label="In the total">
            <Select
              value={line.sign || '+'}
              onChange={(sign) => update({ sign })}
              options={[
                { value: '+', label: '+ Added' },
                { value: '-', label: '− Taken off' },
              ]}
            />
          </Field>
        )}
        {(section.kind === 'checks' || section.kind === 'steps') && (
          <Field label="Ticked when it says (optional)" hint="Blank: ticked by anything except No, Pending, 0.">
            <TextInput value={line.checkValue || ''} onChange={(checkValue) => update({ checkValue })} placeholder="OK" />
          </Field>
        )}
        {kind === 'value' && ['list', 'tiles', 'fields'].includes(section.kind) && (
          <Field label="Button beside it">
            <Select value={line.action || 'none'} onChange={(action) => update({ action })} options={LINE_ACTIONS} />
          </Field>
        )}
        {kind !== 'value' && (
          <Field label="Colour the figure">
            <Select value={line.tone || 'none'} onChange={(tone) => update({ tone })} options={LINE_TONES} />
          </Field>
        )}
      </div>

      {kind === 'calc' && <CalcTerms line={line} lines={lines} onChange={(terms) => update({ terms })} />}

      {['list', 'tiles', 'fields'].includes(section.kind) && (
        <Toggle checked={line.big} onChange={(big) => update({ big })} label="Make it the big figure" />
      )}

      {reads && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2">
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-600">Only count rows where… (optional)</p>
            <Select
              value={line.match || 'all'}
              onChange={(match) => update({ match })}
              options={[
                { value: 'all', label: 'ALL (AND)' },
                { value: 'any', label: 'ANY (OR)' },
              ]}
              className="!w-28"
            />
          </div>
          <ConditionBuilder
            conditions={line.conditions || []}
            match={line.match || 'all'}
            tabs={[line.tab || widget.tab]}
            tabHeaders={{ ...tabHeaders, [widget.tab]: cols }}
            onChange={(conditions) => update({ conditions })}
            compact
          />
        </div>
      )}
    </div>
  )
}

/** The lines of one section: closed they are a list, open they are a form. */
function LineList({ section, setSection, everyLine, ...shared }) {
  const [openId, setOpenId] = useState(null)
  const lines = section.lines || []
  const ops = listOps(lines, (next) => setSection({ lines: next }))
  const asValue = ['fields', 'checks', 'steps'].includes(section.kind)

  return (
    <div className="space-y-1.5">
      {/* Boxes and checklists are mostly "that column, please" -- so that is
          one pick, and a form only when there is more to say. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Select
          value=""
          onChange={(column) => {
            if (!column) return
            const date = looksLikeDateColumn(column)
            ops.add(
              newLine(
                asValue || date
                  ? { label: column, kind: 'value', column, ...(date ? { pick: 'latest', show: 'date' } : { pick: 'list' }) }
                  : { label: column, aggregation: 'sum', column, format: section.kind === 'items' ? section.format : 'comma' }
              )
            )
          }}
          options={shared.cols}
          placeholder="+ add a column"
          className="!w-44"
        />
        <Btn
          onClick={() => {
            const line = newLine({ label: 'New line', ...(asValue ? { kind: 'value' } : {}) })
            ops.add(line)
            setOpenId(line.id)
          }}
        >
          <Plus size={12} /> Add a line
        </Btn>
      </div>
      {lines.map((line, i) => {
        const open = openId === line.id
        const what = LINE_KINDS.find((k) => k.value === (line.kind || 'number'))?.label
        return (
          <div key={line.id} className={`rounded-lg border bg-white p-2 ${open ? 'border-indigo-200' : 'border-slate-200'}`}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOpenId(open ? null : line.id)}
                aria-expanded={open}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                {open ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
                <span className="truncate text-xs font-medium text-slate-700">
                  {section.kind === 'items' && (line.sign === '-' ? '− ' : '+ ')}
                  {line.icon} {line.label || 'Untitled'}
                </span>
                <span className="truncate text-[10px] text-slate-400">
                  {what}
                  {line.column && line.column !== line.label ? ` · ${line.column}` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => ops.add({ ...line, id: uid('fl'), label: `${line.label} (copy)` })}
                className="rounded p-1 text-slate-300 hover:text-slate-600"
                title="Duplicate"
              >
                <Copy size={13} />
              </button>
              <RowControls
                onUp={() => ops.move(i, -1)}
                onDown={() => ops.move(i, 1)}
                onDelete={() => ops.remove(line.id)}
                isFirst={i === 0}
                isLast={i === lines.length - 1}
              />
            </div>
            {open && (
              <LineForm {...shared} section={section} line={line} lines={everyLine} update={(patch) => ops.update(line.id, patch)} />
            )}
          </div>
        )
      })}
    </div>
  )
}

/** A table of rows: which tab, which columns, what is totalled. */
function LedgerForm({ section, setSection, widget, cols, tabs, tabHeaders }) {
  const away = Boolean(section.tab && section.tab !== widget.tab)
  const mine = colsFor(section, widget, cols, tabHeaders)
  const columns = section.cols || []
  const ops = listOps(columns, (next) => setSection({ cols: next }))
  const shows = [{ value: 'text', label: 'As written' }, { value: 'date', label: 'Date' }, ...NUMBER_FORMATS]

  return (
    <div className="space-y-2">
      <div className={two}>
        <Field label="Rows from tab">
          <Select
            value={section.tab || widget.tab}
            onChange={(tab) => {
              const same = tab === widget.tab
              const next = same ? cols : tabHeaders?.[tab] || []
              setSection({
                tab: same ? '' : tab,
                matchColumn: same || widget.mode !== 'each' ? '' : guessMatch(widget.groupBy, next),
                conditions: [],
                ...guessLedger(next),
              })
            }}
            options={tabs}
          />
        </Field>
        {away && widget.mode === 'each' && (
          <Field label={`Column there that matches “${widget.groupBy || 'the card'}”`}>
            <Select value={section.matchColumn || ''} onChange={(matchColumn) => setSection({ matchColumn })} options={mine} placeholder="— pick a column —" />
          </Field>
        )}
        <Field label="Add up">
          <Select value={section.sumColumn || ''} onChange={(sumColumn) => setSection({ sumColumn })} options={mine} placeholder="— no total —" />
        </Field>
        <Field label="Order by">
          <div className="flex gap-1.5">
            <Select value={section.sortColumn || ''} onChange={(sortColumn) => setSection({ sortColumn })} options={mine} placeholder="Sheet order" />
            <Select
              value={section.sortDir || 'asc'}
              onChange={(sortDir) => setSection({ sortDir })}
              options={[
                { value: 'asc', label: 'Oldest first' },
                { value: 'desc', label: 'Newest first' },
              ]}
            />
          </div>
        </Field>
        <Field label="Rows shown" hint="The total always counts every row.">
          <TextInput type="number" value={section.limit ?? 30} onChange={(v) => setSection({ limit: Number(v) || 30 })} />
        </Field>
      </div>
      <p className="text-[11px] font-medium text-slate-500">Columns</p>
      {columns.map((c, i) => (
        <div key={c.id} className="flex flex-wrap items-center gap-1.5">
          <Select
            value={c.column || ''}
            onChange={(column) => ops.update(c.id, { column, label: !c.label || c.label === c.column ? column : c.label })}
            options={mine}
            placeholder="— column —"
            className="!w-36"
          />
          <TextInput value={c.label} onChange={(label) => ops.update(c.id, { label })} placeholder="Heading" className="!w-28" />
          <Select value={c.show || 'text'} onChange={(show) => ops.update(c.id, { show })} options={shows} className="!w-32" />
          <span className="ml-auto">
            <RowControls
              onUp={() => ops.move(i, -1)}
              onDown={() => ops.move(i, 1)}
              onDelete={() => ops.remove(c.id)}
              isFirst={i === 0}
              isLast={i === columns.length - 1}
            />
          </span>
        </div>
      ))}
      <Btn onClick={() => ops.add(newColumn())}>
        <Plus size={12} /> Add a column
      </Btn>
      <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2">
        <p className="mb-1 text-[11px] font-medium text-slate-600">Only rows where… (optional)</p>
        <ConditionBuilder
          conditions={section.conditions || []}
          match={section.match || 'all'}
          tabs={[section.tab || widget.tab]}
          tabHeaders={{ ...tabHeaders, [widget.tab]: cols }}
          onChange={(conditions) => setSection({ conditions })}
          compact
        />
      </div>
    </div>
  )
}

function SectionForm({ section, setSection, everyLine, ...shared }) {
  const kind = section.kind
  const totals = kind === 'items' || kind === 'ledger'
  return (
    <div className="space-y-2 border-t border-slate-100 pt-2">
      <div className={two}>
        <Field label="Heading (optional)">
          <TextInput value={section.title} onChange={(title) => setSection({ title })} placeholder="Customer" />
        </Field>
        <Field label="Shown as" hint={SECTION_KINDS.find((k) => k.value === kind)?.hint}>
          <Select value={kind} onChange={(v) => setSection({ kind: v })} options={SECTION_KINDS} />
        </Field>
        {(kind === 'fields' || kind === 'checks') && (
          <Field label="Across">
            <Select
              value={String(section.columns || 2)}
              onChange={(v) => setSection({ columns: Number(v) })}
              options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n} across` }))}
            />
          </Field>
        )}
        {totals && (
          <>
            <Field label="Total is called">
              <TextInput value={section.totalLabel} onChange={(totalLabel) => setSection({ totalLabel })} placeholder="Total" />
            </Field>
            <Field label="Total format">
              <Select value={section.format || 'inr'} onChange={(format) => setSection({ format })} options={NUMBER_FORMATS} />
            </Field>
          </>
        )}
      </div>
      {kind === 'ledger' ? (
        <LedgerForm section={section} setSection={setSection} {...shared} />
      ) : kind === 'text' ? (
        <Field label="Text">
          <textarea
            value={section.text}
            onChange={(e) => setSection({ text: e.target.value })}
            rows={4}
            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
        </Field>
      ) : (
        <>
          {kind !== 'checks' && kind !== 'steps' && (
            <Toggle checked={section.hideEmpty} onChange={(hideEmpty) => setSection({ hideEmpty })} label="Leave out lines that are empty or zero" />
          )}
          <LineList section={section} setSection={setSection} everyLine={everyLine} {...shared} />
        </>
      )}
    </div>
  )
}

function FaceForm({ side, widget, cols, tabs, tabHeaders, set }) {
  const face = faceOf(widget, side)
  const sections = sectionsOf(widget, side)
  const [openId, setOpenId] = useState(sections.length === 1 ? sections[0].id : null)
  const setFace = (patch) => set({ [side]: { ...face, ...patch } })
  // The lines move into sections the first time anything here is changed.
  const ops = listOps(sections, (next) => setFace({ sections: next, lines: [] }))
  const shared = { widget, cols, tabs, tabHeaders, everyLine: allLines(widget) }

  return (
    <div className="space-y-2">
      <div className={two}>
        <Field label="Title">
          <div className="flex gap-1.5">
            <EmojiPicker value={face.icon || ''} onChange={(icon) => setFace({ icon })} placeholder="💰" />
            <TextInput value={face.title} onChange={(title) => setFace({ title })} placeholder={DEFAULT_FLIP[side].title} />
          </div>
        </Field>
        <Field label="Look">
          <div className="flex gap-1.5">
            <Select value={face.look} onChange={(look) => setFace({ look })} options={FACE_LOOKS} />
            {face.look !== 'dark' && (
              <input
                type="color"
                value={face.color || widget.color || '#4F46E5'}
                onChange={(e) => setFace({ color: e.target.value })}
                className="h-[30px] w-12 shrink-0 rounded-lg border border-slate-200"
                aria-label="Colour of this side"
              />
            )}
          </div>
        </Field>
      </div>

      {sections.map((section, i) => {
        const open = openId === section.id
        const count = section.kind === 'ledger' ? section.cols.length : section.lines.length
        return (
          <div key={section.id} className={`rounded-xl border p-2 ${open ? 'border-indigo-300 bg-indigo-50/20' : 'border-slate-200 bg-white'}`}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOpenId(open ? null : section.id)}
                aria-expanded={open}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                {open ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
                <span className="truncate text-xs font-semibold text-slate-700">{section.title || sectionLabel(section.kind)}</span>
                <span className="truncate text-[10px] text-slate-400">
                  {section.title ? sectionLabel(section.kind) : ''}
                  {section.kind !== 'text' && ` · ${count}`}
                </span>
              </button>
              <RowControls
                onUp={() => ops.move(i, -1)}
                onDown={() => ops.move(i, 1)}
                onDelete={() => ops.remove(section.id)}
                isFirst={i === 0}
                isLast={i === sections.length - 1}
              />
            </div>
            {open && <SectionForm section={section} setSection={(patch) => ops.update(section.id, patch)} {...shared} />}
          </div>
        )
      })}
      <Select
        value=""
        onChange={(kind) => {
          if (!kind) return
          const section = newSection({ kind, ...(kind === 'ledger' ? guessLedger(cols) : {}), ...(kind === 'checks' ? { columns: 3 } : {}) })
          ops.add(section)
          setOpenId(section.id)
        }}
        options={SECTION_KINDS.map((k) => ({ value: k.value, label: `${k.label} — ${k.hint}` }))}
        placeholder="+ add a section"
        className="!w-auto max-w-full"
      />
    </div>
  )
}

function StatusForm({ widget, set }) {
  const statuses = widget.statuses || []
  const ops = listOps(statuses, (next) => set({ statuses: next }))
  const lines = allLines(widget).map((l) => ({ value: l.id, label: l.label || 'Untitled' }))

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-slate-500">
        Checked from the top down. The first one that is true becomes the card’s badge.
      </p>
      {statuses.map((s, i) => {
        const op = STATUS_OPS.find((o) => o.value === s.op) || STATUS_OPS[0]
        const missing = s.op !== 'else' && !lines.some((l) => l.value === s.lineId)
        return (
          <div key={s.id} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: toneColor(s.tone) }} />
              <TextInput value={s.label} onChange={(label) => ops.update(s.id, { label })} placeholder="Paid" className="!w-32" />
              <Select value={s.tone} onChange={(tone) => ops.update(s.id, { tone })} options={STATUS_TONES} className="!w-24" />
              <span className="text-[11px] text-slate-400">when</span>
              {s.op !== 'else' && (
                <Select
                  value={s.lineId || ''}
                  onChange={(lineId) => ops.update(s.id, { lineId })}
                  options={lines}
                  placeholder="— pick a line —"
                  className="!w-36"
                />
              )}
              <Select value={s.op} onChange={(v) => ops.update(s.id, { op: v })} options={STATUS_OPS} className="!w-32" />
              {op.needs && (
                <TextInput value={s.value ?? ''} onChange={(value) => ops.update(s.id, { value })} placeholder="0" className="!w-24" />
              )}
              <span className="ml-auto">
                <RowControls
                  onUp={() => ops.move(i, -1)}
                  onDown={() => ops.move(i, 1)}
                  onDelete={() => ops.remove(s.id)}
                  isFirst={i === 0}
                  isLast={i === statuses.length - 1}
                />
              </span>
            </div>
            {missing && <p className="mt-1 text-[10px] text-amber-600">Pick a line, or this status is skipped.</p>}
            {s.op === 'else' && i < statuses.length - 1 && (
              <p className="mt-1 text-[10px] text-amber-600">Nothing below this is ever reached — move it to the bottom.</p>
            )}
          </div>
        )
      })}
      <Btn onClick={() => ops.add(newStatus({ lineId: lines[0]?.value || '' }))}>
        <Plus size={12} /> Add a status
      </Btn>
    </div>
  )
}

function FlipForm({ widget, set }) {
  const each = widget.mode === 'each'
  const lines = allLines(widget).map((l) => ({ value: l.id, label: l.label || 'Untitled' }))
  return (
    <div className="space-y-2">
      <div className={two}>
        <Field label="Turn over by">
          <Select value={widget.trigger || 'click'} onChange={(trigger) => set({ trigger })} options={FLIP_TRIGGERS} />
        </Field>
        <Field label="Direction">
          <Select value={widget.direction || 'horizontal'} onChange={(direction) => set({ direction })} options={FLIP_DIRECTIONS} />
        </Field>
        <Field label="Speed">
          <Select value={widget.speed || 'normal'} onChange={(speed) => set({ speed })} options={FLIP_SPEEDS} />
        </Field>
        <Field label="Show first" hint="Set to Back to see that side while editing.">
          <Select
            value={widget.startFace || 'front'}
            onChange={(startFace) => set({ startFace })}
            options={[
              { value: 'front', label: 'Front' },
              { value: 'back', label: 'Back' },
            ]}
          />
        </Field>
        <Field label="Flip by itself every (seconds)" hint="0 is never. Waits while somebody is reading.">
          <TextInput type="number" value={widget.autoSeconds ?? 0} onChange={(v) => set({ autoSeconds: Number(v) || 0 })} />
        </Field>
        {each && (
          <>
            <Field label="Show">
              <Select value={widget.view || 'grid'} onChange={(view) => set({ view })} options={CARD_VIEWS} />
            </Field>
            <Field label="Card width (px)" hint="As many as fit side by side.">
              <TextInput type="number" value={widget.cardWidth ?? 270} onChange={(v) => set({ cardWidth: Number(v) || 270 })} />
            </Field>
            <Field label="Card height (px)">
              <TextInput type="number" value={widget.cardHeight ?? 260} onChange={(v) => set({ cardHeight: Number(v) || 260 })} />
            </Field>
            <Field label="Cards shown at a time">
              <TextInput type="number" value={widget.pageSize ?? 24} onChange={(v) => set({ pageSize: Number(v) || 24 })} />
            </Field>
            <Field label="Order by">
              <Select
                value={widget.sortLine || ''}
                onChange={(sortLine) => set({ sortLine })}
                options={[{ value: '__name', label: 'Name' }, ...lines]}
                placeholder="Sheet order"
              />
            </Field>
            <Field label="Which way">
              <Select
                value={widget.sortDir || 'desc'}
                onChange={(sortDir) => set({ sortDir })}
                options={[
                  { value: 'desc', label: 'High to low' },
                  { value: 'asc', label: 'Low to high' },
                ]}
              />
            </Field>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        <Toggle checked={widget.showStamp} onChange={(v) => set({ showStamp: v })} label="Show the status as a rubber stamp" />
        <Toggle checked={widget.allowOpen !== false} onChange={(v) => set({ allowOpen: v })} label="Open both sides, and print" />
      </div>
      {each && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <Toggle checked={widget.showSearch !== false} onChange={(v) => set({ showSearch: v })} label="Search and sort bar" />
          <Toggle checked={widget.showStatusFilter !== false} onChange={(v) => set({ showStatusFilter: v })} label="Status buttons" />
          <Toggle checked={widget.allowDrill !== false} onChange={(v) => set({ allowDrill: v })} label="“Filter page” on each card" />
        </div>
      )}
    </div>
  )
}

export default function FlipCardEditor({ widget, cols, tabs, tabHeaders, set }) {
  const [part, setPart] = useState('front')
  const [quick, setQuick] = useState('')
  const each = widget.mode === 'each'
  const options = (tabs || []).map((t) => (typeof t === 'string' ? { value: t, label: t } : { value: optValue(t), label: t.label }))
  const shared = { widget, cols, tabs: options, tabHeaders, set }

  return (
    <div className="space-y-3">
      {quick === 'docket' ? (
        <DocketSetup key={widget.tab} {...shared} onDone={() => setQuick('')} />
      ) : quick ? (
        <QuickSetup key={widget.tab} {...shared} onDone={() => setQuick('')} />
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Btn variant="accent" onClick={() => setQuick('docket')}>
            <ClipboardList size={12} /> Full docket
          </Btn>
          <Btn onClick={() => setQuick('money')}>
            <Sparkles size={12} /> Quick payment card
          </Btn>
        </div>
      )}

      <div className={two}>
        <Field label="Cards">
          <Select
            value={widget.mode || 'one'}
            onChange={(mode) => set({ mode, ...(mode === 'each' && !widget.groupBy ? { groupBy: guessSetup(cols).groupBy } : {}) })}
            options={[
              { value: 'one', label: 'One card for everything' },
              { value: 'each', label: 'One card for each customer / item' },
            ]}
          />
        </Field>
        {each && (
          <>
            <Field label="One card for each…" hint="The number or ID, rather than a name two people can share.">
              <Select value={widget.groupBy || ''} onChange={(groupBy) => set({ groupBy })} options={cols} placeholder="— pick a column —" />
            </Field>
            <Field label="Name shown on the card">
              <Select
                value={widget.nameColumn || ''}
                onChange={(nameColumn) => set({ nameColumn })}
                options={cols}
                placeholder="— same column —"
              />
            </Field>
          </>
        )}
      </div>

      <SectionTabs
        active={part}
        onPick={setPart}
        sections={[
          { key: 'front', label: 'Front', badge: sectionsOf(widget, 'front').length },
          { key: 'back', label: 'Back', badge: sectionsOf(widget, 'back').length },
          { key: 'status', label: 'Status', badge: (widget.statuses || []).length },
          { key: 'flip', label: 'Flip & layout' },
        ]}
      />
      {part === 'front' && <FaceForm key="front" side="front" {...shared} />}
      {part === 'back' && <FaceForm key="back" side="back" {...shared} />}
      {part === 'status' && <StatusForm widget={widget} set={set} />}
      {part === 'flip' && <FlipForm widget={widget} set={set} />}
    </div>
  )
}
