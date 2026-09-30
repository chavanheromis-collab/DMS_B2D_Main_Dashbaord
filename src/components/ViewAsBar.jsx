import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronUp, ScanEye, Search, X } from 'lucide-react'
import { usePeople } from '../hooks/useMessages'

/**
 * The "View as" button for the page header: pick a person, and the page
 * is drawn as they see it. See lib/viewAs.js.
 */
export function ViewAsButton({ current, onPick, selfUid }) {
  const { people } = usePeople()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const box = useRef(null)
  const panel = useRef(null)
  // Where the list is drawn, in the window. It is PORTALLED to <body>:
  // inside the header it sat under every widget card and banner after it,
  // because each of those makes its own stacking context (an entrance
  // animation, a sticky banner) that no z-index inside the header can
  // climb over. Anchored to the button, and kept inside the window.
  const [pos, setPos] = useState(null)

  useLayoutEffect(() => {
    if (!open) return undefined
    const place = () => {
      const r = box.current?.getBoundingClientRect()
      if (!r) return
      const width = Math.min(288, window.innerWidth - 16)
      const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))
      setPos({ top: r.bottom + 6, left, width })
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
    const escape = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  // Not admins -- they see everything, which is not a view worth checking --
  // and not yourself.
  const choices = useMemo(() => {
    const q = query.trim().toLowerCase()
    return people
      .filter((p) => p.id !== selfUid && p.role !== 'admin')
      .filter((p) => !q || `${p.name || ''} ${p.email || ''} ${p.jobRole || ''}`.toLowerCase().includes(q))
  }, [people, query, selfUid])

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`rounded-lg border p-2 transition-colors ${
          current ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        }`}
        title="View as — see this dashboard exactly as a chosen person sees it"
        aria-expanded={open}
      >
        <ScanEye size={15} />
      </button>
      {open && pos && createPortal(
        <div
          ref={panel}
          className="theme-exempt fixed z-[9990] rounded-xl border border-slate-200 bg-white p-2 shadow-2xl"
          style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: `calc(100vh - ${Math.round(pos.top) + 12}px)`, overflowY: 'auto' }}
        >
          <p className="px-1 pb-1.5 text-[11px] leading-snug text-slate-500">
            See the dashboard as this person does — their pages, rows, hidden widgets and rights. Nothing can be
            changed while viewing.
          </p>
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1">
            <Search size={12} className="shrink-0 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a person…"
              className="min-w-0 flex-1 text-xs focus:outline-none"
            />
          </div>
          <div className="max-h-64 overflow-y-auto">
            {choices.length === 0 && <p className="px-2 py-3 text-center text-[11px] text-slate-400">Nobody to show.</p>}
            {choices.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  onPick(p.id)
                  setOpen(false)
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50 ${
                  current === p.id ? 'bg-amber-50' : ''
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-700">{p.name || p.email}</span>
                  <span className="block truncate text-[10px] text-slate-400">
                    {[p.jobRole, p.name ? p.email : ''].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

/**
 * The banner across the top of the page while viewing as somebody: who,
 * that nothing can be changed, what they may do here -- and the way out.
 */
export function ViewAsBanner({ person, lines, onStop }) {
  const [open, setOpen] = useState(false)
  const name = person?.name || person?.email || 'this person'
  return (
    <div className="no-print theme-exempt sticky top-2 z-30 rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-md backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <ScanEye size={14} className="shrink-0 text-amber-600" />
        <span className="min-w-0 flex-1">
          Viewing as <strong>{name}</strong>
          {person?.jobRole ? <span className="text-amber-700"> · {person.jobRole}</span> : null} — exactly what they see.
          <span className="text-amber-700"> Read-only: nothing you do here is saved.</span>
        </span>
        <button
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-0.5 rounded-lg px-2 py-0.5 font-medium text-amber-800 hover:bg-amber-100"
        >
          Their rights here {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
        <button
          onClick={onStop}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
        >
          <X size={12} /> Stop viewing
        </button>
      </div>
      {open && (
        <ul className="mt-2 space-y-0.5 border-t border-amber-200 pt-2 text-[11px] text-amber-900">
          {lines.map((line) => (
            <li key={line}>• {line}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
