import { useId, useMemo, useState } from 'react'
import { Bookmark, ChevronRight, Copy, Link as LinkIcon, Lock, Plus, X } from 'lucide-react'
import { NUMBER_FORMATS, PALETTE, SLIDER_FILTER_KINDS, uid } from '../../lib/config'
import { DATE_BUCKETS, bucketNeeds, looksLikeDateColumn } from '../../lib/dataUtils'
import {
  DATE_PRESETS,
  DEFAULT_FY_START,
  MONTH_NAMES,
  describeRange,
  isDatePreset,
  resolveDatePreset,
} from '../../lib/datePresets'
import { controlCoverage } from '../../lib/filterEngine'
import { DEFAULT_REDUCER, OPTION_SORTS, SORT_REDUCERS, sortsByColumn } from '../../lib/groupSort'
import {
  CONTROL_GROUPS,
  CONTROL_MODES,
  DEFAULT_JOIN,
  WIDTH_PRESETS,
  controlColumns,
  canBeDefault,
  controlMode,
  pickedValues,
  togglePicked,
  valueSourceOf,
  VALUE_SOURCES,
  controlWidth,
  defaultList,
  takesManyValues,
  toggleDefault,
  DEFAULT_MENU_WIDTH,
  MAX_MENU_WIDTH,
  MIN_MENU_WIDTH,
  emptyView,
  menuWidthFor,
  isButton,
  kindMeta,
  kindNarrows,
  kindNeedsColumn,
  narrowHint,
  narrowPatch,
  narrowSourceOf,
  NARROW_SOURCES,
} from '../../lib/pageControls'
import {
  Btn,
  Field,
  RowControls,
  Select,
  TextInput,
  Toggle,
  listOps,
  optValue,
  useWorkspaceCtx,
} from './ui.jsx'
import LiveTextField from '../../components/LiveTextField.jsx'
import { BUTTON_ACTIONS, actionMeta, actionProblem, buttonAction, holdsState } from '../../lib/buttonActions'
import ConditionBuilder from './ConditionBuilder.jsx'
import OptionStatFields from './OptionStatFields.jsx'
import { GROUP_MODES } from '../../lib/optionGroups'
import MultiValuePicker from '../../components/MultiValuePicker.jsx'
import { joinValues } from '../../lib/multiValue'
import VisibilityEditor from './VisibilityEditor.jsx'
import { conditionCount, emptyRowCondition } from '../../lib/rowConditions'
import EmojiPicker from './EmojiPicker.jsx'

const KIND_OPTIONS = CONTROL_GROUPS.flatMap((group) =>
  group.kinds.map((kind) => ({ value: kind.value, label: `${group.label} · ${kind.label}` }))
)

/**
 * Extra columns to join into the control's values.
 *
 * "Ravi" is ambiguous when two branches have a Ravi. "West · Ravi" is not,
 * and it is one control rather than two the reader has to set in the right
 * order.
 */
function JoinColumns({ control, cols, set }) {
  const saved = (control.columns || []).filter(Boolean)
  const on = control.concat === undefined ? saved.length > 1 : control.concat === true
  // (the editor only ever writes a list when there is something to join)
  const chosen = controlColumns(control)
  const extra = (on ? chosen : saved).slice(1)

  function toggle(column) {
    const next = extra.includes(column) ? extra.filter((c) => c !== column) : [...extra, column]
    // `column` stays the first of them, so everything that only knows about
    // a single-column control keeps working.
    set({ columns: next.length ? [control.column, ...next] : [] })
  }

  if (!control.column) return null

  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
      {/* The switch first. Ticking a column used to BE the decision, which
          meant there was no way to look at a joined control, decide against
          it, and get back -- except by un-picking every column one at a
          time. The columns are remembered while it is off. */}
      <label className="mb-1 flex items-start gap-1.5">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => set({ concat: e.target.checked })}
          className="mt-0.5 h-3 w-3"
        />
        <span>
          <span className="text-[11px] font-medium text-slate-600">Join other columns into the value</span>
          <span className="block text-[10px] text-slate-400">
            “Ravi” is ambiguous when two branches have one. “West · Ravi” is not — and it is one control rather
            than two the reader has to set in the right order.
          </span>
        </span>
      </label>

      {!on ? null : (
      <>
      <p className="mb-1 text-[11px] font-medium text-slate-500">
        Also show{' '}
        <span className="font-normal text-slate-400">
          (joined onto <strong>{control.column}</strong>)
        </span>
      </p>

      <div className="flex flex-wrap gap-1">
        {cols
          .filter((c) => c !== control.column)
          .map((column) => {
            const on = extra.includes(column)
            return (
              <button
                key={column}
                onClick={() => toggle(column)}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${
                  on ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500'
                }`}
              >
                {column}
              </button>
            )
          })}
      </div>

      <p className="mt-1 text-[10px] text-slate-400">
        {extra.length > 0 ? (
          <>
            Values read <strong>{[control.column, ...extra].join(control.join ?? DEFAULT_JOIN)}</strong>. Only the
            combinations that actually occur are listed — three regions and forty names is a hundred and twenty
            options, and most of them do not exist. A blank part shows as “(blank)” rather than collapsing, so two
            different rows never merge into one option. <strong>Bucket by</strong> applies to a single column only.
          </>
        ) : (
          <>Pick the columns to join on. Nothing is joined until at least one is chosen.</>
        )}
      </p>

      {/* Grouping: "Disc-Red" and "Drum-Red" as one "Red" with the whole
          count, or listed under their variant. See lib/optionGroups.js. */}
      {chosen.length > 1 && (
        <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-2">
          <Field label="Group the values" className="w-64" hint={GROUP_HINTS[control.groupBy?.mode || '']}>
            <Select
              value={control.groupBy?.mode || ''}
              onChange={(mode) =>
                set({
                  groupBy: mode
                    ? { mode, column: chosen.includes(control.groupBy?.column) ? control.groupBy.column : chosen[chosen.length - 1] }
                    : null,
                })
              }
              options={GROUP_MODES}
            />
          </Field>
          {control.groupBy?.mode && (
            <Field label={control.groupBy.mode === 'merge' ? 'One value per' : 'Headings by'} className="w-44">
              <Select
                value={control.groupBy.column || ''}
                onChange={(column) => set({ groupBy: { ...control.groupBy, column } })}
                options={[...new Set(chosen)]}
              />
            </Field>
          )}
        </div>
      )}
      </>
      )}
    </div>
  )
}

const GROUP_HINTS = {
  '': 'Every combination that exists is its own value.',
  merge:
    'Each value of that column once, counted across the others — picking “Red” filters every variant in red.',
  heading: 'Every combination stays a value, listed under a heading for each value of that column, with its total.',
}

const VIA = {
  own: { label: 'its own tab', cls: 'bg-indigo-50 text-indigo-600 ring-indigo-200' },
  column: { label: 'same column', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  link: { label: 'bound column', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  key: { label: 'by key', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  none: { label: 'not narrowed', cls: 'bg-slate-100 text-slate-400 ring-slate-200' },
}

/**
 * What this control actually does to each tab on the page.
 *
 * Reach is the one setting whose effect is invisible until you save, open
 * the dashboard and notice a table that did not move. Showing the answer
 * where the decision is made turns a guess into a fact -- and the
 * calculation is the engine's own, so it cannot drift from what will happen.
 */
function Coverage({ control, tabColumns, labelFor }) {
  const rows = controlCoverage(control, tabColumns)
  if (rows.length === 0) return null
  const missed = rows.filter((r) => r.via === 'none').length

  return (
    <div className="rounded-lg border border-slate-100 bg-white p-1.5">
      <div className="flex flex-wrap gap-1">
        {rows.map((row) => {
          const via = VIA[row.via] || VIA.none
          return (
            <span
              key={row.tab}
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] ring-1 ${via.cls}`}
              title={row.column ? `${labelFor(row.tab)} · ${row.column}` : 'This control says nothing about this tab'}
            >
              <strong className="font-semibold">{labelFor(row.tab)}</strong>
              <span className="opacity-70">{via.label}</span>
            </span>
          )
        })}
      </div>
      {missed > 0 && (
        <p className="mt-1 text-[10px] text-slate-400">
          {missed} {missed === 1 ? 'tab is' : 'tabs are'} left alone. Give the control a key column, or bind one
          below, to reach {missed === 1 ? 'it' : 'them'}.
        </p>
      )}
    </div>
  )
}

