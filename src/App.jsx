import { Suspense, lazy, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import { useSpace } from './context/SpaceContext.jsx'
import { useEntrance, useWorkspace } from './hooks/useWorkspace'
import Login from './components/Login.jsx'
import PendingApproval from './components/PendingApproval.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import Dashboard from './pages/Dashboard.jsx'
import SpacesHome from './pages/SpacesHome.jsx'
import SplashScreen, { useSplash } from './components/SplashScreen.jsx'
import { PageErrorBoundary } from './components/ErrorBoundary.jsx'
import Booting from './components/Booting.jsx'
import { applyFavicon, faviconHref } from './lib/favicon'
import { PresenceHeartbeat } from './hooks/usePresence'
import CallCenter from './components/CallCenter.jsx'
import { opensChooser } from './lib/spaces'
import { freshArrival } from './lib/arrival'

/**
 * The admin panel, fetched only when somebody opens it.
 *
 * It is the largest thing in the app -- every widget editor, every control
 * editor, the data-source panel, the user table -- and it was landing in the
 * bundle that EVERY visitor downloads before seeing a single number, most of
 * whom are readers who cannot open it at all.
 *
 * A route boundary is the natural seam: nothing on a dashboard imports it,
 * and an admin clicking Admin can afford the fetch that a reader waiting for
 * their first page cannot.
 */
const Admin = lazy(() => import('./pages/Admin.jsx'))

// Decided once per page load, the same way the splash tracks whether it
// has already played. The chooser is part of ARRIVING: it belongs to the
// load, not to every route change inside it, or picking a dashboard would
// bounce straight back to the tiles.
let chooserDecided = false

/** How the browser says this document was loaded: 'reload', 'navigate'... */
function navigationType() {
  try {
    return performance.getEntriesByType('navigation')[0]?.type || ''
  } catch {
    // An old browser, or one that reports nothing. Treated as a fresh
    // navigation, which leaves links alone -- see `opensChooser`.
    return ''
  }
}

/**
 * The tiles, on the way in.
 *
 * ARRIVING at the app -- opening it in a new tab, or coming back to one
 * that has been sitting since before lunch -- goes to the dashboard
 * chooser rather than to wherever the URL happened to be pointing, so the
 * answer to "which dashboard am I working in today" is asked while the
 * threshold is still playing over the top of it.
 *
 * Carrying on a visit does not. A refresh a few minutes after the last one
 * is somebody pulling newer numbers out of a sheet, and it keeps their
 * place -- see lib/arrival.js for where the line is drawn and why it is
 * drawn between loads rather than off a heartbeat.
 *
 * It only ever REDIRECTS. Whether the chooser is a screen anybody actually
 * sees is SpacesHome's business: one dashboard opens straight into itself
 * and the tiles never draw, which is why this needs to know nothing about
 * grants to be right.
 */
function ChooserOnEntry() {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    if (chooserDecided) return
    chooserDecided = true
    // Where they were is carried along. Somebody with one dashboard never
    // sees the chooser, so being quietly moved to its first page on every
    // refresh would be losing their place for a screen they never saw --
    // SpacesHome puts them back. With a choice to make, the tiles win.
    if (opensChooser(pathname, navigationType(), freshArrival())) {
      navigate('/dashboards', { replace: true, state: { from: pathname } })
    }
    // Once, on the load. Deliberately not re-run when the path changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}

/**
 * Keeps v2 bookmarks working. `/dashboard/PREMIA` was a real URL people had
 * pinned; after migration PREMIA is a page with a generated id, so resolve
 * the old name against the current pages and forward to it. An unmatched
 * name falls through to `/`, which lands on the user's first page.
 */
/**
 * A link that IS a dashboard.
 *
 * `/s/sp_hero` opens that dashboard and lands on whatever its first page is
 * that day. A page link would do the same job until somebody renames or
 * deletes that page; this one names the dashboard itself, so it is the link
 * worth putting in an email.
 *
 * It does not decide what the visitor may see -- it only says which
 * dashboard they are asking for. The canvas still falls back to one they
 * can actually open, so a link sent to the wrong person is a wrong link
 * rather than a way in.
 */
function SpaceLink() {
  const { space } = useParams()
  const { chooseSpace } = useSpace()

  useEffect(() => {
    if (space) chooseSpace(space)
  }, [space, chooseSpace])

  // `/` lands on the first page of whichever dashboard is now open. The
  // state says an explicit dashboard was asked for, so the chooser at the
  // root stands aside: somebody sent somewhere has already chosen.
  return <Navigate to="/" replace state={{ space }} />
}

function LegacyPageRedirect() {
  const { page: name } = useParams()
  const { spaceId } = useSpace()
  const { pages, loading } = useWorkspace(spaceId)

  if (loading) return <Booting label="Finding that page" />

  const match = pages.find((p) => p.name === name || p.id === name)
  return <Navigate to={match ? `/d/${match.id}` : '/'} replace />
}

export default function App() {
  const { authLoading } = useAuth()
  /**
   * The entrance plays when a DASHBOARD is open, and at no other time.
   *
   * Stated as what it IS rather than as a list of the places it is not,
   * which is what the first attempt did and what made it wrong twice:
   *
   *   IT PLAYED OVER THE SIGN-IN SCREEN. Held at the root, released the
   *   moment the redirect to /login landed -- so the form painted, the
   *   last-remembered dashboard's entrance covered it, and it lifted back
   *   to the form. To a first-time visitor that is somebody else's brand
   *   over a login box.
   *
   *   IT PLAYED OVER THE CHOOSER. Signing in lands on `/`, which is not
   *   the chooser yet, so the entrance started -- and the hold can only
   *   ever start it, never take it back, so it was still up when the
   *   tiles arrived underneath. Two entrances at once, the wrong one on
   *   top.
   *
   * `/admin` counts as a dashboard: the panel edits whichever one is open,
   * and refreshing it has always played that one's entrance.
   */
  const { pathname, state: navState, key: navKey } = useLocation()
  const inDashboard = pathname.startsWith('/d/') || pathname.startsWith('/admin')
  // A dashboard picked on the tiles asks for its entrance by name, keyed by
  // the history entry so it plays once for that arrival. See useSplash.
  const splash = useSplash(!inDashboard, navState?.entrance === true ? navKey : null)
  // The entrance of the dashboard this browser was last in. Each has its
  // own brand, and coming back to a different one's would read as landing
  // in the wrong account.
  const { spaceId } = useSpace()
  const entrance = useEntrance(spaceId)

  // The tab wears this dashboard's own logo once the entrance document
  // has loaded, and the bundled file until then. A workspace serving two
  // businesses gets each one's mark on its own tab, which a single file
  // in `public/` could never do.
  useEffect(() => {
    applyFavicon(faviconHref(entrance))
  }, [entrance?.faviconUrl, entrance?.mainLogoUrl, entrance?.logoUrl])

  // The entrance lives HERE rather than on the dashboard so that it covers
  // the whole boot -- signing in, resolving the session, the first data
  // fetch. Rendering it any deeper meant a refresh showed a bare "Loading…"
  // for a beat and only then the animation, which reads as a stutter rather
  // than an entrance. App never unmounts on a route change, so this also
  // guarantees the splash plays exactly once per page load.
  return (
    <>
      {splash.show && <SplashScreen onDone={splash.dismiss} entrance={entrance} />}
      {/* Up here rather than on the dashboard's shell: App never unmounts on
          a route change, so opening the admin panel or another page is not,
          to colleagues, leaving and coming back. See hooks/usePresence.js. */}
      <PresenceHeartbeat />
      {/* Here rather than on the dashboard's shell, and for a stronger
          reason than the heartbeat: App never unmounts on a route change,
          so walking from a page to the admin panel mid-call does not hang
          up on the person you are talking to. */}
      <CallCenter />
      {authLoading ? (
        <Booting label="Signing you in" />
      ) : (
        /* The scaffolding a widget boundary cannot reach -- the layout, the
           control bar, the header. A failure there is the one that produced
           the white screen, and this at least leaves something on it. */
        <PageErrorBoundary>
          <ChooserOnEntry />
          <AppRoutes />
        </PageErrorBoundary>
      )}
    </>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/pending" element={<PendingApproval />} />

      {/* Any number of admin-created dashboard pages, addressed by id. */}
      <Route
        path="/d/:pageId"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />

      {/* One dashboard's own link, for sharing. See `SpaceLink`. */}
      <Route
        path="/s/:space"
        element={
          <ProtectedRoute>
            <SpaceLink />
          </ProtectedRoute>
        }
      />

      {/* No page chosen -- Dashboard forwards to the first one this user
          may see, so there is no hardcoded "default page" any more. */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />

      {/* The home screen: the dashboards this person may open, as tiles.
          Reached from the root when there is more than one, and from the
          switcher whenever somebody wants to see them all. */}
      <Route
        path="/dashboards"
        element={
          <ProtectedRoute>
            <SpacesHome />
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/:page"
        element={
          <ProtectedRoute>
            <LegacyPageRedirect />
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin"
        element={
          <ProtectedRoute adminOnly>
            <Suspense fallback={<Booting label="Opening the admin panel" />}>
              <Admin />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
