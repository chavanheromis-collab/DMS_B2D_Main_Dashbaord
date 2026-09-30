import { Bookmark, Sigma, X } from 'lucide-react'
import { OPERATORS, operatorMeta } from '../../lib/config'
import { conditionPatch, isFormulaCondition } from '../../lib/conditionFormula'
import {
  filterNameProblem,
  filterOptionsIn,
  filterWidgetOptions,
  installedFilters,
  isFilterCondition,
  missingColumns,
  namedFilterByRef,
} from '../../lib/namedFilters'
import { Select, TextInput, Toggle, optValue, toTabOptions, useWorkspaceCtx } from './ui.jsx'
import FormulaInput from './FormulaInput.jsx'
import MultiValuePicker from '../../components/MultiValuePicker.jsx'
import { joinValues, splitValues } from '../../lib/multiValue'

/** Operators whose value is a LIST -- picked with checkboxes. */
const LIST_OPERATORS = new Set(['one_of', 'none_of'])
import { useId } from 'react'

/**
 * The operator and its value box(es) -- how many, and whether they are date
 * pickers, is the operator's own business (`arity`, `date`).
 *
 * Extracted because the blend editor asks the same question about a blended
 * column ("if it is blank / over 90 / contains TBD, show this instead"), and
 * two lists of operators that drift apart would be two dialects of the same
 * language.
 */
/**
 * The operator, and the value(s) it needs.
 *
 * `choices` turns the value box into one you can either type in or pick
 * from -- a `datalist`, not a `select`, because a condition may legitimately
 * name a value that is not in the column today ("Cancelled", on a sheet
 * where nothing has been cancelled yet) and a select would make that
 * impossible to express.
 *
 * The list is EVERY value in the column, never narrowed by what the page is
 * currently showing: somebody writing a rule is describing what the data
 * CAN say, not what it happens to be saying while they write.
 *
 * `columns` is the tab's own column list, for the formula operator: it is
 * what the guided editor suggests and checks names against. Absent, the
 * editor still guides the functions and simply does not check the names --
 * it must not call every column wrong because it was not told them.
 */
