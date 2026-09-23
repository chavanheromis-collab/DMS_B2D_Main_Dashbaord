import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import {
  columnOptions,
  countInWindow,
  dateTree,
  isDateColumn,
  nodeState,
  setAllOptions,
  toggleOption,
} from '../lib/columnFilters'
import {
  CUSTOM_RANGE,
  DATE_PRESET_GROUPS,
  dateValueIsSet,
  dateWindow,
  datePresetLabel,
  describeRange,
  toDateInput,
} from '../lib/datePresets'

const MARGIN = 8

// A date column is a handful of tables' worth of distinct values once it
// holds timestamps, and the flat list's usual cap would cut the tree off
// part-way through a month -- leaving a ticked box that does not cover the
// days it says it does.
const DATE_OPTION_CAP = 50000

// The periods a finger goes to first. Everything else is one select away.
const QUICK_PERIODS = ['today', 'yesterday', 'last_7', 'last_30', 'this_month', 'last_month']

// A flat search over a very long date column stops drawing here; narrowing
// the search is quicker than scrolling past this many lines anyway.
const FLAT_RENDER_CAP = 500

/**
 * The dropdown behind a column header's funnel — the Excel / Sheets filter.
 *
 * Portalled to `<body>` and positioned fixed, for the same reason the
 * pipeline's stage popup is: the table scrolls inside a card with
 * `overflow: auto`, so a menu rendered in the header would be clipped by the
 * first row it tried to cover.
 *
 * A column that holds dates gets a smarter menu: named periods and a typed
 * range on top, and the values as a year → month → day tree underneath in
 * place of four hundred lines of "12/05/2024". Every other column is exactly
 * what it always was.
 */
