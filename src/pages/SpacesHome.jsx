import { useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { LayoutGrid, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useSpace } from '../context/SpaceContext.jsx'
import { useEntrance, useHomeEntrance, useMyAccess, useWorkspace } from '../hooks/useWorkspace'
import { usePagePrefs } from '../hooks/useUserPrefs'
import { orderPages } from '../lib/pageOrder'
import { sidebarPages } from '../lib/workspace'
import {
  DEFAULT_SPACE,
  DEFAULT_SPACE_NAME,
  pagesInSpaceFor,
  spaceMark,
  spacePageCounts,
  spacesForUser,
} from '../lib/spaces'
import { accentOf, homeIsOn, homeVars, resolveHome } from '../lib/homeEntrance'
import ChooserIntro, { useChooserIntro } from '../components/ChooserIntro.jsx'
import { BRAND_NAME, BRAND_TAGLINE } from '../components/SplashScreen.jsx'

// ---------------------------------------------------------------------
// Which dashboard do you want?
// ---------------------------------------------------------------------
// An account can hold several whole dashboards, and somebody granted pages
// in more than one arrives with a question the app used to answer for them:
// it opened whichever they were in last. That is right for the second visit
// of the day and wrong for the first, where "the one I was in on Friday" is
// not a thing anybody remembers being.
//
// So starting the app asks, with the dashboards as tiles -- a home screen,
// which is the shape this question has everywhere else. It is behind the
// entrance, so what somebody sees is the splash and then the tiles.
//
// EVERY START, not only the first. A refresh is starting the app again,
// and the answer to "which dashboard am I working in today" is asked each
// time rather than assumed from where the browser last was. See
// `opensChooser` and ChooserOnEntry in App.jsx for which arrivals count.
//
// Three rules keep it from becoming a toll gate:
//
//   ONE DASHBOARD NEVER ASKS. A chooser offering a single answer is a
//   screen to get past, so it is skipped entirely and the dashboard opens
//   -- on the page they were reading, not on its first one. That is the
//   common case and it must cost nothing.
//
//   A LINK IS NOT A QUESTION. Opening /d/<page> or a shared /s/<dashboard>
//   link goes straight there. Somebody sent somewhere has already chosen.
//
//   IT IS NOT A WALL. The switcher in the sidebar still moves between
//   dashboards without coming back here, and this page is reachable from
//   it whenever the tiles are what somebody wants.

export default function SpacesHome() {
  const navigate = useNavigate()
  const { user, userDoc, isAdmin, signOut } = useAuth()
  const { spaceId, chooseSpace, spaces, spacesLoading } = useSpace()
  const { allPages, loading } = useWorkspace(spaceId)
  const { accessByPage, accessLoaded } = useMyAccess(user?.uid, allPages.map((p) => p.id))
  const { pageOrder } = usePagePrefs(user?.uid)
  // The page the app was opened or refreshed on, carried here by the
  // entry gate so a single-dashboard reader keeps their place.
  const cameFrom = useLocation().state?.from
  const intro = useChooserIntro()
  // What an admin set for the way in: the palette, the mark, the words and
  // how long it holds. See lib/homeEntrance.js.
  const home = useHomeEntrance()
  // The ACCOUNT's brand, not a dashboard's: none has been chosen yet, and
  // wearing one of their liveries to ask which one they want would be
  // answering the question in the act of asking it. What the admin typed
  // here wins; the first dashboard's entrance is the fallback, because an
  // account that has only ever had one put its name there.
  const houseEntrance = useEntrance(DEFAULT_SPACE)
  const brand = useMemo(
    () => resolveHome(home, houseEntrance, BRAND_NAME, BRAND_TAGLINE),
    [home, houseEntrance]
  )
  // The whole way in wears it -- the threshold, the ground under it while
  // the grants land, and the room the tiles stand in. One palette across
  // all three is what makes it a place rather than three screens.
  const accent = accentOf(home)

  const allowed = useMemo(
    () => spacesForUser(spaces, allPages, accessByPage, isAdmin),
    [spaces, allPages, accessByPage, isAdmin]
  )
  const counts = useMemo(
    () => spacePageCounts(allPages, accessByPage, isAdmin),
    [allPages, accessByPage, isAdmin]
  )

  // Nothing is decided until every grant has landed. Deciding early is how
  // somebody with three dashboards gets bounced into the first one for a
  // moment before the other two arrive -- the same "skipped while the
  // grants are still arriving" rule the canvas follows.
  const settling = loading || spacesLoading || !accessLoaded

  /** The page a tile opens: the first one of that dashboard this person can see. */
  const firstPageOf = (id) =>
    orderPages(sidebarPages(pagesInSpaceFor(allPages, accessByPage, isAdmin, id)), pageOrder)[0] || null

  function open(id) {
    chooseSpace(id)
    const first = firstPageOf(id)
    if (first) {
      navigate(`/d/${first.id}`, { replace: true })
      return
    }
    // A dashboard with nothing in it yet is still worth opening -- the
    // canvas is where an admin builds the first page, and it says so. The
    // state marks it as chosen, or the root would send them straight back
    // here and the tile would look like it did nothing.
    navigate('/', { replace: true, state: { space: id } })
  }

  // One dashboard is not a choice, so it is not a screen. Done as an
  // effect rather than during render for the reason every redirect here
  // is: navigating mid-render re-enters the component before it has
  // finished committing.
  //
  // `from` is the page they were on when the app was opened or refreshed
  // (see ChooserOnEntry in App.jsx). Somebody with one dashboard never
  // sees this screen, so moving them to its FIRST page on every refresh
  // would be losing their place for a screen they never saw -- they go
  // back to the page they were reading. Somebody with a choice to make
  // gets the tiles instead, which is the whole point of the screen.
  useEffect(() => {
    if (settling || allowed.length !== 1) return
    const only = allowed[0]
    chooseSpace(only.id)
    const back = String(cameFrom || '')
    if (back.startsWith('/d/')) {
      navigate(back, { replace: true })
      return
    }
    const first = orderPages(
      sidebarPages(pagesInSpaceFor(allPages, accessByPage, isAdmin, only.id)),
      pageOrder
    )[0]
    if (first) navigate(`/d/${first.id}`, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settling, allowed, allPages, accessByPage, isAdmin, pageOrder, cameFrom])

  // Nothing but the ground until the grants land, and nothing at all for
  // somebody on their way through to their one dashboard's own entrance.
  // A spinner here would be a light flash between two dark screens, and a
  // threshold started and cut off half-played would be worse.
  if (settling || allowed.length === 1) return <Ground accent={accent} />

  return (
    <>
      {intro.show && homeIsOn(home) && (
        <ChooserIntro home={home} brand={brand.name} tagline={brand.tagline} onDone={intro.done} />
      )}

      <Shell name={userDoc?.name} accent={accent} onSignOut={signOut}>
          {allowed.length === 0 ? (
            <p className="rounded-2xl border border-amber-200/15 bg-white/[0.03] px-4 py-8 text-center text-sm text-amber-50/60">
              No dashboard has been shared with you yet. Ask an admin to grant you a page.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {allowed.map((space, i) => {
                const n = counts[space.id]
                return (
                  <button
                    key={space.id}
                    onClick={() => open(space.id)}
                    // Each one a beat after the last. The stagger is the
                    // difference between tiles appearing and a shelf being
                    // laid out in front of somebody.
                    className="tile-rise group flex flex-col items-center gap-3 rounded-2xl border border-amber-100/10 bg-white/[0.04] p-5 text-center backdrop-blur-xl transition-all duration-500 hover:-translate-y-1 hover:border-amber-200/30 hover:bg-white/[0.07] hover:shadow-[0_24px_60px_-20px_rgba(212,175,110,0.35)]"
                    style={{ animationDelay: `${90 * i}ms` }}
                  >
                    {/* The icon an admin gave the dashboard, at the size a
                        home screen draws one. A dashboard nobody has given
                        an icon gets the app's own mark rather than an empty
                        square. */}
                    <SpaceTile space={space} />
                    <span
                      className="w-full truncate text-[13px] font-medium tracking-wide text-white/90"
                      title={space.name}
                    >
                      {space.name || DEFAULT_SPACE_NAME}
                    </span>
                    <span className="text-[10px] uppercase tracking-[0.18em] text-amber-100/35">
                      {n > 0 ? `${n} ${n === 1 ? 'page' : 'pages'}` : 'Empty'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
      </Shell>
    </>
  )
}

/**
 * A dashboard's app icon.
 *
 * An image if an admin gave it one, the emoji if they typed one, and the
 * app's own mark if neither -- see `spaceMark`. The image is drawn to FILL
 * the tile rather than sit inside it, which is the difference between a
 * home screen and a list with pictures next to it.
 */
function SpaceTile({ space }) {
  const mark = spaceMark(space)
  return (
    <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-amber-100/15 bg-gradient-to-br from-amber-200/15 to-white/5 text-amber-50 shadow-inner transition-transform duration-500 group-hover:scale-105">
      {mark.kind === 'image' ? (
        <img src={mark.value} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : mark.kind === 'emoji' ? (
        <span className="text-3xl leading-none">{mark.value}</span>
      ) : (
        <LayoutGrid size={26} className="opacity-80" />
      )}
    </span>
  )
}

/**
 * The room with nothing in it yet.
 *
 * The same ground the threshold and the tiles stand on, held while the
 * grants arrive so the whole way in is one continuous dark room rather
 * than a series of screens replacing each other.
 */
function Ground({ accent }) {
  return <div className="min-h-screen" style={{ ...homeVars(accent), background: accent.ground }} />
}

/**
 * The room the tiles sit in.
 *
 * No sidebar -- the sidebar belongs to a dashboard, and no dashboard has
 * been chosen yet. The ground is the threshold's own, held after it lifts
 * so the two are one place rather than a dark screen giving way to a grey
 * one.
 */
function Shell({ name, accent, onSignOut, children }) {
  return (
    <div
      className="relative min-h-screen overflow-hidden px-4 py-14"
      style={{ ...homeVars(accent), background: accent.ground }}
    >
      <span aria-hidden className="vault-orb vault-orb-a" />
      <span aria-hidden className="vault-orb vault-orb-b" />

      <div className="relative mx-auto w-full max-w-2xl">
        <div className="vault-fade mb-8 flex items-end gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.3em]" style={{ color: accent.sub }}>
              {name ? `Welcome back, ${name.split(' ')[0]}` : 'Welcome back'}
            </p>
            <h1 className="mt-1 text-xl font-light tracking-wide text-white">Choose a dashboard</h1>
          </div>
          {/* There is no sidebar here, and a screen somebody can be stuck
              on with no way out is not a home screen. */}
          <button
            onClick={onSignOut}
            className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-white/45 transition-colors hover:border-amber-200/30 hover:text-amber-50/80"
          >
            <LogOut size={12} /> Sign out
          </button>
        </div>

        <span aria-hidden className="vault-rule mb-8 block w-full opacity-40" />

        {children}
      </div>
    </div>
  )
}