export function OperatorValue({
  operator,
  value,
  value2,
  onChange,
  className = 'w-44',
  choices = null,
  columns = null,
  // (column) => that column's values, for the formula builder's pickers.
  valuesOf = null,
  // The condition's tab, so a named filter is picked from the ones written
  // about the same columns.
  tab = '',
}) {
  const meta = operatorMeta(operator)
  const listId = useId()
  const list = Array.isArray(choices) && choices.length > 0 ? choices : null
  return (
    <>
      <Select
        value={operator}
        onChange={(v) => onChange({ operator: v })}
        options={OPERATORS}
        className={className}
      />
      {meta.filterRef ? (
        /* Another widget's named conditions: picked, never typed. See
           lib/namedFilters.js. */
        <NamedFilterPicker value={value} onChange={(v) => onChange({ value: v })} tab={tab} columns={columns} />
      ) : meta.formula ? (
        /* A formula is a sentence, not a value -- it gets the full width of
           the row and an editor that helps write it. See FormulaInput. */
        <FormulaInput
          value={value}
          onChange={(v) => onChange({ value: v })}
          columns={columns || []}
          valuesOf={valuesOf}
          className="basis-full"
        />
      ) : LIST_OPERATORS.has(operator) ? (
        /* "is one of" / "is none of": a list, ticked from what the column
           holds rather than typed with commas. Stored as the same comma
           string the engine has always read. See lib/multiValue.js. */
        <MultiValuePicker
          values={splitValues(value)}
          onChange={(list) => onChange({ value: joinValues(list) })}
          options={list || []}
          placeholder={list ? `Tick values (${list.length})` : 'Type values…'}
          className="w-52"
          ariaLabel="Values"
        />
      ) : (
        meta.arity >= 1 && (
          <>
            <TextInput
              type={meta.date ? 'date' : 'text'}
              value={value}
              onChange={(v) => onChange({ value: v })}
              placeholder={list ? `value (${list.length})` : 'value'}
              className="w-28"
              list={list ? listId : undefined}
            />
            {list && (
              <datalist id={listId}>
                {list.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            )}
          </>
        )
      )}
      {meta.arity === 2 && (
        <>
          <span className="text-[10px] text-slate-400">and</span>
          <TextInput
            type={meta.date ? 'date' : 'text'}
            value={value2}
            onChange={(v) => onChange({ value2: v })}
            placeholder="value"
            className="w-28"
          />
        </>
      )}
    </>
  )
}

/**
 * The tab + column + operator + value editor, shared by condition buttons
 * and pipeline stages -- both are "a set of conditions", so they get the
 * exact same builder and the exact same evaluator at runtime.
 *
 * `tabs` may arrive either as ready-made { value, label } options (the whole
 * page's tabs) or as a bare array of refs (an editor pinning conditions to
 * one tab). Both are normalised here so a raw "src_a1::MASTER" never reaches
 * the screen.
 */
export default function ConditionBuilder({ conditions, match = 'all', tabs, tabHeaders, onChange, compact, name, onName, scope = null }) {
  const { labelFor, valuesFor } = useWorkspaceCtx()
  const options = toTabOptions(tabs, labelFor)
  const columnsOf = (tab) => tabHeaders?.[tab] || []

  const setCondition = (ci, patch) => onChange(conditions.map((c, i) => (i === ci ? { ...c, ...patch } : c)))
  const removeCondition = (ci) => onChange(conditions.filter((_, i) => i !== ci))
  const addCondition = () =>
    onChange([
      ...conditions,
      {
        tab: conditions[0]?.tab || optValue(tabs?.[0]) || '',
        column: '',
        operator: 'is_not_empty',
        value: '',
        value2: '',
      },
    ])

  return (
    <div>
      <div className="space-y-1.5">
        {conditions.map((cond, ci) => {
          const formula = isFormulaCondition(cond)
          const named = isFilterCondition(cond)
          // Off, without being gone. An unticked condition keeps everything
          // it was configured with -- the tab, the column, the value -- and
          // is simply left out of the AND/OR while the box is unticked (see
          // `matchesConditions`). `disabled` is absent on every condition
          // built before this existed, which is what keeps every saved
          // page's conditions exactly as active as they always were: this
          // is a way to pause one without losing it, not a new default.
          const off = cond.disabled === true
          return (
            <div key={ci} className="flex flex-wrap items-center gap-1.5">
              <Toggle
                checked={!off}
                onChange={(on) => setCondition(ci, { disabled: on ? undefined : true })}
                ariaLabel={off ? `Turn condition ${ci + 1} back on` : `Turn condition ${ci + 1} off, without removing it`}
              />
              <span
                className={`w-9 shrink-0 text-[10px] font-semibold uppercase ${
                  off ? 'text-slate-300 line-through' : 'text-slate-400'
                }`}
              >
                {ci === 0 ? 'where' : match === 'all' ? 'and' : 'or'}
              </span>
              <div className={`flex flex-wrap items-center gap-1.5 ${off ? 'opacity-40' : ''}`}>
                <Select
                  value={cond.tab}
                  onChange={(v) => setCondition(ci, { tab: v, ...(formula || named ? {} : { column: '' }) })}
                  options={options}
                  className={compact ? 'w-28' : 'w-36'}
                />
                {/* A formula names its columns inside itself, so the column
                    picker gives way to a marker saying what this row is. */}
                {named ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700"
                    title="This condition is another widget’s named filter"
                  >
                    <Bookmark size={11} /> named filter
                  </span>
                ) : formula ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-700"
                    title="This condition is a formula over the whole row"
                  >
                    <Sigma size={11} /> formula
                  </span>
                ) : (
                  <Select
                    value={cond.column}
                    onChange={(v) => setCondition(ci, { column: v })}
                    options={columnsOf(cond.tab)}
                    placeholder="— column —"
                    className={compact ? 'w-44' : 'w-52'}
                  />
                )}
                <OperatorValue
                  operator={cond.operator}
                  value={cond.value}
                  value2={cond.value2}
                  // Choosing "formula" gives the condition the column the
                  // tidy-up filters keep it by; leaving it takes that away.
                  // See conditionPatch.
                  onChange={(patch) => setCondition(ci, conditionPatch(cond, patch))}
                  className={compact ? 'w-40' : 'w-48'}
                  // Everything that is in that column, as of the last sync. A
                  // formula row ignores it -- the formula editor takes the
                  // tab's columns instead, below.
                  choices={valuesFor?.(cond.tab, cond.column)}
                  columns={columnsOf(cond.tab)}
                  // Every column's own values, so a formula built with clicks
                  // picks "WALK-IN" rather than spelling it.
                  valuesOf={(column) => valuesFor?.(cond.tab, column)}
                  tab={cond.tab}
                />
              </div>
              {/* Whole widget, or only one tab's rows -- offered only where
                  the two differ: on a blend, for a column the blend brought
                  in; on a widget reading several tabs, for every condition.
                  An unsaved choice shows what the condition has always done
                  there. See `scopeOf` in lib/rowConditions.js. */}
              {scope && scope.applies(cond) && (
                <Select
                  value={cond.scope === 'widget' || cond.scope === 'tab' ? cond.scope : scope.fallback}
                  onChange={(v) => setCondition(ci, { scope: v })}
                  options={[
                    { value: 'widget', label: 'Whole widget' },
                    { value: 'tab', label: `Only ${labelFor?.(scope.tabOf(cond)) || 'this tab'} data` },
                  ]}
                  className={`${compact ? 'w-40' : 'w-48'} ${off ? 'opacity-40' : ''}`}
                />
              )}
              {off && (
                <span className="text-[10px] italic text-slate-400" title="Skipped -- the rest of the set still runs">
                  off
                </span>
              )}
              <button
                onClick={() => removeCondition(ci)}
                className="text-slate-300 hover:text-rose-500"
                title="Remove condition"
              >
                <X size={14} />
              </button>
            </div>
          )
        })}
        {conditions.length === 0 && (
          <p className="py-1 text-[11px] text-slate-400">
            No conditions — this will match every row.
          </p>
        )}
      </div>

      <button onClick={addCondition} className="mt-1.5 text-[11px] text-indigo-600 underline">
        + add condition
      </button>

      {onName && <FilterNameField name={name} onName={onName} />}
    </div>
  )
}

