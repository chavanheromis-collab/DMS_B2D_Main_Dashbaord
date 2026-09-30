import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { canList, hasValue, splitValues, summarise, toggleValue, visibleOptions } from '../lib/multiValue'

/**
 * Several values, ticked from a list -- see lib/multiValue.js.
 *
 * Closed, it is a box showing what is chosen ("Pune, Nashik +3"). Open, it
 * is a searchable list of checkboxes over the column's real values, with
 * select-all / clear, and -- because a sheet gets new values every day --
 * a way to add one the list does not have yet.
 *
 * The list floats above the page (a portal to <body>), so no widget, card
 * or banner can cover it.
 *
 * `values` is an array; `onChange` gets an array. Callers that store a
 * comma string use splitValues / joinValues on the way in and out.
 * `allToken` offers one special value -- `*` for "every value" -- at the
 * top.
 */
export default function MultiValuePicker({
  values,
  onChange,
  options = [],
  placeholder = 'Pick values…',
  allowCustom = true,
  allToken = null,
  className = '',
  ariaLabel = 'Values',
}) {
  const chosen = useMemo(() => splitValues(values), [values])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pos, setPos] = useState(null)
  const box = useRef(null)
  const panel = useRef(null)

  const all = allToken && hasValue(chosen, allToken.value)
  const { shown, more } = useMemo(
    () => visibleOptions((options || []).filter((v) => !allToken || v !== allToken.value), chosen.filter((v) => !allToken || v !== allToken.value), query),
    [options, chosen, query, allToken]
  )
  const typed = query.trim()
  const canAdd = allowCustom && typed && !hasValue(shown, typed) && !hasValue(chosen, typed)

  useLayoutEffect(() => {
    if (!open) return undefined
    const place = () => {
      const r = box.current?.getBoundingClientRect()
      if (!r) return
      const width = Math.max(240, Math.min(320, window.innerWidth - 16))
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
      const below = window.innerHeight - r.bottom
      // Opens upward when there is more room above -- a condition near the
      // bottom of a long form must not open off the screen.
      const up = below < 280 && r.top > below
      setPos(up ? { bottom: window.innerHeight - r.top + 4, left, width, room: r.top - 12 } : { top: r.bottom + 4, left, width, room: below - 12 })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => {
      if (!box.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false)
    }
    const key = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const tick = (v) => {
    if (!canList(v)) return
    // Picking a value leaves "every value", which would make it meaningless.
    const base = allToken ? chosen.filter((c) => c !== allToken.value) : chosen
    onChange(toggleValue(base, v))
  }
  const addTyped = () => {
    if (!canAdd || !canList(typed)) return
    tick(typed)
    setQuery('')
  }

  const label = all ? allToken.label : summarise(chosen)

  return (
    <div ref={box} className={`relative inline-block min-w-[9rem] ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={ariaLabel}
        aria-expanded={open}
        title={chosen.join(', ') || placeholder}
        className={`flex w-full items-center gap-1 rounded-lg border px-2 py-1.5 text-left text-xs ${
          open ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-slate-300'
        } bg-white`}
      >
        <span className={`min-w-0 flex-1 truncate ${label ? 'text-slate-700' : 'text-slate-400'}`}>{label || placeholder}</span>
        {chosen.length > 0 && (
          <span className="shrink-0 rounded-full bg-indigo-100 px-1.5 text-[10px] font-semibold tabular-nums text-indigo-700">
            {all ? 'all' : chosen.length}
          </span>
        )}
        <ChevronDown size={12} className="shrink-0 text-slate-400" />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={panel}
            className="theme-exempt fixed z-[9990] flex flex-col rounded-xl border border-slate-200 bg-white p-2 shadow-2xl"
            style={{
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: pos.width,
              maxHeight: Math.max(200, Math.min(380, pos.room)),
            }}
          >
            <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1">
              <Search size={12} className="shrink-0 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (canAdd) addTyped()
                    else if (shown.length === 1) tick(shown[0])
                  }
                }}
                placeholder={allowCustom ? 'Search, or type a new value…' : 'Search…'}
                className="min-w-0 flex-1 text-xs focus:outline-none"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} className="text-slate-300 hover:text-slate-500" aria-label="Clear search">
                  <X size={11} />
                </button>
              )}
            </div>

            <div className="mb-1 flex items-center gap-2 px-1 text-[10px]">
              <button
                type="button"
                onClick={() => onChange(splitValues([...(all ? [] : chosen), ...shown.filter(canList)]))}
                className="font-medium text-indigo-600 hover:underline"
              >
                {query ? 'Tick all shown' : 'Tick all'}
              </button>
              <button type="button" onClick={() => onChange([])} className="text-slate-400 hover:underline" disabled={!chosen.length}>
                Clear
              </button>
              <span className="ml-auto text-slate-400">{all ? 'every value' : `${chosen.length} ticked`}</span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {allToken && !query && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-slate-50">
                  <input type="checkbox" checked={!!all} onChange={() => onChange(all ? [] : [allToken.value])} />
                  <span className="font-medium text-slate-700">{allToken.label}</span>
                </label>
              )}
              {shown.map((v) => {
                const usable = canList(v)
                return (
                  <label
                    key={v}
                    title={usable ? v : 'This value has a comma in it, and a list of values is stored separated by commas — it cannot be picked here'}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1 text-xs ${
                      usable ? 'cursor-pointer hover:bg-slate-50' : 'cursor-not-allowed opacity-40'
                    }`}
                  >
                    <input type="checkbox" disabled={!usable || all} checked={hasValue(chosen, v)} onChange={() => tick(v)} />
                    <span className="min-w-0 flex-1 truncate text-slate-700">{v}</span>
                    {hasValue(chosen, v) && !(options || []).some((o) => o === v) && (
                      <span className="shrink-0 text-[9px] text-amber-600" title="Not in the column at the last sync">
                        not in sheet
                      </span>
                    )}
                  </label>
                )
              })}
              {canAdd && (
                <button
                  type="button"
                  onClick={addTyped}
                  disabled={!canList(typed)}
                  className="mt-0.5 flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs text-indigo-600 hover:bg-indigo-50 disabled:text-slate-400"
                >
                  <Plus size={11} />
                  {canList(typed) ? (
                    <>
                      Add “<strong className="truncate">{typed}</strong>”
                    </>
                  ) : (
                    'A value with a comma cannot be added to a list'
                  )}
                </button>
              )}
              {shown.length === 0 && !canAdd && (
                <p className="px-2 py-3 text-center text-[11px] text-slate-400">
                  {(options || []).length ? 'Nothing matches.' : 'No values known — type one above. Sync the source to list them.'}
                </p>
              )}
              {more > 0 && <p className="px-2 py-1 text-[10px] text-slate-400">…and {more} more — search to narrow.</p>}
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-1.5 flex items-center justify-center gap-1 rounded-lg bg-indigo-600 py-1 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Check size={12} /> Done
            </button>
          </div>,
          document.body
        )}
    </div>
  )
}