/**
 * Every page-level control in one place: dropdowns, chips, sliders, date
 * ranges and condition buttons, in one ordered list.
 *
 * They were two panels ("Filters" and "Buttons") writing two arrays, which
 * forced a split that meant nothing to the person using the dashboard -- a
 * Status dropdown and a "Pending invoices" button both just narrow what
 * you're looking at, and they could never sit next to each other. Order in
 * this list is order on the dashboard.
 */
/** The distinct columns a button's conditions actually name. */
function conditionColumns(control) {
  const out = []
  for (const c of control?.conditions || []) {
    if (c?.column && !out.includes(c.column)) out.push(c.column)
  }
  return out
}

/**
 * A value box that can be picked from as well as typed into.
 *
 * A `datalist`, not a `select`: a fixed value may legitimately name
 * something the column does not hold today, and a select would make that
 * impossible to express. The list is every value the last sync saw, narrowed
 * by nothing -- an admin choosing a value is describing what the data CAN
 * say, not what it happens to be saying while they choose.
 */
/**
 * The value a control starts on, PICKED rather than typed.
 *
 * It used to be a text box with a `datalist` behind it, which is a hint no
 * browser shows until you start typing and several show not at all. So the
 * column's own values are on screen: one press sets the default, and for a
 * multi-choice or chips control the presses add up.
 *
 * The box stays. The values are what the column held at the last sync, and
 * a sheet gets new ones every day -- so a default that is not in the list
 * yet has to remain possible to write.
 *
 * `takesMany` decides the shape, not the look: a many-valued default is
 * stored as one comma-separated string, which is how the engine has always
 * read it. See lib/pageControls.js, including the one value that shape
 * cannot carry.
 */