/**
 * A widget, then one of its named filters.
 *
 * Two steps because that is how a person finds one: "the Walk-ins KPI, its
 * pending filter". Choosing the widget chooses its first filter straight
 * away, so a half-made pick never leaves the condition empty -- and an
 * empty named-filter condition would match nothing.
 *
 * EVERY tab's filters are offered, this tab's first. A filter is asked of a
 * row by column NAME, so one written on MASTER works on Quotations wherever
 * the columns it reads are there too -- and `columns` is what lets this say
 * whether they are, instead of leaving it to be found out as a widget that
 * quietly shows nothing.
 */
export function NamedFilterPicker({ value, onChange, tab = '', columns = null }) {
  const { namedFilters, labelFor } = useWorkspaceCtx()
  const registry = namedFilters || installedFilters()
  const chosen = namedFilterByRef(value, registry)
  const widgets = filterWidgetOptions(registry, { tab, anyTab: true }).map((w) =>
    w.sameTab ? w : { ...w, label: `${w.label} — ${labelFor?.(w.tab) || w.tab || 'another tab'}` }
  )
  const widgetId = chosen?.widgetId || ''
  const filters = widgetId ? filterOptionsIn(registry, widgetId, { tab, anyTab: true }) : []

  const missing = chosen ? missingColumns(chosen, columns, registry) : []
  const elsewhere = chosen && tab && chosen.tab !== tab

  return (
    <>
      <Select
        value={widgetId}
        onChange={(id) => onChange(filterOptionsIn(registry, id, { tab, anyTab: true })[0]?.value || '')}
        options={widgets}
        placeholder={widgets.length ? '— widget —' : '— no named filters yet —'}
        disabled={widgets.length === 0}
        className="w-56"
      />
      <Select
        value={chosen ? value : ''}
        onChange={onChange}
        options={filters}
        placeholder="— its filter —"
        disabled={filters.length === 0}
        className="w-44"
      />
      {value && !chosen && (
        <span className="text-[10px] text-rose-600">That filter no longer exists, so this matches nothing.</span>
      )}
      {missing.length > 0 && (
        <span className="basis-full text-[10px] text-rose-600">
          This filter reads {missing.map((c) => `“${c}”`).join(', ')}, which this tab does not have — so it matches
          nothing here. Pick a filter written on this tab, or one that only reads columns it has.
        </span>
      )}
      {elsewhere && missing.length === 0 && (
        <span className="basis-full text-[10px] text-slate-400">
          Written on another tab — it works here because this tab has the same columns.
        </span>
      )}
      {widgets.length === 0 && (
        <span className="text-[10px] text-slate-400">
          Name a widget’s conditions first — the name box sits under them.
        </span>
      )}
    </>
  )
}

/**
 * The name that makes these conditions reusable.
 *
 * Optional, and said to be: most conditions are only ever about their own
 * widget. Once named, the line underneath says where it can now be used,
 * with the exact formula to type -- or what is wrong with the name.
 */
function FilterNameField({ name, onName }) {
  const { namedFilters } = useWorkspaceCtx()
  const text = String(name ?? '').trim()
  const problem = filterNameProblem(text, namedFilters || installedFilters())

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-1.5">
      <span className="inline-flex w-9 shrink-0 items-center text-slate-400" title="Name these conditions to reuse them">
        <Bookmark size={12} />
      </span>
      <TextInput value={name || ''} onChange={onName} placeholder="Name this filter to reuse it" className="w-52" />
      <span className={`text-[10px] ${problem ? 'text-rose-600' : 'text-slate-400'}`}>
        {problem ||
          (text
            ? `Reuse it anywhere: pick “is in a named filter” in any condition, or write INFILTER("${text}") in a calculated column.`
            : 'Optional. A named filter can be picked by other widgets and used in calculated columns.')}
      </span>
    </div>
  )
}
