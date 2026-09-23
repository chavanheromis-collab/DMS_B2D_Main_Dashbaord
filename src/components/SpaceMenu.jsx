import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, LayoutGrid } from 'lucide-react'
import { DEFAULT_SPACE_NAME } from '../lib/spaces'

// ---------------------------------------------------------------------
// Choosing which dashboard you are in
// ---------------------------------------------------------------------
// An account can hold several whole dashboards -- each with its own pages,
// its own spreadsheets and its own entrance (see lib/spaces.js) -- and
// somebody granted pages in more than one needs a way to get between them.
//
// It was a <select> in the sidebar, which was wrong in three ways that all
// have the same shape: it was furniture rather than navigation.
//
//   IT WENT AWAY WHEN THE SIDEBAR DID. The rail hides it, and picking a
//   page collapses the sidebar to the rail on purpose -- so the control
//   for leaving a dashboard disappeared the moment you started reading
//   one, which is exactly when you next want it.
//
//   IT SAID ONLY THE NAME. Two dashboards named for the same business are
//   told apart by what is in them, so the menu says how many pages each
//   one holds for THIS person.
//
//   IT WAS NOT WHERE THE NAME WAS. The dashboard's name was already at the
//   top of the sidebar, in the brand block, doing nothing. The thing that
//   says where you are is the thing to press to go somewhere else -- so
//   that is now the button, and the <select> underneath it is gone.
//
// One dashboard is still the ordinary case and gets no menu at all: a
// picker offering a single option is furniture that has to be read before
// it can be ignored.

const rowBase =
  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors'

const MENU_W = 240
const MARGIN = 8

/**
 * The dashboard you are in, and a menu of the others you may open.
 *
 * `collapsed` is the sidebar's icon rail: the trigger becomes the logo tile
 * alone and the menu opens beside it rather than under it, because there is
 * no width to open under.
 */
