import { useEffect, useRef } from 'react'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext.jsx'
import {
  ACTIVITY,
  activityState,
  focusWidget,
  plainTitle,
  shouldWriteActivity,
} from '../lib/liveActivity'

/** How often the state is looked at. Cheap: no write unless it is due. */
const CHECK_MS = 5000

/**
 * Keeps activity/{uid} saying where this person is right now -- the page,
 * the widget in focus, active / idle / away. See lib/liveActivity.js.
 *
 *   mode     'viewing' | 'editing' | 'view-as'
 *   titles   { widgetId: title } for the widgets on the page
 *   root     the element the widgets are drawn in
 *
 * Every write may fail silently: this is a courtesy to the admin, never a
 * reason for the page somebody is using to complain.
 */
export function useLiveActivity({ pageId, pageName = '', space = 'main', spaceName = '', mode = 'viewing', titles = {}, root = null }) {
  const { user, userDoc } = useAuth()
  const uid = user?.uid
  const approved = userDoc?.role === 'admin' || userDoc?.status === 'active'
  const admin = userDoc?.role === 'admin'

  const visible = useRef(new Map())
  const lastUsed = useRef(null)
  const lastActive = useRef(Date.now())
  const last = useRef(null)
  const pageSince = useRef(Date.now())
  // The latest of everything, for the timer to read without restarting.
  const current = useRef({})
  current.current = {
    pageId,
    pageName,
    space,
    spaceName,
    mode,
    titles,
    uid,
    approved,
    admin,
    name: userDoc?.name || user?.email || '',
  }

  // Reads everything from `current`, never from the render it was made in:
  // the timer and the leaving-the-page cleanup outlive many renders, and a
  // copy from the first one would not even know who is signed in.
  const send = (state, force = false) => {
    const c = current.current
    if (!c.uid || !c.approved || !c.pageId) return
    const widgetId = state === 'closed' ? '' : focusWidget(visible.current, lastUsed.current)
    const next = {
      uid: c.uid,
      admin: c.admin,
      name: c.name,
      space: c.space || 'main',
      spaceName: c.spaceName || '',
      pageId: c.pageId,
      pageName: c.pageName || '',
      widgetId,
      widgetTitle: widgetId ? plainTitle(c.titles?.[widgetId]) : '',
      state,
      mode: c.mode,
      pageSince: pageSince.current,
    }
    const now = Date.now()
    if (!force && !shouldWriteActivity(next, last.current, now)) return
    last.current = { ...next, at: now }
    setDoc(doc(db, ACTIVITY, c.uid), { ...next, at: serverTimestamp() }).catch(() => {})
  }

  // A new page is a new visit: its own "since", and an immediate write.
  useEffect(() => {
    pageSince.current = Date.now()
    visible.current = new Map()
    lastUsed.current = null
    if (pageId) send('active', true)
  }, [pageId, uid, approved, mode])

  // Looking: which widgets are on screen, and how much of each.
  useEffect(() => {
    if (!root || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-widget-id')
          if (!id) continue
          if (entry.isIntersecting) visible.current.set(id, Math.round(entry.intersectionRect.height * entry.intersectionRect.width))
          else visible.current.delete(id)
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] }
    )
    const watch = (scope) => {
      if (scope?.matches?.('[data-widget-id]')) observer.observe(scope)
      for (const el of scope?.querySelectorAll?.('[data-widget-id]') || []) observer.observe(el)
    }
    watch(root)
    const added =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver((records) => {
            for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) watch(node)
          })
    added?.observe(root, { childList: true, subtree: true })
    // Touching: the widget clicked or typed into.
    const touched = (event) => {
      const id = event.target?.closest?.('[data-widget-id]')?.getAttribute('data-widget-id')
      if (id) {
        lastUsed.current = { id, at: Date.now() }
        send(activityState({ lastActive: Date.now() }))
      }
    }
    root.addEventListener('pointerdown', touched, true)
    root.addEventListener('keydown', touched, true)
    return () => {
      observer.disconnect()
      added?.disconnect()
      root.removeEventListener('pointerdown', touched, true)
      root.removeEventListener('keydown', touched, true)
    }
  }, [root])

  // The rhythm: idle and away noticed within seconds, a beat while nothing
  // changes, and "closed" when the tab goes.
  useEffect(() => {
    if (!uid || !approved) return undefined
    const moved = () => {
      lastActive.current = Date.now()
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']
    for (const e of events) window.addEventListener(e, moved, { passive: true })
    const check = () =>
      send(activityState({ hidden: document.visibilityState === 'hidden', lastActive: lastActive.current }))
    const timer = setInterval(check, CHECK_MS)
    const shown = () => {
      if (document.visibilityState === 'visible') lastActive.current = Date.now()
      check()
    }
    document.addEventListener('visibilitychange', shown)
    const gone = () => send('closed', true)
    window.addEventListener('pagehide', gone)
    return () => {
      for (const e of events) window.removeEventListener(e, moved)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', shown)
      window.removeEventListener('pagehide', gone)
    }
  }, [uid, approved])

  // Leaving the dashboard for the admin panel or the tiles is leaving the page.
  useEffect(
    () => () => {
      if (last.current && last.current.state !== 'closed') send('closed', true)
    },
    []
  )
}
