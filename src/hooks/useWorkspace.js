import { useEffect, useMemo, useState } from 'react'
import { rememberLook, rememberedLook } from '../lib/entranceMemory'
import { collection, doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { sortPages } from '../lib/workspace'
import { DEFAULT_SPACE, entranceDocId, inSpace } from '../lib/spaces'
import { PEOPLE_DOC, sourcesFor } from '../lib/membership'
import { HOME_DOC } from '../lib/homeEntrance'

/** Where the way in's look is remembered. No dashboard can be called this. */
const HOME_LOOK_KEY = '__home'

/**
 * Live view of the whole workspace: every data source and every dashboard
 * page an admin has created.
 *
 * Both are small config collections (tens of documents, not thousands), so
 * subscribing to them wholesale is cheaper and far simpler than fetching
 * per page -- and it means adding a page in the admin panel makes it appear
 * in everyone's sidebar without a reload.
 *
 * `spaceId` narrows both to one dashboard -- see lib/spaces.js. The
 * filtering is done here rather than in the query on purpose: everything
 * stored before dashboards existed carries no space at all, and a `where`
 * clause would return none of it. This subscription already has every
 * document in hand, so narrowing is free.
 *
 * Returns { sources, pages, sourcesById, pagesById, loading }.
 */
export function useWorkspace(spaceId = DEFAULT_SPACE) {
  const [sources, setSources] = useState([])
  const [pages, setPages] = useState([])
  const [loadedSources, setLoadedSources] = useState(false)
  const [loadedPages, setLoadedPages] = useState(false)

  useEffect(() => {
    const unsubSources = onSnapshot(
      collection(db, 'dataSources'),
      (snap) => {
        setSources(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoadedSources(true)
      },
      // A permission error (signed out mid-session) must leave the app in a
      // usable "nothing configured" state rather than hanging on a spinner.
      () => setLoadedSources(true)
    )

    const unsubPages = onSnapshot(
      collection(db, 'dashboards'),
      (snap) => {
        setPages(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoadedPages(true)
      },
      () => setLoadedPages(true)
    )

    return () => {
      unsubSources()
      unsubPages()
    }
  }, [])

  // Its own sheet connections, and any another dashboard has lent it.
  // See `sourcesFor` in lib/membership.js.
  const mine = useMemo(() => sourcesFor(sources, spaceId), [sources, spaceId])
  const orderedPages = useMemo(() => sortPages(inSpace(pages, spaceId)), [pages, spaceId])

  const sourcesById = useMemo(() => Object.fromEntries(mine.map((s) => [s.id, s])), [mine])
  const pagesById = useMemo(() => Object.fromEntries(orderedPages.map((p) => [p.id, p])), [orderedPages])

  return {
    sources: mine,
    pages: orderedPages,
    // Every page in the ACCOUNT, not just this dashboard. Working out
    // which dashboards a person may open needs their grants across all of
    // them, and this subscription already holds every page -- asking for
    // them again would be a second subscription that can briefly disagree
    // with this one.
    allPages: pages,
    allSources: sources,
    sourcesById,
    pagesById,
    loading: !loadedSources || !loadedPages,
  }
}

/**
 * The admin-editable entrance content at `settings/entrance` -- brand name,
 * tagline and the campaign / achievement cards on the splash screen.
 *
 * Read on its own rather than through `useWorkspace` because it is needed
 * EARLIER: the splash renders while auth is still resolving, before pages
 * or sources matter. It returns `null` until the read lands, and the splash
 * falls back to the build-time brand until then, so a slow or failed read
 * degrades to "no announcements" rather than to a blank screen.
 */
export function useHomeEntrance() {
  // Seeded from what this browser last saw, for the reason the entrance is
  // (see lib/entranceMemory.js) and more so: the threshold is the FIRST
  // thing anybody sees on every load. Painting champagne while Firestore
  // answers and then turning sapphire in front of somebody is not slow, it
  // is wrong briefly -- which is worse.
  //
  // Under a key no dashboard can have: space ids are `main` or `sp_…`.
  const [home, setHome] = useState(() => rememberedLook(HOME_LOOK_KEY))

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'settings', HOME_DOC),
        (snap) => {
          const data = snap.exists() ? snap.data() : null
          setHome(data)
          // So the next load opens on the right ground rather than on the
          // default one for as long as Firestore takes to answer.
          if (data) rememberLook(HOME_LOOK_KEY, data)
        },
        // An account that has never opened the panel has no document and
        // no rule trouble either -- the defaults are the answer.
        () => setHome((current) => current ?? null)
      ),
    []
  )

  return home
}