export default function SpaceMenu({ spaces = [], spaceId, onSpace, counts = {}, collapsed = false, onPicked }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const triggerRef = useRef(null)
  const [pos, setPos] = useState(null)

  const current = spaces.find((s) => s.id === spaceId) || null
  const name = current?.name || DEFAULT_SPACE_NAME
  // A choice of one is not a choice. The name still shows -- it says which
  // dashboard this is -- it simply does not pretend to be a button.
  const choosable = spaces.length > 1

  // Measured from the trigger and drawn on `<body>` -- the same thing the
  // column filter menu does, and for the same reason. The sidebar stacks at
  // z-30 and the canvas beside it has things at z-40 and above, so a menu
  // opening out of the 64px rail and over the canvas would be painted on by
  // whatever it opened over. Nothing in the sidebar can fix that from
  // inside it.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const box = triggerRef.current.getBoundingClientRect()
    // Under the name when there is width to be under; beside the rail when
    // there is not.
    const left = collapsed ? box.right + 8 : box.left
    const top = collapsed ? box.top : box.bottom + 6
    setPos({
      left: Math.max(MARGIN, Math.min(left, window.innerWidth - MENU_W - MARGIN)),
      top: Math.max(MARGIN, top),
      // Never taller than the room under it -- the list scrolls inside
      // instead of running off the bottom of the screen.
      maxHeight: Math.max(120, window.innerHeight - top - MARGIN),
    })
  }, [open, collapsed])

  useEffect(() => {
    if (!open) return undefined
    function onDown(event) {
      const inTrigger = ref.current && ref.current.contains(event.target)
      const inMenu = event.target.closest?.('[data-space-menu]')
      if (!inTrigger && !inMenu) setOpen(false)
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    // A fixed menu measured from a trigger that has just moved is a menu
    // pointing at nothing. The sidebar is fixed, so scrolling the canvas
    // does not move it -- resizing does.
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
    }
    function close() {
      setOpen(false)
    }
  }, [open])

  // A dashboard that goes away under somebody -- access withdrawn while
  // they are looking at the menu -- must not leave it hanging open over a
  // list that no longer has what they were reaching for.
  useEffect(() => {
    if (!choosable) setOpen(false)
  }, [choosable])

  function pick(id) {
    setOpen(false)
    if (id !== spaceId) {
      onSpace?.(id)
      // The pages, the sheets and the entrance all change with it, so the
      // page you were on is not a page any more. The canvas sends you to
      // the first one you can open in the dashboard you asked for; this is
      // only how the drawer knows to get out of the way on a phone.
      onPicked?.(id)
    }
  }

  const tile = (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-sky-400 text-white shadow-sm">
      {current?.icon ? <span className="text-sm leading-none">{current.icon}</span> : <LayoutGrid size={16} />}
    </span>
  )

  if (!choosable) {
    return (
      <>
        {tile}
        {!collapsed && <span className="truncate text-sm font-semibold text-ink">{name}</span>}
      </>
    )
  }

  return (
    <div className={`relative ${collapsed ? '' : 'flex min-w-0 flex-1 items-center gap-2'}`} ref={ref}>
      <button
        ref={triggerRef}
        onClick={() => setOpen((o) => !o)}
        title={collapsed ? `${name} — switch dashboard` : 'Switch dashboard'}
        aria-haspopup="menu"
        aria-expanded={open}
        className={
          collapsed
            ? 'rounded-lg transition-transform hover:scale-105'
            : `${rowBase} min-w-0 flex-1 gap-2 px-1 py-1 hover:bg-slate-100/70`
        }
      >
        {tile}
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{name}</span>
            <ChevronDown size={14} className={`shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>

      {open &&
        createPortal(
          <div
            role="menu"
            data-space-menu
            style={{
              position: 'fixed',
              width: MENU_W,
              ...(pos
                ? { left: pos.left, top: pos.top, maxHeight: pos.maxHeight, visibility: 'visible' }
                : // Drawn once off-screen so it can be measured, exactly as
                  // the column filter menu is.
                  { left: -9999, top: -9999, visibility: 'hidden' }),
            }}
            className="pop-in z-[10001] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-2xl"
          >
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Dashboards</p>
            <div className="min-h-0 flex-1 overflow-y-auto">
            {spaces.map((space) => {
              const here = space.id === spaceId
              const n = counts[space.id]
              return (
                <button
                  key={space.id}
                  role="menuitem"
                  onClick={() => pick(space.id)}
                  className={`${rowBase} ${
                    here ? 'bg-indigo-50 font-semibold text-indigo-700' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="w-4 shrink-0 text-center text-sm leading-none">{space.icon || ''}</span>
                  <span className="min-w-0 flex-1 truncate" title={space.name || DEFAULT_SPACE_NAME}>
                    {space.name || DEFAULT_SPACE_NAME}
                  </span>
                  {/* What is behind the name. Absent rather than "0 pages"
                      where nothing is known -- an admin looking at a
                      dashboard they have not built yet is not being told
                      it is empty, only that there is nothing to say. */}
                  {n > 0 && (
                    <span className="shrink-0 tabular-nums text-[10px] font-normal text-slate-400">
                      {n} {n === 1 ? 'page' : 'pages'}
                    </span>
                  )}
                  {here && <Check size={13} className="shrink-0 text-indigo-600" />}
                </button>
              )
            })}
            </div>

            {/* The tiles, for when the list is not what somebody wants to
                read. The same screen the app opens on when there is a
                choice to make -- see pages/SpacesHome.jsx. */}
            <Link
              to="/dashboards"
              onClick={() => setOpen(false)}
              className={`${rowBase} mt-1 border-t border-slate-100 pt-2 text-slate-500 hover:bg-slate-50`}
            >
              <LayoutGrid size={13} className="shrink-0 text-slate-400" />
              All dashboards
            </Link>
          </div>,
          document.body
        )}
    </div>
  )
}
