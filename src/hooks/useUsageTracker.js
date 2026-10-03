import { useEffect, useRef } from 'react'
import { doc, increment, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext.jsx'
import {
  FLUSH_EVERY_MS,
  IDLE_AFTER_MS,
  USAGE,
  dayKey,
  deviceKind,
  emptyPending,
  isEmptyPending,
  noteAction,
  noteDevice,
  noteHour,
  noteLoad,
  notePage,
  noteWidget,
  usageDocId,
  usagePatch,
} from '../lib/usage'
import { USAGE_EVENT } from '../lib/usageEvents'

/** How long a widget must be on screen to count as seen. */
const SEEN_AFTER_MS = 1000
/** How often active time is added up. */
const TICK_MS = 5000

/**
 * Records what this person does on a page, for the admin's Usage report --
 * see lib/usage.js for what is counted and why.
 *
 * `rootRef` is the element the widgets are drawn in; each widget wrapper
 * carries `data-widget-id`, which is how a click or a scroll is traced back
 * to a widget without any widget knowing it is being counted.
 *
 * `enabled` is off while an admin is editing: arranging a page is not
 * reading it.
 *
 * Never allowed to get in the way. Counts are kept in memory and written
 * with one merge a minute (and once more when the tab is hidden or
 * closed); a write that fails is dropped, not retried in a loop.
 */
export function useUsageTracker({ pageId, space, enabled = true, root: rootEl = null, rootRef, widgetIds = '' }) {
  // The element itself, not only a ref to it. The page mounts it only once
  // access and data are known -- after this hook has first run -- and an
  // effect keyed on a ref never hears that it was filled, so the "seen" and
  // "used" listeners never attached on most visits. Handed the element (a
  // callback ref on the page), the effects run again the moment it exists.
  const root = rootEl || rootRef?.current || null
  const { user, userDoc } = useAuth()
  const uid = user?.uid
  const approved = userDoc?.role === 'admin' || userDoc?.status === 'active'
  const admin = userDoc?.role === 'admin'
  const pending = useRef(emptyPending())
  const lastActive = useRef(Date.now())
  // Which widgets this visit has already counted as seen. Kept across the
  // observer being rebuilt when widgets arrive, so one visit is one "seen".
  const seenThisVisit = useRef({ pageId: null, ids: new Set() })
  const on = !!(uid && approved && pageId && enabled)

  // Writing: once a minute, and when the tab goes away.
  useEffect(() => {
    if (!uid || !approved) return undefined
    const flush = () => {
      if (isEmptyPending(pending.current)) return
      const counts = pending.current
      pending.current = emptyPending()
      const day = dayKey()
      const patch = usagePatch(counts, { uid, day, space, admin }, (n) => increment(n))
      setDoc(doc(db, USAGE, usageDocId(uid, day)), patch, { merge: true }).catch(() => {})
    }
    const every = setInterval(flush, FLUSH_EVERY_MS)
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', flush)
    return () => {
      clearInterval(every)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [uid, approved, space, admin])

  // A view, and the time on the page while somebody is actually there.
  useEffect(() => {
    if (!on) return undefined
    notePage(pending.current, pageId, { views: 1 })
    // On what kind of screen -- see lib/usage.js.
    noteDevice(
      pending.current,
      deviceKind(window.innerWidth, typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
    )
    lastActive.current = Date.now()
    seenThisVisit.current = { pageId, ids: new Set() }

    const active = () => {
      lastActive.current = Date.now()
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']
    for (const e of events) window.addEventListener(e, active, { passive: true })

    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastActive.current > IDLE_AFTER_MS) return
      notePage(pending.current, pageId, { seconds: TICK_MS / 1000 })
      // ...and in which hour of the day, for the when-do-people-use-it map.
      noteHour(pending.current, TICK_MS / 1000)
    }, TICK_MS)

    return () => {
      for (const e of events) window.removeEventListener(e, active)
      clearInterval(tick)
    }
  }, [on, pageId])

  // What somebody DID: a filter, a button, a chart clicked into, a search,
  // a download, and how long the page's data took. Announced by whatever
  // did it -- see lib/usageEvents.js.
  useEffect(() => {
    if (!on) return undefined
    const heard = (event) => {
      const { kind, id, ms } = event.detail || {}
      if (kind === 'load') noteLoad(pending.current, pageId, ms)
      else noteAction(pending.current, pageId, kind, id)
    }
    window.addEventListener(USAGE_EVENT, heard)
    return () => window.removeEventListener(USAGE_EVENT, heard)
  }, [on, pageId])

  // A widget used: a press or a key inside it.
  useEffect(() => {
    if (!on || !root) return undefined
    const used = (event) => {
      const id = event.target?.closest?.('[data-widget-id]')?.getAttribute('data-widget-id')
      if (id) noteWidget(pending.current, pageId, id, { used: 1 })
    }
    root.addEventListener('pointerdown', used, true)
    root.addEventListener('keydown', used, true)
    return () => {
      root.removeEventListener('pointerdown', used, true)
      root.removeEventListener('keydown', used, true)
    }
  }, [on, pageId, root])

  // A widget seen: on screen for a second, once per visit.
  useEffect(() => {
    if (!on || !root || typeof IntersectionObserver === 'undefined') return undefined
    if (seenThisVisit.current.pageId !== pageId) seenThisVisit.current = { pageId, ids: new Set() }
    const seen = seenThisVisit.current.ids
    const timers = new Map()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-widget-id')
          if (!id || seen.has(id)) continue
          // Mostly on screen -- or, for a widget taller than the screen
          // (a long table), filling most of it. A 40%-of-the-widget rule
          // alone meant a tall table could never count as seen at all.
          const view = typeof window !== 'undefined' ? window.innerHeight || 0 : 0
          const inView =
            entry.isIntersecting &&
            (entry.intersectionRatio >= 0.4 || (view > 0 && entry.intersectionRect.height >= view * 0.4))
          if (inView) {
            if (!timers.has(id)) {
              timers.set(
                id,
                setTimeout(() => {
                  seen.add(id)
                  timers.delete(id)
                  noteWidget(pending.current, pageId, id, { seen: 1 })
                  observer.unobserve(entry.target)
                }, SEEN_AFTER_MS)
              )
            }
          } else if (timers.has(id)) {
            clearTimeout(timers.get(id))
            timers.delete(id)
          }
        }
      },
      { threshold: [0, 0.1, 0.25, 0.4, 0.6] }
    )
    const watch = (scope) => {
      if (scope?.matches?.('[data-widget-id]')) observer.observe(scope)
      for (const el of scope?.querySelectorAll?.('[data-widget-id]') || []) observer.observe(el)
    }
    watch(root)
    // Widgets are drawn when their data arrives, well after the page itself
    // -- watched as they appear, not only as they were on the first frame.
    const added = typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver((records) => {
          for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) watch(node)
        })
    added?.observe(root, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      added?.disconnect()
      for (const t of timers.values()) clearTimeout(t)
    }
  }, [on, pageId, root, widgetIds])
}