function ValueBox({ value, onChange, choices, control }) {
  const listId = useId()
  const list = Array.isArray(choices) && choices.length > 0 ? choices : null

  // A date control's default is a PERIOD, not a date. "Opens on this month
  // to date" is the default worth having, and it is still right next month;
  // a typed date is a default that is wrong the day after it is set. Fixed
  // controls get the same box, which is where this earns most of its keep:
  // "this page is always the current financial year", forever, unattended.
  if (control?.kind === 'date') {
    const chosenPreset = isDatePreset(value) ? value : ''
    const today = chosenPreset
      ? describeRange(resolveDatePreset(chosenPreset, { fyStart: control.fyStart }))
      : ''
    return (
      <>
        <Select
          value={chosenPreset}
          onChange={onChange}
          options={[{ value: '', label: '— no period —' }, ...DATE_PRESETS]}
        />
        {today && <p className="mt-1 text-[10px] text-slate-400">Today that is {today}.</p>}
      </>
    )
  }
  const takesMany = takesManyValues(control)
  const chosen = takesMany ? defaultList(control) : [String(value ?? '').trim()].filter(Boolean)

  // Several values: the same checkbox list every "is one of" uses, with
  // search -- a row of chips stopped being usable past a few dozen values.
  if (takesMany) {
    return (
      <>
        <MultiValuePicker
          values={chosen}
          onChange={(listed) => onChange(joinValues(listed))}
          options={list || []}
          placeholder={list ? `Tick values (${list.length})` : 'Type values…'}
          className="w-full"
          ariaLabel="Default values"
        />
        {list && <p className="mt-0.5 text-[10px] text-slate-400">{list.length} values at the last sync</p>}
      </>
    )
  }

  return (
    <>
      <TextInput
        value={value}
        onChange={onChange}
        placeholder={list ? `pick below, or type` : '—'}
        list={list ? listId : undefined}
      />
      {list && (
        <>
          <datalist id={listId}>
            {list.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <div className="mt-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
            {list.map((v) => {
              const on = chosen.includes(v)
              // A comma-separated default cannot carry a value with a comma
              // in it, and "SPLENDOR PLUS, BLACK" is a real cell in a real
              // sheet. Offered and refused with the reason, rather than
              // saved as two values that match nothing.
              const usable = !takesMany || canBeDefault(v)
              return (
                <button
                  key={v}
                  disabled={!usable}
                  onClick={() => onChange(takesMany ? toggleDefault(control, v) : on ? '' : v)}
                  title={
                    usable
                      ? on
                        ? 'Remove from the default'
                        : 'Use as the default'
                      : 'This value has a comma in it, and several defaults are stored separated by commas'
                  }
                  className={`max-w-[12rem] truncate rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                    on
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {v}
                </button>
              )
            })}
          </div>
          <p className="mt-0.5 text-[10px] text-slate-400">
            {list.length} value{list.length === 1 ? '' : 's'} at the last sync
            {takesMany ? ' · press several' : ' · press again to clear'}
          </p>
        </>
      )}
    </>
  )
}

export default function ControlsPanel({
  tabs,
  tabHeaders,
  controls,
  setControls,
  views,
  setViews,
  hideSearch,
  setHideSearch,
  // What a one-shot button can be pointed at: the other pages, the other
  // dashboards, and this page's own widgets. Supplied by whichever screen
  // is hosting the panel, because only it knows -- the admin screen and
  // the on-page editor have different ideas of "the other pages", and both
  // are right for where they are.
  targets = {},
}) {
  const { labelFor, valuesFor } = useWorkspaceCtx()
  const ops = listOps(controls, setControls)
  const [adding, setAdding] = useState('select')
  const [openId, setOpenId] = useState(null)

  const columnsOf = (tab) => tabHeaders?.[tab] || []

  // The page's own tabs, as the engine sees them -- so the coverage strip
  // below answers with the same rules the dashboard will actually apply.
  const tabColumns = useMemo(() => {
    const out = {}
    for (const tab of tabs || []) {
      const ref = optValue(tab)
      if (ref) out[ref] = columnsOf(ref)
    }
    return out
  }, [tabs, tabHeaders])

  function add() {
    const tab = optValue(tabs[0])
    if (!tab) return
    const cols = columnsOf(tab)
    const meta = kindMeta(adding)

    const base = {
      id: uid('c'),
      kind: adding,
      label: meta.label,
      tab,
      width: 'auto',
      advanced: false,
      hidden: false,
      mode: 'live',
    }

    if (adding === 'button') {
      Object.assign(base, {
        label: `Button ${controls.filter(isButton).length + 1}`,
        icon: '',
        color: PALETTE[controls.length % PALETTE.length],
        match: 'all',
        group: '',
        defaultOn: false,
        conditions: [{ tab, column: '', operator: 'is_not_empty', value: '', value2: '' }],
      })
    } else {
      // Point a new control at a column that suits its kind, so it does
      // something sensible the moment it's added rather than needing two
      // more clicks before it will even render.
      const dateCol = cols.find(looksLikeDateColumn)
      const column = ['date', 'dateslider'].includes(adding) ? dateCol || cols[0] || '' : cols[0] || ''
      Object.assign(base, {
        column,
        label: column || meta.label,
        links: [],
        // The cautious reach by default: a new control cannot empty a table
        // its author has not thought about yet.
        reach: 'named',
        keyColumn: '',
        keyLinks: [],
        format: 'comma',
        ...(adding === 'threshold' ? { direction: 'gte' } : null),
        ...(adding === 'stepper' ? { steps: '0, 25, 50, 75, 100' } : null),
        ...(adding === 'dateslider' ? { maxDays: 365 } : null),
      })
    }

    ops.add(base)
    setOpenId(base.id)
  }

  if (tabs.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
        This page has no tabs yet — connect a spreadsheet under “Data Sources”, then select it for this page under
        “Pages”.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <Field label="Add a control" className="w-72">
          <Select value={adding} onChange={setAdding} options={KIND_OPTIONS} />
        </Field>
        <Btn variant="accent" onClick={add}>
          <Plus size={13} /> Add
        </Btn>
        <div className="ml-auto flex items-center gap-3">
          <Toggle
            checked={!hideSearch}
            onChange={(v) => setHideSearch(!v)}
            label="Show the global search box"
          />
        </div>
      </div>

      {controls.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
          No controls yet. Add a dropdown, a slider or a condition button above — they’ll appear on the dashboard in
          the order you list them here.
        </p>
      )}

      {/* --- The controls -------------------------------------------- */}
      <div className="space-y-2">
        {controls.map((control, index) => {
          const open = openId === control.id
          const meta = kindMeta(control.kind)
          const set = (patch) => ops.update(control.id, patch)
          const cols = columnsOf(control.tab)
          const mode = controlMode(control)
          const fixedButDoesNothing =
            mode === 'fixed' &&
            (isButton(control)
              ? !control.defaultOn
              : control.defaultValue === undefined || control.defaultValue === null || control.defaultValue === '')

          return (
            <div
              key={control.id}
              className={`rounded-xl border bg-white transition-colors ${
                open ? 'border-indigo-300 p-3 shadow-sm' : 'border-slate-200 p-2'
              } ${mode === 'off' ? 'opacity-50' : ''} ${mode === 'fixed' ? 'ring-1 ring-indigo-200' : ''}`}
            >
              <div className={`flex flex-wrap items-center gap-2 ${open ? 'mb-2' : ''}`}>
                <button
                  onClick={() => setOpenId(open ? null : control.id)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <ChevronRight size={15} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
                </button>
                <span className="w-5 text-center text-sm text-slate-400">{meta.icon}</span>

                {mode === 'fixed' && (
                  <span
                    className="flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-indigo-600"
                    title="Always applied, never shown on the page"
                  >
                    <Lock size={9} /> fixed
                  </span>
                )}

                {open ? (
                  <LiveTextField
                    value={control.label}
                    onChange={(v) => set({ label: v })}
                    columns={cols}
                    kind={control.kind === 'button' ? 'button' : 'control'}
                    className="w-72"
                    placeholder="Label"
                  />
                ) : (
                  <button onClick={() => setOpenId(control.id)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-medium text-ink">{control.label || 'Untitled control'}</p>
                    <p className="truncate text-[11px] text-slate-400">
                      {meta.label}
                      {control.column && ` · ${control.column}`}
                      {control.tab && ` · ${labelFor(control.tab)}`}
                      {controlWidth(control) && ` · ${controlWidth(control)}px`}
                      {control.advanced && ' · behind “More”'}
                      {control.hidden && ' · hidden'}
                      {isButton(control) && control.group && ` · group “${control.group}”`}
                    </p>
                  </button>
                )}

                <div className="ml-auto flex items-center gap-1">
                  <button
                    onClick={() => ops.add({ ...control, id: uid('c'), label: `${control.label} (copy)` })}
                    className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600"
                    title="Duplicate"
                  >
                    <Copy size={14} />
                  </button>
                  <RowControls
                    onUp={() => ops.move(index, -1)}
                    onDown={() => ops.move(index, 1)}
                    onDelete={() => ops.remove(control.id)}
                    isFirst={index === 0}
                    isLast={index === controls.length - 1}
                  />
                </div>
              </div>

              {open && (
                <div className="space-y-2 border-t border-slate-100 pt-2">
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    <Field label="Kind">
                      <Select value={control.kind} onChange={(v) => set({ kind: v })} options={KIND_OPTIONS} />
                    </Field>
                    <Field label="Tab">
                      <Select value={control.tab} onChange={(v) => set({ tab: v, column: '' })} options={tabs} />
                    </Field>
                    {kindNeedsColumn(control.kind) && (
                      <Field label="Column">
                        <Select
                          value={control.column || ''}
                          onChange={(v) => set({ column: v, label: control.label || v })}
                          options={cols}
                          placeholder="— pick a column —"
                        />
                      </Field>
                    )}
                    {/* One setting over both shapes a control can take --
                        see NARROWABLE_KINDS in lib/pageControls.js. A list
                        drops the values nothing on the page has any more; a
                        range pulls its ends in to the numbers or dates that
                        are actually there.

                        Three answers rather than two, because not everything
                        that narrows a page is the same kind of thing -- the
                        middle one follows the controls and buttons somebody
                        SET and ignores a clicked chart segment or a word in
                        the search box. See NARROW_SOURCES.

                        Absent on the kinds that read nothing from the rows
                        -- a text box, a button, and the two sliders whose
                        stops the admin types out here. A setting that does
                        nothing is worse than no setting. */}
                    {/* Said here, at the moment it is set up. A button
                        whose target was never chosen is otherwise
                        discovered by whoever presses it, which is a week
                        later and somebody else -- and the bar draws it as
                        unavailable rather than as a thing that silently
                        does nothing. */}
                    {/* What this button DOES. Filtering is one of the
                        things a button can do rather than the only one --
                        see lib/buttonActions.js. First, because every
                        field after it depends on the answer. */}
                    {isButton(control) && (
                      <Field label="When pressed" className="w-56" hint={actionMeta(buttonAction(control)).hint}>
                        <Select
                          value={buttonAction(control)}
                          onChange={(v) => set({ action: v })}
                          options={BUTTON_ACTIONS}
                        />
                      </Field>
                    )}

                    {isButton(control) && buttonAction(control) === 'link' && (
                      <>
                        <Field
                          label="Address"
                          className="w-72"
                          hint="A page, a form, a WhatsApp chat (wa.me/…), a phone number (tel:…)."
                        >
                          <TextInput
                            value={control.url || ''}
                            onChange={(v) => set({ url: v })}
                            placeholder="https://…"
                          />
                        </Field>
                        <div className="pb-1.5">
                          <Toggle
                            checked={control.sameTab === true}
                            onChange={(v) => set({ sameTab: v })}
                            label="Open in this tab"
                          />
                          <p className="ml-5 text-[10px] leading-snug text-slate-400">
                            Off, it opens a new one — a dashboard on a showroom screen that navigates away is one
                            somebody has to find their way back to.
                          </p>
                        </div>
                      </>
                    )}

                    {isButton(control) && buttonAction(control) === 'page' && (
                      <Field label="Go to" className="w-56">
                        <Select
                          value={control.pageId || ''}
                          onChange={(v) => set({ pageId: v })}
                          options={targets.pages || []}
                          placeholder="— pick a page —"
                        />
                      </Field>
                    )}

                    {isButton(control) && buttonAction(control) === 'space' && (
                      <Field label="Switch to" className="w-56">
                        <Select
                          value={control.spaceId || ''}
                          onChange={(v) => set({ spaceId: v })}
                          options={targets.spaces || []}
                          placeholder="— pick a dashboard —"
                        />
                      </Field>
                    )}

                    {isButton(control) && buttonAction(control) === 'view' && (
                      <Field label="Apply" className="w-56" hint="Saved views are set up further down.">
                        <Select
                          value={control.viewId || ''}
                          onChange={(v) => set({ viewId: v })}
                          options={(views || []).map((v) => ({ value: v.id, label: v.label || 'View' }))}
                          placeholder="— pick a view —"
                        />
                      </Field>
                    )}

                    {isButton(control) && buttonAction(control) === 'widget' && (
                      <Field label="Scroll to" className="w-56">
                        <Select
                          value={control.widgetId || ''}
                          onChange={(v) => set({ widgetId: v })}
                          options={targets.widgets || []}
                          placeholder="— pick a widget —"
                        />
                      </Field>
                    )}

                    {isButton(control) && buttonAction(control) === 'sheet' && (
                      <Field label="Whose spreadsheet" className="w-56">
                        <Select
                          value={control.sheetRef || ''}
                          onChange={(v) => set({ sheetRef: v })}
                          options={(tabs || []).map((t) =>
                            typeof t === 'string' ? { value: t, label: labelFor(t) } : t
                          )}
                          placeholder="— pick a tab —"
                        />
                      </Field>
                    )}

                    {isButton(control) && actionProblem(control) && (
                      <p className="col-span-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[10px] text-amber-700 md:col-span-4">
                        {actionProblem(control)}
                      </p>
                    )}

                    {kindNarrows(control.kind) && (
                      <Field label="Narrowing" className="w-72" hint={narrowHint(control)}>
                        <Select
                          value={narrowSourceOf(control)}
                          onChange={(v) => set(narrowPatch(v))}
                          options={NARROW_SOURCES}
                        />
                      </Field>
                    )}
                    {/* Only the financial-year periods read this, but they
                        are the ones a dealership actually runs on -- and
                        April is right for India and wrong for most other
                        places, so it is asked rather than assumed. */}
                    {control.kind === 'date' && (
                      <Field
                        label="Financial year starts"
                        className="w-40"
                        hint="Used by the three financial-year periods."
                      >
                        <Select
                          value={String(control.fyStart || DEFAULT_FY_START)}
                          onChange={(v) => set({ fyStart: Number(v) })}
                          options={MONTH_NAMES.map((label, i) => ({ value: String(i + 1), label }))}
                        />
                      </Field>
                    )}
                    {/* The separator only matters once joining is actually on. */}
                    {['select', 'multi', 'chips'].includes(control.kind) &&
                      controlColumns(control).length > 1 && (
                      <Field label="Joined with" className="w-28" hint="Between the parts.">
                        <TextInput
                          value={control.join ?? DEFAULT_JOIN}
                          onChange={(v) => set({ join: v })}
                          placeholder={DEFAULT_JOIN}
                        />
                      </Field>
                    )}
                    {control.kind === 'chips' && (
                      <Field label="Max chips" hint="0 shows every value.">
                        <TextInput
                          type="number"
                          value={control.maxChips ?? 0}
                          onChange={(v) => set({ maxChips: Math.max(0, Number(v) || 0) })}
                        />
                      </Field>
                    )}
                    {['select', 'multi', 'chips'].includes(control.kind) && (
                      <Field label="Bucket by" hint="Group the values.">
                        <Select
                          value={control.bucket || ''}
                          onChange={(v) => set({ bucket: v })}
                          options={DATE_BUCKETS}
                        />
                      </Field>
                    )}
                    {['select', 'multi', 'chips'].includes(control.kind) && (
                      <Field
                        label="Values to offer"
                        className="w-56"
                        hint={VALUE_SOURCES.find((v) => v.value === valueSourceOf(control))?.hint}
                      >
                        <Select
                          value={valueSourceOf(control)}
                          onChange={(v) => set({ valueSource: v })}
                          options={VALUE_SOURCES}
                        />
                      </Field>
                    )}
                    {/* A number beside each value -- "Pune (412)". See
                        lib/optionStats.js. */}
                    {['select', 'multi', 'chips'].includes(control.kind) && (
                      <OptionStatFields
                        value={control.optionStat}
                        onChange={(optionStat) => set({ optionStat })}
                        columns={cols}
                      />
                    )}
                    {['select', 'multi', 'chips'].includes(control.kind) && (
                      <Field label="Order values by" className="w-52">
                        <Select
                          value={control.optionSort || ''}
                          onChange={(v) => set({ optionSort: v })}
                          options={OPTION_SORTS}
                        />
                      </Field>
                    )}
                    {['select', 'multi', 'chips'].includes(control.kind) &&
                      sortsByColumn(control.optionSort) && (
                      <>
                        <Field label="Order column" className="w-44">
                          <Select
                            value={control.sortColumn || ''}
                            onChange={(v) => set({ sortColumn: v })}
                            options={cols}
                            placeholder="— column —"
                          />
                        </Field>
                        <Field
                          label="Read as"
                          className="w-44"
                          hint="A value covers many rows; this picks the one it sorts on."
                        >
                          <Select
                            value={control.sortReducer || DEFAULT_REDUCER}
                            onChange={(v) => set({ sortReducer: v })}
                            options={SORT_REDUCERS}
                          />
                        </Field>
                      </>
                    )}
                    {bucketNeeds(control.bucket) === 'size' && (
                      <Field
                        label={control.bucket === 'prefix' ? 'How many characters' : 'Band size'}
                        className="w-32"
                      >
                        <TextInput
                          type="number"
                          value={control.bucketSize ?? ''}
                          onChange={(v) => set({ bucketSize: Number(v) || null })}
                          placeholder={control.bucket === 'prefix' ? '3' : '100'}
                        />
                      </Field>
                    )}
                    {bucketNeeds(control.bucket) === 'breaks' && (
                      <Field label="Breakpoints" className="w-48" hint="Comma separated.">
                        <TextInput
                          value={control.bucketBreaks ?? ''}
                          onChange={(v) => set({ bucketBreaks: v })}
                          placeholder="0, 100, 250"
                        />
                      </Field>
                    )}
                    <Field
                      label="Width (px)"
                      hint={
                        controlWidth(control)
                          ? `Exactly ${controlWidth(control)}px on the dashboard.`
                          : 'Blank fits the contents.'
                      }
                    >
                      <div className="flex items-center gap-1">
                        <TextInput
                          type="number"
                          value={control.widthPx ?? ''}
                          onChange={(v) =>
                            // Clearing the box removes the pin AND any named
                            // size the page was saved with, so "blank" really
                            // does mean "fit contents". Cleared is `null`,
                            // never `undefined` -- Firestore rejects the
                            // latter and takes the whole document with it.
                            set({ widthPx: v === '' ? null : Number(v), width: null })
                          }
                          placeholder="auto"
                          className="w-20"
                        />
                        <div className="flex flex-wrap gap-0.5">
                          {WIDTH_PRESETS.map((preset) => (
                            <button
                              key={preset.label}
                              onClick={() => set({ widthPx: preset.px, width: null })}
                              className={`rounded border px-1 py-0.5 text-[10px] transition-colors ${
                                controlWidth(control) === preset.px
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                                  : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                              }`}
                              title={preset.px ? `${preset.px}px` : 'Fit contents'}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </Field>

                    {/* A different measurement from the one above: the
                        button says "Model: 3 selected" and fits in a bar,
                        while the list behind it holds the whole value and
                        does not. Only the kind that HAS a list is asked. */}
                    {control.kind === 'multi' && (
                      <Field
                        label="Open list width (px)"
                        className="w-40"
                        hint={`${MIN_MENU_WIDTH}–${MAX_MENU_WIDTH}. Blank is ${DEFAULT_MENU_WIDTH}; never narrower than the control (${menuWidthFor(control)}px now).`}
                      >
                        <TextInput
                          type="number"
                          value={control.menuWidth ?? ''}
                          onChange={(v) => set({ menuWidth: v === '' ? null : Number(v) })}
                          placeholder={String(DEFAULT_MENU_WIDTH)}
                        />
                      </Field>
                    )}
                  </div>

                  {/* --- Button specifics -------------------------------- */}
                  {isButton(control) && (
                    <>
                      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                        <Field label="Icon">
                          <EmojiPicker value={control.icon} onChange={(v) => set({ icon: v })} placeholder="⏳" />
                        </Field>
                        <Field label="Colour">
                          <input
                            type="color"
                            value={control.color || PALETTE[0]}
                            onChange={(e) => set({ color: e.target.value })}
                            className="h-[30px] w-full rounded-lg border border-slate-200"
                          />
                        </Field>
                        <Field label="Match" hint="How its conditions combine.">
                          <Select
                            value={control.match || 'all'}
                            onChange={(v) => set({ match: v })}
                            options={[
                              { value: 'all', label: 'ALL conditions (AND)' },
                              { value: 'any', label: 'ANY condition (OR)' },
                            ]}
                          />
                        </Field>
                        <Field
                          label="Group"
                          hint="Buttons sharing a group act like radio buttons — only one on at a time."
                        >
                          <TextInput value={control.group} onChange={(v) => set({ group: v })} placeholder="e.g. stage" />
                        </Field>
                      </div>

                      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
                        <p className="mb-1.5 text-[11px] font-medium text-slate-500">Conditions</p>
                        <ConditionBuilder
                          conditions={control.conditions || []}
                          match={control.match || 'all'}
                          tabs={tabs}
                          tabHeaders={tabHeaders}
                          onChange={(conditions) => set({ conditions })}
                        />
                        <p className="mt-1 text-[10px] text-slate-400">
                          A condition names its own tab, so one button can narrow several — and widgets on tabs it
                          never mentions are left alone.
                        </p>
                      </div>
                    </>
                  )}

                  {/* --- Slider tuning ----------------------------------- */}
                  {SLIDER_FILTER_KINDS.includes(control.kind) && (
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2 md:grid-cols-4">
                      {control.kind === 'dateslider' ? (
                        <Field label="Longest span (days)" hint="At the far end it reads “all”.">
                          <TextInput
                            type="number"
                            value={control.maxDays ?? 365}
                            onChange={(v) => set({ maxDays: Number(v) || 365 })}
                          />
                        </Field>
                      ) : control.kind === 'stepper' ? (
                        <Field label="Steps" className="md:col-span-2" hint="Comma-separated; the slider snaps to these.">
                          <TextInput
                            value={control.steps || ''}
                            onChange={(v) => set({ steps: v })}
                            placeholder="0, 100000, 500000"
                          />
                        </Field>
                      ) : (
                        <>
                          <Field label="Min" hint="Blank reads it from the data.">
                            <TextInput
                              type="number"
                              value={control.min ?? ''}
                              onChange={(v) => set({ min: v === '' ? null : Number(v) })}
                              placeholder="auto"
                            />
                          </Field>
                          <Field label="Max" hint="Blank reads it from the data.">
                            <TextInput
                              type="number"
                              value={control.max ?? ''}
                              onChange={(v) => set({ max: v === '' ? null : Number(v) })}
                              placeholder="auto"
                            />
                          </Field>
                          <Field label="Step">
                            <TextInput
                              type="number"
                              value={control.step ?? ''}
                              onChange={(v) => set({ step: v === '' ? null : Number(v) })}
                              placeholder="auto"
                            />
                          </Field>
                        </>
                      )}

                      {control.kind === 'threshold' && (
                        <Field label="Direction">
                          <Select
                            value={control.direction || 'gte'}
                            onChange={(v) => set({ direction: v })}
                            options={[
                              { value: 'gte', label: 'At least (≥)' },
                              { value: 'lte', label: 'At most (≤)' },
                            ]}
                          />
                        </Field>
                      )}

                      {control.kind !== 'dateslider' && (
                        <Field label="Number format">
                          <Select
                            value={control.format || 'comma'}
                            onChange={(v) => set({ format: v })}
                            options={NUMBER_FORMATS}
                          />
                        </Field>
                      )}
                    </div>
                  )}

                  {['select', 'multi', 'chips'].includes(control.kind) && (
                    <JoinColumns control={control} cols={cols} set={set} />
                  )}

                  {/* --- Reach ------------------------------------------- */}
                  {/* A button says what it wants in conditions rather than in
                      one column, but "will this narrow my other table?" is
                      the same question and deserves the same three answers.
                      Until now it had only the first of them. */}
                  <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
                      <div className="mb-1.5 flex flex-wrap items-end gap-2">
                        <Field label="How far this reaches" className="w-72">
                          <Select
                            value={control.reach || 'named'}
                            onChange={(v) => set({ reach: v })}
                            options={[
                              {
                                value: 'named',
                                label: isButton(control)
                                  ? 'Only the tabs its conditions name'
                                  : 'Only its own tab and the ones listed below',
                              },
                              {
                                value: 'auto',
                                label: isButton(control)
                                  ? 'Every tab with a column of that name'
                                  : 'Every tab with a column of this name',
                              },
                              { value: 'key', label: 'The whole page — by column, else by key' },
                            ]}
                          />
                        </Field>
                        {control.reach === 'key' && (
                          <Field label="Key column" className="w-48" hint="Shared id, e.g. VIN.">
                            <Select
                              value={control.keyColumn || ''}
                              onChange={(v) => set({ keyColumn: v })}
                              options={columnsOf(control.tab)}
                              placeholder="— key column —"
                            />
                          </Field>
                        )}
                      </div>

                      <p className="mb-1.5 text-[10px] text-slate-400">
                        {control.reach === 'key'
                          ? 'Tabs without that column are narrowed to the keys still standing on this control’s own tab — so a review table with no “DSE Name” still follows a DSE filter, by VIN.'
                          : control.reach === 'auto'
                            ? 'New tabs are covered the day they are added, as long as the column is named the same.'
                            : isButton(control)
                              ? 'Tabs no condition mentions are untouched, so one button can’t accidentally empty your GOOGLE REVIEW table.'
                              : 'Tabs not listed are untouched, so a MASTER filter can’t accidentally empty your GOOGLE REVIEW table.'}
                      </p>

                      <Coverage control={control} tabColumns={tabColumns} labelFor={labelFor} />

                      <p className="mb-1 mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <LinkIcon size={11} /> Bind a specific tab to a differently-named column
                        <span className="font-normal text-slate-400">(optional)</span>
                      </p>

                      <div className="space-y-1.5">
                        {(control.links || []).map((link, li) => (
                          <div key={li} className="flex items-center gap-2">
                            <Select
                              value={link.tab}
                              onChange={(v) => {
                                const next = [...control.links]
                                next[li] = { tab: v, column: '', from: next[li]?.from || '' }
                                set({ links: next })
                              }}
                              options={tabs.filter((t) => optValue(t) !== control.tab)}
                              placeholder="— tab —"
                              className="w-48"
                            />
                            {/* Which of the button's own columns this one
                                stands in for. A button naming a single column
                                needs no answer: the link applies to every
                                condition, and one IS every. */}
                            {isButton(control) && conditionColumns(control).length > 1 && (
                              <Select
                                value={link.from || ''}
                                onChange={(v) => {
                                  const next = [...control.links]
                                  next[li] = { ...next[li], from: v }
                                  set({ links: next })
                                }}
                                options={[
                                  { value: '', label: 'for every condition' },
                                  ...conditionColumns(control).map((c) => ({ value: c, label: `in place of ${c}` })),
                                ]}
                                className="w-48"
                              />
                            )}
                            <Select
                              value={link.column}
                              onChange={(v) => {
                                const next = [...control.links]
                                next[li] = { ...next[li], column: v }
                                set({ links: next })
                              }}
                              options={columnsOf(link.tab)}
                              placeholder="— column —"
                              className="w-56"
                            />
                            <button
                              onClick={() => set({ links: control.links.filter((_, i) => i !== li) })}
                              className="text-slate-300 hover:text-rose-500"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <button
                        onClick={() => set({ links: [...(control.links || []), { tab: '', column: '' }] })}
                        className="mt-1.5 text-[11px] text-indigo-600 underline disabled:opacity-40"
                        disabled={tabs.length < 2}
                      >
                        + link another tab
                      </button>
                      {control.reach === 'key' && (
                        <div className="mt-2 border-t border-slate-100 pt-2">
                          <p className="mb-1 text-[11px] font-medium text-slate-500">
                            Key column on other tabs{' '}
                            <span className="font-normal text-slate-400">
                              (only where it isn’t also called “{control.keyColumn || '—'}”)
                            </span>
                          </p>
                          <div className="space-y-1.5">
                            {(control.keyLinks || []).map((link, li) => (
                              <div key={li} className="flex items-center gap-2">
                                <Select
                                  value={link.tab}
                                  onChange={(v) => {
                                    const next = [...(control.keyLinks || [])]
                                    next[li] = { tab: v, column: '' }
                                    set({ keyLinks: next })
                                  }}
                                  options={tabs.filter((t) => optValue(t) !== control.tab)}
                                  placeholder="— tab —"
                                  className="w-48"
                                />
                                <Select
                                  value={link.column}
                                  onChange={(v) => {
                                    const next = [...(control.keyLinks || [])]
                                    next[li] = { ...next[li], column: v }
                                    set({ keyLinks: next })
                                  }}
                                  options={columnsOf(link.tab)}
                                  placeholder="— its key column —"
                                  className="w-56"
                                />
                                <button
                                  onClick={() => set({ keyLinks: (control.keyLinks || []).filter((_, i) => i !== li) })}
                                  className="text-slate-300 hover:text-rose-500"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                          <button
                            onClick={() => set({ keyLinks: [...(control.keyLinks || []), { tab: '', column: '' }] })}
                            className="mt-1.5 text-[11px] text-indigo-600 underline"
                          >
                            + map a tab’s key column
                          </button>
                        </div>
                      )}
                  </div>

                  {/* --- Its own rule ------------------------------------ */}
                  {/* A button already says what it wants in conditions, and
                      offers no values, so it has nothing to narrow here. */}
                  {!isButton(control) && (
                    <div className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-2">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <p className="text-[11px] font-medium text-indigo-700">
                          Only offer values from rows where{' '}
                          <span className="font-normal text-slate-400">— optional</span>
                        </p>
                        {conditionCount(control) > 0 && (
                          <Select
                            value={control.rowMatch === 'any' ? 'any' : 'all'}
                            onChange={(v) => set({ rowMatch: v })}
                            options={[
                              { value: 'all', label: 'ALL of these (AND)' },
                              { value: 'any', label: 'ANY of these (OR)' },
                            ]}
                            className="w-44"
                          />
                        )}
                      </div>

                      <ConditionBuilder
                        conditions={control.rowConditions || []}
                        match={control.rowMatch === 'any' ? 'any' : 'all'}
                        tabs={[control.tab]}
                        tabHeaders={tabHeaders}
                        onChange={(rowConditions) => set({ rowConditions })}
                        compact
                      />

                      <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
                        Narrows what this control <strong>offers</strong>, not what it filters — a control that
                        changed the page while nothing was selected in it is one nobody could account for. A
                        “DSE” dropdown can list only the ones still employed without hiding anybody’s old rows.
                      </p>
                      {(control.rowConditions || []).length === 0 && (
                        <button
                          onClick={() => set({ rowConditions: [emptyRowCondition(control.tab)] })}
                          className="mt-1.5 text-[11px] text-indigo-600 underline"
                        >
                          + add a condition
                        </button>
                      )}
                    </div>
                  )}

                  {/* --- When it is on the page at all ------------------- */}
                  {/* A page that unfolds: the model dropdown appears once a
                      brand has been picked. Deliberately NOT self-
                      referential -- a control that hid itself the moment it
                      was set would be one nobody could unset -- so this
                      control is left off both lists below. */}
                  <div className="border-t border-slate-100 pt-2">
                    <VisibilityEditor
                      owner={control}
                      set={set}
                      filters={controls.filter((c) => c.id !== control.id && c.kind !== 'button')}
                      buttons={controls.filter((c) => c.id !== control.id && holdsState(c))}
                      tabs={[control.tab]}
                      tabHeaders={tabHeaders}
                    />
                  </div>

                  {/* --- Placement --------------------------------------- */}
                  <div className="flex flex-wrap items-end gap-4 border-t border-slate-100 pt-2">
                    <Field label="On the page" className="w-72">
                      <Select
                        value={mode}
                        onChange={(v) => set({ mode: v, hidden: v === 'off' })}
                        options={CONTROL_MODES}
                      />
                    </Field>
                    {mode === 'live' && (
                      <div className="pb-1.5">
                        <Toggle
                          checked={!!control.advanced}
                          onChange={(v) => set({ advanced: v })}
                          label="Tuck behind “More”"
                        />
                      </div>
                    )}
                    {isButton(control) ? (
                      <div className="pb-1.5">
                        <Toggle
                          checked={!!control.defaultOn}
                          onChange={(v) => set({ defaultOn: v })}
                          label={mode === 'fixed' ? 'Applied (leave on)' : 'On by default'}
                        />
                      </div>
                    ) : (
                      <Field
                        label={mode === 'fixed' ? 'Fixed value' : 'Default value'}
                        className="w-48"
                        hint={mode === 'fixed' ? 'What the page always shows.' : 'Blank opens unfiltered.'}
                      >
                        <ValueBox
                          control={control}
                          value={control.defaultValue ?? ''}
                          onChange={(v) => set({ defaultValue: v })}
                          choices={valuesFor(control.tab, control.column)}
                        />
                      </Field>
                    )}
                  </div>

                  {/* Which of the column's values this control offers. Every
                      one of them is right for a status with five and wrong
                      for a column with ninety, where what belongs on the
                      page is the four that matter. */}
                  {valueSourceOf(control) === 'picked' &&
                    ['select', 'multi', 'chips'].includes(control.kind) && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2">
                      <div className="mb-1 flex items-baseline justify-between">
                        <p className="text-[11px] font-medium text-slate-500">
                          The values this control offers, in this order
                        </p>
                        <button
                          onClick={() => set({ pickedValues: valuesFor(control.tab, control.column) })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-50"
                          title="Start from every value the column has"
                        >
                          Pick all
                        </button>
                      </div>
                      <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                        {valuesFor(control.tab, control.column).map((v) => {
                          const on = pickedValues(control).includes(v)
                          return (
                            <button
                              key={v}
                              onClick={() => set({ pickedValues: togglePicked(control, v) })}
                              className={`max-w-[12rem] truncate rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                                on
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                              }`}
                              title={on ? 'Remove from the control' : 'Offer this value'}
                            >
                              {on ? `${pickedValues(control).indexOf(v) + 1}. ` : ''}
                              {v}
                            </button>
                          )
                        })}
                        {valuesFor(control.tab, control.column).length === 0 && (
                          <span className="text-[11px] text-slate-400">
                            No values known yet — open <strong>Data Sources</strong> and sync this spreadsheet.
                          </span>
                        )}
                      </div>
                      {pickedValues(control).length === 0 ? (
                        <p className="mt-1 text-[11px] text-amber-700">
                          Nothing picked, so the control still offers every value — an empty list would be a control
                          with nothing on it.
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] leading-snug text-slate-400">
                          {pickedValues(control).length} of {valuesFor(control.tab, control.column).length}
                          {control.optionSort
                            ? ' · ordered by the sort above'
                            : ' · in the order you picked them'}
                          . A value the data no longer has is left out, like any other.
                        </p>
                      )}
                    </div>
                  )}

                  {mode === 'fixed' && (
                    <p
                      className={`rounded-lg px-2 py-1 text-[10px] ${
                        fixedButDoesNothing
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-indigo-50/70 text-indigo-600'
                      }`}
                    >
                      {fixedButDoesNothing
                        ? isButton(control)
                          ? 'Switch this on above, or the page rule does nothing.'
                          : 'Give it a fixed value, or the page rule does nothing.'
                        : 'A rule of the page, not a control on it: always applied, never shown, and untouched by Reset or a saved view. Only an admin can change it.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <ViewsEditor views={views} setViews={setViews} controls={controls} />
    </div>
  )
}

/**
 * Saved views: a named snapshot of every control's value.
 *
 * "This month's pending invoices" becomes one click rather than six, and
 * because a view stores control VALUES rather than raw conditions, it keeps
 * working when an admin later re-tunes what a control does.
 */
function ViewsEditor({ views, setViews, controls }) {
  const ops = listOps(views, setViews)

  return (
    <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
          <Bookmark size={11} /> Saved views ({views.length})
        </p>
        <Btn onClick={() => ops.add(emptyView(`View ${views.length + 1}`))} className="!py-0.5">
          <Plus size={11} /> Add view
        </Btn>
        <p className="ml-auto max-w-md text-[10px] text-slate-500">
          A view is a one-click preset of the controls above. Set the values here by control; users see them as
          buttons at the top of the bar.
        </p>
      </div>

      {views.length === 0 && (
        <p className="py-1 text-[10px] text-slate-400">
          None. Views are worth adding once people are setting the same three controls every morning.
        </p>
      )}

      <div className="space-y-2">
        {views.map((view, index) => {
          const set = (patch) => ops.update(view.id, patch)
          return (
            <div key={view.id} className="rounded-lg border border-slate-200 bg-white p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <TextInput value={view.label} onChange={(v) => set({ label: v })} placeholder="View name" className="w-44" />
                <EmojiPicker value={view.icon} onChange={(v) => set({ icon: v })} placeholder="⭐" className="w-14" />
                <input
                  type="color"
                  value={view.color || PALETTE[0]}
                  onChange={(e) => set({ color: e.target.value })}
                  className="h-[30px] w-10 rounded-lg border border-slate-200"
                />
                <div className="ml-auto">
                  <RowControls
                    onUp={() => ops.move(index, -1)}
                    onDown={() => ops.move(index, 1)}
                    onDelete={() => ops.remove(view.id)}
                    isFirst={index === 0}
                    isLast={index === views.length - 1}
                  />
                </div>
              </div>

              <div className="mt-1.5 grid grid-cols-1 gap-1 md:grid-cols-2">
                {controls.map((control) =>
                  isButton(control) ? (
                    <label key={control.id} className="flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={(view.buttons || []).includes(control.id)}
                        onChange={() => {
                          const on = (view.buttons || []).includes(control.id)
                          set({
                            buttons: on
                              ? view.buttons.filter((b) => b !== control.id)
                              : [...(view.buttons || []), control.id],
                          })
                        }}
                      />
                      <span className="truncate text-slate-600">{control.label}</span>
                    </label>
                  ) : (
                    <div key={control.id} className="flex items-center gap-1.5">
                      <span className="w-28 shrink-0 truncate text-[11px] text-slate-500" title={control.label}>
                        {control.label}
                      </span>
                      <TextInput
                        value={
                          typeof view.values?.[control.id] === 'object'
                            ? JSON.stringify(view.values[control.id])
                            : view.values?.[control.id] ?? ''
                        }
                        onChange={(v) => {
                          const next = { ...(view.values || {}) }
                          // A range control's value is an object; accepting
                          // JSON here means one text box can express every
                          // control kind without a bespoke editor each.
                          if (v === '') delete next[control.id]
                          else if (v.trim().startsWith('{')) {
                            try {
                              next[control.id] = JSON.parse(v)
                            } catch {
                              next[control.id] = v
                            }
                          } else next[control.id] = v
                          set({ values: next })
                        }}
                        placeholder="— any —"
                      />
                    </div>
                  )
                )}
                {controls.length === 0 && (
                  <p className="text-[10px] text-slate-400">Add some controls first.</p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
