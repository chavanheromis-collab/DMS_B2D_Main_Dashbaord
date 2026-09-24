import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, GripVertical, LogOut, Plus, Settings, Trash2 } from 'lucide-react'
import { deleteField, doc, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { stripUndefined } from '../lib/firestoreSafe'
import { useAuth } from '../context/AuthContext.jsx'
import { useSpace } from '../context/SpaceContext.jsx'
import { useEntrance, useHomeEntrance, useMyAccess, useWorkspace } from '../hooks/useWorkspace'
import { usePagePrefs } from '../hooks/useUserPrefs'
import { orderPages, orderUpdates, reorder } from '../lib/pageOrder'
import { sidebarPages } from '../lib/workspace'
import {
  DEFAULT_SPACE,
  DEFAULT_SPACE_NAME,
  emptySpace,
  pagesInSpaceFor,
  spaceMark,
  spacePageCounts,
  spacesForUser,
} from '../lib/spaces'
import { HOME_DOC, accentOf, homeIsOn, homeVars, resolveHome } from '../lib/homeEntrance'
import { ICON_FITS, TILE_TINTS, clearedFields, isWide, tileStyle, tintOf, tintSwatch } from '../lib/spaceTile'
import { freshArrival } from '../lib/arrival'
import { confirmAndPurge } from '../lib/purgeClient'
import ChooserIntro, { useChooserIntro } from '../components/ChooserIntro.jsx'
import SpaceIcon from '../components/SpaceIcon.jsx'
import DraftInput from '../components/DraftInput.jsx'

/**
 * The way in's own settings, on the screen it leads to.
 *
 * The SAME form a dashboard's entrance is edited with -- the two are one
 * document shape and one editor, so the account's front door gets every
 * setting a dashboard's login screen has rather than a shorter list that
 * drifts behind it.
 *
 * Lazily, like every other admin panel this app opens from a page: it is
 * the largest form in the project and almost nobody arranging their tiles
 * will open it, so it must not be in the bundle a reader downloads before
 * seeing a single dashboard.
 */
const EntrancePanel = lazy(() => import('./admin/EntrancePanel.jsx'))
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
  const { user, userDoc, isAdmin, signOut, getIdToken } = useAuth()
  const { spaceId, chooseSpace, spaces, spacesLoading } = useSpace()
  const { allPages, loading } = useWorkspace(spaceId)
  const { accessByPage, accessLoaded } = useMyAccess(user?.uid, allPages.map((p) => p.id))
  const { pageOrder } = usePagePrefs(user?.uid)
  // The page the app was opened or refreshed on, carried here by the
  // entry gate so a single-dashboard reader keeps their place.
  const nav = useLocation().state
  const cameFrom = nav?.from
  // Two separate reasons to play the threshold, and they are not the same
  // question. `arriving` is "has this tab been away long enough that this
  // is a visit"; `asked` is somebody pressing the dashboard's name in the
  // sidebar to come back out here, which is a request and outranks the
  // clock. See lib/arrival.js and components/ChooserIntro.jsx.
  const { show: introShowing, done: introDone } = useChooserIntro({
    arriving: freshArrival(),
    asked: nav?.intro === true,
  })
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

  // --- arranging them, on the screen the arrangement is for --------------
  // Admin only, and a mode rather than a second screen: the tiles being
  // rearranged are the tiles everybody will see, at the size they will see
  // them. A form listing the same names somewhere else could not show that.
  const [editing, setEditing] = useState(false)
  const [dragId, setDragId] = useState(null)
  const [overId, setOverId] = useState(null)

  // Left as soon as the right to be in it goes. An admin demoted
  // mid-session must not be holding an open editor over live tiles.
  useEffect(() => {
    if (!isAdmin && editing) setEditing(false)
  }, [isAdmin, editing])

  // A setting switched back to its default is `undefined`. It has to be
  // deleted explicitly: stripped and merged, it would never reach the
  // database, and the tile would stay Fit, Wide or tinted. See clearedFields.
  const saveSpace = useCallback((space) => {
    const cleared = Object.fromEntries(clearedFields(space).map((key) => [key, deleteField()]))
    return setDoc(doc(db, 'spaces', space.id), { ...stripUndefined(space), ...cleared }, { merge: true })
  }, [])

  const addSpace = useCallback(async () => {
    const space = emptySpace('New dashboard', spaces.length)
    await saveSpace(space)
  }, [spaces.length, saveSpace])

  // Completely: its pages, spreadsheets, permissions, entrance and notes,
  // and every mention of it elsewhere. The confirmation says how much, in
  // numbers from the server. See lib/purge.js.
  const removeSpace = useCallback(
    async (space) => {
      const gone = await confirmAndPurge({
        getIdToken,
        kind: 'space',
        id: space.id,
        name: space.name || DEFAULT_SPACE_NAME,
      })
      if (gone && spaceId === space.id) chooseSpace(DEFAULT_SPACE)
    },
    [getIdToken, spaceId, chooseSpace]
  )

  /**
   * One tile dropped on another.
   *
   * The same two functions the sidebar reorders pages with -- a list and
   * two ids in, the rows whose number changed out. Only those are written,
   * so dropping something back where it came from costs nothing.
   */
  const dropOn = useCallback(
    async (targetId) => {
      const moved = dragId
      setDragId(null)
      setOverId(null)
      if (!moved || moved === targetId) return
      const updates = orderUpdates(reorder(allowed, moved, targetId))
      await Promise.all(
        updates.map((u) => setDoc(doc(db, 'spaces', u.id), { order: u.order }, { merge: true }))
      )
    },
    [dragId, allowed]
  )

  function open(id) {
    chooseSpace(id)
    const first = firstPageOf(id)
    if (first) {
      // `entrance` asks for THIS dashboard's entrance to play on the way in.
      // Picking a dashboard is arriving at it -- even when an entrance has
      // already played earlier in this load, which is exactly when it did
      // not: after a quick refresh, or after coming back out to the tiles
      // from the sidebar. See useSplash in SplashScreen.jsx.
      navigate(`/d/${first.id}`, { replace: true, state: { entrance: true } })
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
      {introShowing && homeIsOn(home) && (
        <ChooserIntro home={home} brand={brand.name} tagline={brand.tagline} onDone={introDone} />
      )}

      <Shell
        name={userDoc?.name}
        accent={accent}
        onSignOut={signOut}
        // Arranging is the admin's, on the screen the arrangement is FOR.
        // Offered only where there is more than one tile: reordering a list
        // of one is a button that does nothing.
        editing={editing}
        canEdit={isAdmin && allowed.length > 0}
        onEditing={setEditing}
      >
        {allowed.length === 0 ? (
          <p
            className="rounded-2xl border px-4 py-8 text-center text-sm"
            style={{
              borderColor: 'var(--home-tile-edge)',
              background: 'var(--home-tile)',
              color: 'var(--home-muted)',
            }}
          >
            No dashboard has been shared with you yet. Ask an admin to grant you a page.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            {allowed.map((space, i) =>
              editing ? (
                <TileEditor
                  key={space.id}
                  space={space}
                  accent={accent}
                  pages={counts[space.id] || 0}
                  dragging={dragId === space.id}
                  over={overId === space.id}
                  onSave={saveSpace}
                  onDelete={() => removeSpace(space)}
                  onDragStart={() => setDragId(space.id)}
                  onDragOver={() => setOverId(space.id)}
                  onDrop={() => dropOn(space.id)}
                  onDragEnd={() => {
                    setDragId(null)
                    setOverId(null)
                  }}
                />
              ) : (
                <Tile
                  key={space.id}
                  space={space}
                  accent={accent}
                  pages={counts[space.id] || 0}
                  delay={90 * i}
                  onOpen={() => open(space.id)}
                />
              )
            )}

            {/* A dashboard is made HERE, where the dashboards are -- the
                same rule that puts "add a page" in the sidebar rather than
                behind a form on another screen. */}
            {editing && (
              <button
                onClick={addSpace}
                className="flex min-h-[9.5rem] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed transition-colors hover:opacity-100"
                style={{ borderColor: 'var(--home-tile-edge-hover)', color: 'var(--home-faint)' }}
              >
                <Plus size={22} />
                <span className="text-[11px] uppercase tracking-[0.18em]">Add dashboard</span>
              </button>
            )}
          </div>
        )}

        {/* What everybody sees on the way to these tiles. Under them, in
            the same mode, because it is the same job: what this screen is
            and what is in front of it. */}
        {editing && (
          <div className="mt-8 rounded-2xl bg-white/95 p-3 shadow-2xl">
            <Suspense fallback={<div className="py-8 text-center text-xs text-slate-400">Opening…</div>}>
              <EntrancePanel docId={HOME_DOC} variant="home" />
            </Suspense>
          </div>
        )}
      </Shell>
    </>
  )
}

/**
 * One dashboard, as a tile.
 *
 * Its own component because a tinted tile's hover is a STYLE rather than a
 * class: what it becomes depends on the dashboard's tint and on whether
 * the palette put it in a light room or a dark one, and a `:hover` rule
 * cannot read either. See `tileStyle`.
 */
function Tile({ space, accent, pages, delay, onOpen }) {
  const [hover, setHover] = useState(false)
  // A wide tile is laid out SIDEWAYS: the icon on the left, the name and
  // the count beside it. Centred in a box twice the width, it read as a
  // tile that had been stretched by mistake rather than one given pride
  // of place.
  const wide = isWide(space)
  return (
    <button
      onClick={onOpen}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      // Each one a beat after the last. The stagger is the difference
      // between tiles appearing and a shelf being laid out in front of
      // somebody.
      className={`tile-rise group flex items-center rounded-2xl border backdrop-blur-xl transition-all duration-500 hover:-translate-y-1 ${
        wide ? 'col-span-2 flex-row gap-5 px-6 py-5 text-left' : 'flex-col gap-3 p-5 text-center'
      }`}
      style={{ animationDelay: `${delay}ms`, ...tileStyle(space, accent, { hover }) }}
    >
      {/* The icon an admin gave the dashboard, at the size a home screen
          draws one. A dashboard nobody has given an icon gets the app's
          own mark rather than an empty square. */}
      <SpaceIcon
        space={space}
        request={256}
        size={wide ? 30 : 26}
        className={`home-mark rounded-2xl border shadow-inner transition-transform duration-500 group-hover:scale-105 ${
          wide ? 'h-20 w-20' : 'h-16 w-16'
        }`}
        ground={false}
      />
      <span className={`flex min-w-0 flex-col ${wide ? 'flex-1 gap-1.5' : 'w-full gap-3'}`}>
        <span
          className={`w-full truncate font-medium tracking-wide ${wide ? 'text-[15px]' : 'text-[13px]'}`}
          style={{ color: 'var(--home-ink)' }}
          title={space.name}
        >
          {space.name || DEFAULT_SPACE_NAME}
        </span>
        <span className="text-[10px] uppercase tracking-[0.18em]" style={{ color: 'var(--home-muted)' }}>
          {pages > 0 ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : 'Empty'}
        </span>
      </span>
    </button>
  )
}

/**
 * One tile, while it is being arranged.
 *
 * Everything a dashboard IS on this screen -- its name, its icon and where
 * it sits -- edited on the tile itself rather than in a list somewhere
 * else. The tile stays the size it will be, so the name that fits and the
 * icon that reads are the ones being looked at while they are chosen.
 *
 * It writes as it is typed, like the rest of the app. There is no Save and
 * no Cancel because there was no dialog: the thing on screen IS the
 * document, and the way back is to type again.
 */
function TileEditor({ space, accent, pages, dragging, over, onSave, onDelete, onDragStart, onDragOver, onDrop, onDragEnd }) {
  const set = (patch) => onSave({ ...space, ...patch })
  // Fill and Fit are about how an IMAGE sits in its square. An emoji or
  // the app's own glyph is drawn at a fixed size whatever this says, so on
  // those the buttons would be pressed and nothing would move -- which
  // reads as broken. They stay visible, and say what they are waiting for.
  const hasImage = spaceMark(space).kind === 'image'

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        onDragStart()
      }}
      onDragOver={(e) => {
        // Without this the browser refuses the drop and the cursor says so.
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        onDragOver()
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
      onDragEnd={onDragEnd}
      className={`flex flex-col gap-2 rounded-2xl border p-3 text-center backdrop-blur-xl transition-all ${
        dragging ? 'opacity-40' : ''
      } ${isWide(space) ? 'col-span-2' : ''}`}
      style={tileStyle(space, accent, { hover: over })}
    >
      <div className="flex items-center gap-1.5">
        <GripVertical size={13} className="shrink-0 cursor-grab" style={{ color: 'var(--home-faint)' }} />
        <span className="text-[10px] uppercase tracking-[0.18em]" style={{ color: 'var(--home-muted)' }}>
          {pages > 0 ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : 'Empty'}
        </span>
        {/* The first dashboard cannot be deleted: it is where everything
            that predates dashboards lives, and there is no second place
            for it to go. */}
        {space.id !== DEFAULT_SPACE && (
          <button
            onClick={onDelete}
            title="Delete this dashboard"
            className="ml-auto rounded p-0.5 transition-colors hover:bg-rose-500/20 hover:text-rose-500"
            style={{ color: 'var(--home-faint)' }}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <SpaceIcon
                      space={space}
                      request={256}
                      size={26}
                      className="home-mark h-16 w-16 rounded-2xl border shadow-inner transition-transform duration-500 group-hover:scale-105"
                      ground={false}
                    />
        <DraftInput
          value={space.icon || ''}
          format={(v) => v.slice(0, 2)}
          onCommit={(v) => set({ icon: v })}
          placeholder="🏠"
          title="An emoji. An icon image below wins over it."
          className="home-field w-11 shrink-0 rounded-lg border px-1 py-1.5 text-center text-base"
        />
      </div>

      <DraftInput
        value={space.name || ''}
        onCommit={(v) => set({ name: v })}
        placeholder="Dashboard name"
        className="home-field w-full rounded-lg border px-2 py-1.5 text-[13px]"
      />

      <DraftInput
        value={space.iconUrl || ''}
        format={(v) => v.trim()}
        onCommit={(v) => set({ iconUrl: v })}
        placeholder="Icon image link"
        title="A square image, drawn as this dashboard's app icon. Blank uses the emoji."
        className="home-field w-full rounded-lg border px-2 py-1 text-[10px]"
      />

      {/* --- how the tile is drawn ------------------------------------
          A finish rather than a colour box. A tile is one of a set and has
          to go on champagne, on ivory and on black; a free hex is how one
          dashboard ends up lime green on a gold ground. See lib/spaceTile.js. */}
      <div className="flex flex-wrap justify-center gap-1 pt-0.5">
        {TILE_TINTS.map((t) => {
          const on = tintOf(space).value === t.value
          return (
            <button
              key={t.value || 'auto'}
              onClick={() => set({ tint: t.value || undefined })}
              title={t.hint || t.label}
              aria-label={t.label}
              aria-pressed={on}
              className="h-5 w-5 rounded-md border transition-transform hover:scale-110"
              // An OUTLINE marks the chosen one, not a ring: Tailwind draws
              // a ring with `box-shadow`, and the swatch sets its own
              // box-shadow from the tint -- so the ring would never appear
              // on any swatch that had one.
              style={{
                ...tintSwatch(t, accent),
                ...(on ? { outline: '2px solid var(--home-ink)', outlineOffset: '1px' } : null),
              }}
            />
          )
        })}
      </div>

      <div className="flex items-center gap-1 pt-0.5">
        {/* Fill or fit. Not a taste: a wide wordmark cropped to its middle
            third is a property of the file, and only the person looking at
            it knows. */}
        {ICON_FITS.map((f) => {
          const on = (space.iconFit === 'fit' ? 'fit' : 'fill') === f.value
          return (
            <button
              key={f.value}
              onClick={() => set({ iconFit: f.value === 'fit' ? 'fit' : undefined })}
              disabled={!hasImage}
              aria-pressed={on}
              title={hasImage ? f.hint : 'Add an icon image link first -- Fill and Fit only change images.'}
              className={`flex-1 rounded-md border px-1 py-0.5 text-[9px] uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                on ? 'home-chip-on' : 'home-chip'
              }`}
            >
              {f.label}
            </button>
          )
        })}
        {/* One dashboard is usually the one people open, and a home screen
            that says so is quicker than eight identical squares. */}
        <button
          onClick={() => set({ wide: isWide(space) ? undefined : true })}
          aria-pressed={isWide(space)}
          title={isWide(space) ? 'Back to one column' : 'Give it two columns'}
          className={`flex-1 rounded-md border px-1 py-0.5 text-[9px] uppercase tracking-wider transition-colors ${
            isWide(space) ? 'home-chip-on' : 'home-chip'
          }`}
        >
          Wide
        </button>
      </div>
    </div>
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
function Shell({ name, accent, onSignOut, editing, canEdit, onEditing, children }) {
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
            <h1 className="mt-1 text-xl font-light tracking-wide" style={{ color: 'var(--home-ink)' }}>
              {editing ? 'Arrange the dashboards' : 'Choose a dashboard'}
            </h1>
          </div>

          {/* Arranging is a MODE, not a second screen: the tiles being
              rearranged are the tiles everybody sees, at the size they see
              them. Admins only -- for everyone else it is not there at
              all rather than there and refused. */}
          {canEdit && (
            <button
              onClick={() => onEditing(!editing)}
              className={`ml-auto flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                editing ? 'home-chip-on' : 'home-chip'
              }`}
            >
              {editing ? <Check size={12} /> : <Settings size={12} />}
              {editing ? 'Done' : 'Arrange'}
            </button>
          )}

          {/* There is no sidebar here, and a screen somebody can be stuck
              on with no way out is not a home screen. */}
          <button
            onClick={onSignOut}
            className={`home-chip flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
              canEdit ? '' : 'ml-auto'
            }`}
          >
            <LogOut size={12} /> Sign out
          </button>
        </div>

        {editing && (
          <p className="mb-4 text-[11px]" style={{ color: 'var(--home-muted)' }}>
            Drag a tile onto another to put it there. Names and icons save as you type — an image link wins over
            the emoji, and neither leaves the app’s own mark.
          </p>
        )}

        <span aria-hidden className="vault-rule mb-8 block w-full opacity-40" />

        {children}
      </div>
    </div>
  )
}