export default function ColumnFilterMenu({
  column,
  anchorRect,
  rows,
  filters,
  onChange,
  onSort,
  sort,
  onClose,
  dateOrder = 'DMY',
}) {
  const ref = useRef(null)
  const [query, setQuery] = useState('')
  const [pos, setPos] = useState(null)

  const filter = filters?.[column] || {}

  const isDate = useMemo(() => isDateColumn(rows, column, dateOrder), [rows, column, dateOrder])
  const options = useMemo(
    () => columnOptions(rows, column, filters, isDate ? DATE_OPTION_CAP : 1000, { dateOrder }),
    [rows, column, filters, isDate, dateOrder]
  )

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((o) => o.label.toLowerCase().includes(q))
  }, [options, query])

  // What the date filter means today. Recomputed with the value, and
  // resolved again by the filter itself when it runs -- this is only the
  // display, so a menu left open over midnight cannot filter by one day and
  // show another.
  const range = useMemo(() => (dateValueIsSet(filter.date) ? dateWindow(filter.date) : null), [filter.date])
  const windowed = Boolean(range && (range.from || range.to))

  const tree = useMemo(() => (isDate ? dateTree(options, dateOrder) : null), [isDate, options, dateOrder])
  // The newest year is open to start with: it is nearly always the one being
  // looked for, and a tree with everything shut is a tree that needs three
  // clicks before it shows anything.
  const [open, setOpen] = useState(() => new Set())
  const [openedFor, setOpenedFor] = useState(null)
  useEffect(() => {
    if (!tree || openedFor === column) return
    setOpen(new Set(tree.years[0] ? [tree.years[0].key] : []))
    setOpenedFor(column)
  }, [tree, column, openedFor])

  const showTree = Boolean(tree) && !query.trim()

  // Placed after measuring, so a menu near the right edge or the bottom of
  // the window flips instead of hanging off it.
  useLayoutEffect(() => {
    if (!anchorRect || !ref.current) return
    const box = ref.current.getBoundingClientRect()
    const left = Math.max(MARGIN, Math.min(anchorRect.left, window.innerWidth - box.width - MARGIN))
    const below = anchorRect.bottom + 6
    const top = below + box.height > window.innerHeight - MARGIN
      ? Math.max(MARGIN, anchorRect.top - box.height - 6)
      : below
    setPos({ left, top })
  }, [anchorRect, shown.length, isDate, showTree])

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose()
    }
    function onDown(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose()
    }
    // A fixed menu would drift away from its header on scroll, so close it.
    function onScroll(e) {
      if (ref.current && e.target && ref.current.contains(e.target)) return
      onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const allShown = shown.length > 0 && shown.every((o) => o.selected)
  const noneShown = shown.length > 0 && shown.every((o) => !o.selected)

  /** Writes the date part of the filter, dropping the key when it says nothing. */
  function setDate(date) {
    const { date: _old, ...rest } = filter
    onChange(column, dateValueIsSet(date) ? { ...rest, date } : rest)
  }

  /** One end of the range typed. Kept in order, so from ≤ to. */
  function typeEnd(which, text) {
    let from = which === 'from' ? text : toDateInput(range?.from)
    let to = which === 'to' ? text : toDateInput(range?.to)
    if (from && to && from > to) [from, to] = [to, from]
    setDate({ preset: CUSTOM_RANGE, from, to })
  }

  const preset = filter.date?.preset || ''
  const inRange = windowed ? countInWindow(options, range, dateOrder) : 0

  const toggleNode = (list) => onChange(column, setAllOptions(filter, list, nodeState(list) !== 'all'))
  const toggleOpen = (key) =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const outside = (list) => windowed && countInWindow(list, range, dateOrder) === 0

  const style = pos
    ? { position: 'fixed', top: pos.top, left: pos.left, visibility: 'visible' }
    : { position: 'fixed', top: -9999, left: -9999, visibility: 'hidden' }

  return createPortal(
    <>
      <div className="fixed inset-0 z-[1200]" onMouseDown={onClose} />
      <div
        ref={ref}
        style={style}
        className={`pop-in z-[1201] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl ${
          isDate ? 'w-72' : 'w-64'
        }`}
      >
        <div className="flex items-center gap-1.5 border-b border-slate-100 px-2.5 py-2">
          {isDate && <CalendarDays size={12} className="shrink-0 text-indigo-500" />}
          <p className="truncate text-[11px] font-semibold text-slate-700" title={column}>
            {column}
          </p>
        </div>

        {/* --- Sort ---------------------------------------------------- */}
        <div className="flex gap-1 border-b border-slate-100 px-2 py-1.5">
          <button
            onClick={() => onSort(column, 'asc')}
            className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] ${
              sort?.dir === 'asc' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ArrowUp size={11} /> {isDate ? 'Oldest first' : 'A → Z'}
          </button>
          <button
            onClick={() => onSort(column, 'desc')}
            className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] ${
              sort?.dir === 'desc' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ArrowDown size={11} /> {isDate ? 'Newest first' : 'Z → A'}
          </button>
        </div>

        {/* --- The period, for a date column ---------------------------- */}
        {isDate && (
          <div className="space-y-1.5 border-b border-slate-100 px-2 py-2">
            <div className="flex flex-wrap gap-1">
              {QUICK_PERIODS.map((value) => (
                <button
                  key={value}
                  onClick={() => setDate(preset === value ? {} : { preset: value })}
                  // Stored by NAME and worked out when the filter runs, so
                  // "Last 7 days" is still the last seven days tomorrow.
                  className={`rounded-full border px-2 py-0.5 text-[10px] transition-colors ${
                    preset === value
                      ? 'border-indigo-300 bg-indigo-600 font-semibold text-white'
                      : 'border-slate-200 text-slate-600 hover:border-indigo-200 hover:bg-indigo-50'
                  }`}
                >
                  {datePresetLabel(value)}
                </button>
              ))}
            </div>

            <select
              value={preset && !QUICK_PERIODS.includes(preset) ? preset : ''}
              onChange={(e) => setDate(e.target.value ? { preset: e.target.value } : {})}
              aria-label="More periods"
              className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-600"
            >
              <option value="">More periods…</option>
              {DATE_PRESET_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.presets.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {/* The exact dates. Showing what a period came out as is the
                point: a named period is a promise the reader would
                otherwise have to take on trust. Typing either end turns it
                into a custom range starting from where it was. */}
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={toDateInput(range?.from)}
                onChange={(e) => typeEnd('from', e.target.value)}
                className={`min-w-0 flex-1 rounded border px-1.5 py-1 text-[11px] ${
                  windowed ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'
                }`}
                aria-label="From"
              />
              <span className="text-[10px] text-slate-300">to</span>
              <input
                type="date"
                value={toDateInput(range?.to)}
                onChange={(e) => typeEnd('to', e.target.value)}
                className={`min-w-0 flex-1 rounded border px-1.5 py-1 text-[11px] ${
                  windowed ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'
                }`}
                aria-label="To"
              />
            </div>

            {windowed && (
              <div className="flex items-center gap-2 text-[10px]">
                <span className="min-w-0 flex-1 truncate text-slate-500" title={describeRange(range)}>
                  {describeRange(range)}
                </span>
                <span className={`shrink-0 tabular-nums ${inRange ? 'text-slate-500' : 'font-semibold text-amber-600'}`}>
                  {inRange ? `${inRange.toLocaleString()} rows` : 'No rows in this period'}
                </span>
                <button
                  onClick={() => setDate({})}
                  className="shrink-0 rounded px-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label="Clear the period"
                  title="Clear the period"
                >
                  <X size={11} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* --- Search / numeric test ----------------------------------- */}
        <div className="space-y-1.5 border-b border-slate-100 px-2 py-2">
          <div className="relative">
            <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-300" />
            <input
              autoFocus={!isDate}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search values…"
              className="w-full rounded border border-slate-200 py-1 pl-6 pr-2 text-xs"
            />
          </div>
          <input
            value={filter.text || ''}
            onChange={(e) => onChange(column, { ...filter, text: e.target.value })}
            placeholder={isDate ? 'Contains…  e.g. 2026 or May' : 'Contains…  or  >100'}
            className={`w-full rounded border px-2 py-1 text-xs ${
              filter.text ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'
            }`}
          />
        </div>

        {/* --- Values --------------------------------------------------- */}
        <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-1.5 text-[11px]">
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-600">
            <input
              type="checkbox"
              checked={allShown}
              ref={(el) => {
                // Some shown, some not: an indeterminate box is the honest
                // state, and it stops a click reading as "turn everything on"
                // when it will actually toggle.
                if (el) el.indeterminate = !allShown && !noneShown
              }}
              onChange={() => onChange(column, setAllOptions(filter, shown, !allShown))}
            />
            {query ? 'Select shown' : 'Select all'}
          </label>
          <span className="ml-auto text-slate-400">{shown.length}</span>
        </div>

        <div className="max-h-56 overflow-y-auto px-1 py-1">
          {showTree ? (
            <>
              {tree.years.map((year) => (
                <div key={year.key}>
                  <TreeRow
                    depth={0}
                    label={year.label}
                    count={year.count}
                    state={nodeState(year.options)}
                    open={open.has(year.key)}
                    dim={outside(year.options)}
                    onOpen={() => toggleOpen(year.key)}
                    onToggle={() => toggleNode(year.options)}
                  />
                  {open.has(year.key) &&
                    year.months.map((month) => (
                      <div key={month.key}>
                        <TreeRow
                          depth={1}
                          label={month.label}
                          count={month.count}
                          state={nodeState(month.options)}
                          open={open.has(month.key)}
                          dim={outside(month.options)}
                          onOpen={() => toggleOpen(month.key)}
                          onToggle={() => toggleNode(month.options)}
                        />
                        {open.has(month.key) &&
                          month.days.map((day) => (
                            <TreeRow
                              key={day.key}
                              depth={2}
                              label={day.label}
                              count={day.count}
                              state={nodeState(day.options)}
                              dim={outside(day.options)}
                              onToggle={() => toggleNode(day.options)}
                            />
                          ))}
                      </div>
                    ))}
                </div>
              ))}
              {tree.other && (
                <TreeRow
                  depth={0}
                  label="(blank or not a date)"
                  muted
                  count={tree.other.count}
                  state={nodeState(tree.other.options)}
                  dim={windowed}
                  onToggle={() => toggleNode(tree.other.options)}
                />
              )}
              {tree.years.length === 0 && !tree.other && (
                <p className="py-3 text-center text-[11px] text-slate-300">No matching values</p>
              )}
            </>
          ) : (
            <>
              {shown.slice(0, FLAT_RENDER_CAP).map((option) => (
                <label
                  key={option.key}
                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={option.selected}
                    onChange={() => onChange(column, toggleOption(filter, option.key, shown, options))}
                  />
                  <span className={`min-w-0 flex-1 truncate ${option.key.charCodeAt(0) === 0 ? 'italic text-slate-400' : ''}`}>
                    {option.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-[10px] text-slate-400">{option.count}</span>
                </label>
              ))}
              {shown.length > FLAT_RENDER_CAP && (
                <p className="py-2 text-center text-[10px] text-slate-400">
                  +{(shown.length - FLAT_RENDER_CAP).toLocaleString()} more — narrow the search to see them
                </p>
              )}
              {shown.length === 0 && <p className="py-3 text-center text-[11px] text-slate-300">No matching values</p>}
            </>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-slate-100 px-2 py-1.5">
          <button
            onClick={() => {
              // Everything this column was doing, the period included.
              onChange(column, { exclude: [], text: '' })
              setQuery('')
            }}
            className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
          >
            <X size={11} /> Clear filter
          </button>
          <button
            onClick={onClose}
            className="ml-auto rounded bg-ink px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
          >
            Done
          </button>
        </div>
      </div>
    </>,
    document.body
  )
}


/**
 * One line of the date tree: a chevron to open it, a tri-state box that
 * ticks everything under it, the name, and how many rows that is.
 *
 * `dim` greys out a line the chosen period has nothing in. It is not
 * disabled -- the value list and the period are two filters that AND, and
 * ticking a day outside the period is legitimate; it just changes nothing
 * until the period is widened, which is worth being able to see.
 */
function TreeRow({ depth, label, count, state, open, dim, muted, onOpen, onToggle }) {
  return (
    <div
      className={`flex items-center gap-1 rounded py-0.5 pr-1.5 text-xs hover:bg-slate-50 ${dim ? 'opacity-40' : ''}`}
      style={{ paddingLeft: 4 + depth * 14 }}
    >
      {onOpen ? (
        <button
          onClick={onOpen}
          aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200"
        >
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
      ) : (
        <span className="w-[19px] shrink-0" />
      )}
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
        <input
          type="checkbox"
          checked={state === 'all'}
          ref={(el) => {
            if (el) el.indeterminate = state === 'some'
          }}
          onChange={onToggle}
        />
        <span className={`min-w-0 flex-1 truncate ${muted ? 'italic text-slate-400' : ''}`}>{label}</span>
        <span className="shrink-0 tabular-nums text-[10px] text-slate-400">{count.toLocaleString()}</span>
      </label>
    </div>
  )
}