export function useEntrance(spaceId = DEFAULT_SPACE) {
  // Three states, and the third one is why this is not just `null`:
  //
  //   undefined  still reading, and this browser has never seen it. Nothing
  //              may be drawn -- see lib/entranceMemory.js.
  //   null       there is no entrance document; the defaults are correct.
  //   an object  the look this browser remembers, then the live document.
  const [entrance, setEntrance] = useState(() => rememberedLook(spaceId) ?? undefined)

  useEffect(() => {
    // Each dashboard has its own entrance, and the first one keeps the
    // document that is already there -- see `entranceDocId`. Reset to what
    // THIS dashboard looked like, or switching dashboards would show the
    // old one's brand until the new read lands.
    setEntrance(rememberedLook(spaceId) ?? undefined)
    return onSnapshot(
      doc(db, 'settings', entranceDocId(spaceId)),
      (snap) => {
        const data = snap.exists() ? snap.data() : null
        setEntrance(data)
        // So the next load opens on the right ground rather than on the
        // default one for as long as Firestore takes to answer.
        if (data) rememberLook(spaceId, data)
      },
      // A failed read is an answer too: draw the defaults rather than
      // holding an empty screen for ever.
      () => setEntrance((current) => current ?? null)
    )
  }, [spaceId])

  return entrance
}

/**
 * This user's `access/{uid}_{pageId}` grant for every page, keyed by page id.
 *
 * The sidebar needs all of them at once ("which pages may I even see?"),
 * before any page is open.
 *
 * Deliberately ONE SUBSCRIPTION PER PAGE rather than a single query over the
 * `access` collection. Firestore security rules are not filters: a list
 * query that would return another user's grant is rejected outright, not
 * silently narrowed, so `collection(db, 'access')` fails for every non-admin
 * under the rule in firestore.rules. Reading each document by its exact id
 * is the access pattern that rule actually permits -- and page counts are in
 * the tens, so the extra listeners cost nothing.
 */
export function useMyAccess(uid, pageIds) {
  const [byPage, setByPage] = useState({})
  const [loaded, setLoaded] = useState(false)

  // Subscriptions are rebuilt only when the SET of pages changes, not on
  // every render that happens to produce a new array instance.
  const key = [...new Set(pageIds || [])].sort().join('|')

  useEffect(() => {
    const ids = key ? key.split('|') : []
    if (!uid || ids.length === 0) {
      setByPage({})
      setLoaded(true)
      return undefined
    }

    setLoaded(false)
    let settled = 0
    const unsubs = ids.map((pageId) =>
      onSnapshot(
        doc(db, 'access', `${uid}_${pageId}`),
        (snap) => {
          setByPage((m) => ({ ...m, [pageId]: snap.exists() ? snap.data() : null }))
          settled += 1
          if (settled >= ids.length) setLoaded(true)
        },
        () => {
          setByPage((m) => ({ ...m, [pageId]: null }))
          settled += 1
          if (settled >= ids.length) setLoaded(true)
        }
      )
    )
    return () => unsubs.forEach((fn) => fn())
  }, [uid, key])

  // Loaded means EVERY page asked about has answered -- not merely that the
  // last set did. On the render right after the page list grows, `loaded`
  // still says true about the old list while the new pages have not been
  // read, and a caller deciding "which dashboards may they open" from that
  // would decide from half the grants.
  const ids = key ? key.split('|') : []
  const complete = loaded && ids.every((id) => Object.prototype.hasOwnProperty.call(byPage, id))
  return { accessByPage: byPage, accessLoaded: !uid || ids.length === 0 ? loaded : complete }
}

/**
 * Whether each dashboard has its own people, from `settings/people`.
 *
 * Off until an admin turns it on in Users & access -- which is also the
 * moment everybody who has never been placed in a dashboard is placed in
 * the ones they can already open. Before that, the chat roster and "message
 * everyone" behave exactly as they always have. See lib/membership.js.
 *
 * `loaded` lets a caller that would otherwise flash a different roster for
 * a moment hold its answer until the switch is known.
 */
export function usePeopleSettings() {
  const [settings, setSettings] = useState(null)
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'settings', PEOPLE_DOC),
        (snap) => setSettings(snap.exists() ? snap.data() : {}),
        // Unreadable is "off": the behaviour the app had before the switch.
        () => setSettings({})
      ),
    []
  )
  return { perDashboard: settings?.perDashboard === true, loaded: settings !== null }
}
