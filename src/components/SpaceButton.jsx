import { useNavigate } from 'react-router-dom'
import { LayoutGrid } from 'lucide-react'
import { DEFAULT_SPACE_NAME } from '../lib/spaces'
import SpaceIcon from './SpaceIcon.jsx'

// ---------------------------------------------------------------------
// The way back out to the other dashboards
// ---------------------------------------------------------------------
// An account can hold several whole dashboards -- each with its own pages,
// its own spreadsheets and its own entrance (see lib/spaces.js) -- and the
// top of the sidebar is where the one you are in says its name.
//
// It used to say its name and drop a menu of the others under it. That was
// a second, smaller copy of a screen the app already has: the tiles, with
// every dashboard's own icon, its own colour and how many pages are behind
// it. Keeping both meant every change to how a dashboard presents itself
// had to be made twice, and the cramped copy was the one people actually
// used -- so the good screen was the one nobody saw.
//
// Now the name is a door to that screen rather than a menu of its own:
//
//   ONE PLACE DASHBOARDS ARE CHOSEN. The tiles. What a dashboard looks
//   like is configured there, in front of the wall it is configured for,
//   and there is no second list to keep in step with it.
//
//   IT ARRIVES PROPERLY. Pressing it plays the threshold on the way, the
//   same one the app opens with -- because going back out to pick a
//   dashboard IS arriving, and the tiles appearing instantly under a
//   sidebar that is still there reads as a menu that got stuck. The
//   request travels as navigation state; ChooserIntro does the rest.
//
//   IT STAYS REACHABLE ON THE RAIL. Picking a page collapses the sidebar
//   on purpose, and that is exactly when somebody next wants to leave for
//   another dashboard. Collapsed, the logo tile alone is the button.
//
// One dashboard is still the ordinary case and gets no button at all: the
// tiles would take one look at a single grant and send them straight back,
// so it would be a control that visibly does nothing.

const rowBase = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors'

/**
 * The dashboard you are in, and a way out to the rest.
 *
 * `collapsed` is the sidebar's icon rail. `onPicked` closes the mobile
 * drawer -- on a phone the sidebar is over the page, so leaving it open on
 * top of the screen you just asked for would hide the answer.
 */
export default function SpaceButton({ spaces = [], spaceId, collapsed = false, onPicked }) {
  const navigate = useNavigate()

  const current = spaces.find((s) => s.id === spaceId) || null
  const name = current?.name || DEFAULT_SPACE_NAME
  const choosable = spaces.length > 1

  // The same mark the tiles on the way in wear, at sidebar size: an image
  // if one was given, the emoji if not, the app's own glyph otherwise.
  const tile = <SpaceIcon space={current} className="h-8 w-8 rounded-lg" size={16} />

  if (!choosable) {
    return (
      <>
        {tile}
        {!collapsed && <span className="truncate text-sm font-semibold text-ink">{name}</span>}
      </>
    )
  }

  function open() {
    onPicked?.()
    // `intro` is the request to play the threshold; it outranks both the
    // once-per-load flag and the arrival clock, because somebody pressing
    // this has asked for exactly that screen. See lib/arrival.js.
    navigate('/dashboards', { state: { intro: true } })
  }

  return (
    <button
      onClick={open}
      title={collapsed ? `${name} — all dashboards` : 'All dashboards'}
      className={
        collapsed
          ? 'rounded-lg transition-transform hover:scale-105'
          : `${rowBase} group min-w-0 flex-1 gap-2 px-1 py-1 hover:bg-slate-100/70`
      }
    >
      {tile}
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{name}</span>
          {/* Faint until the name is under the pointer. Something has to
              say this is a door rather than a label, and the grid is what
              is on the other side of it -- but a permanently lit icon
              beside the name reads as a second thing to look at every time
              the eye passes the top of the sidebar. */}
          <LayoutGrid
            size={14}
            className="shrink-0 text-slate-300 transition-colors group-hover:text-slate-500"
          />
        </>
      )}
    </button>
  )
}
