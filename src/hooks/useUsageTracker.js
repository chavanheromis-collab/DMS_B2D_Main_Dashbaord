import { useEffect, useRef } from 'react'
import { doc, increment, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext.jsx'
import {
  FLUSH_EVERY_MS,
  IDLE_AFTER_MS,
  USAGE,
  dayKey,
  emptyPending,
  isEmptyPending,
  notePage,
  noteWidget,
  usageDocId,
  usagePatch,
} from '../lib/usage'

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
export function useUsageTracker({ pageId, space, enabled = true, rootRef, widgetIds = '' }) {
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
    }, TICK_MS)

    return () => {
      for (const e of events) window.removeEventListener(e, active)
      clearInterval(tick)
    }
  }, [on, pageId])

  // A widget used: a press or a key inside it.
  useEffect(() => {
    const root = rootRef?.current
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
  }, [on, pageId, rootRef])

  // A widget seen: on screen for a second, once per visit.
  useEffect(() => {
    const root = rootRef?.current
    if (!on || !root || typeof IntersectionObserver === 'undefined') return undefined
    if (seenThisVisit.current.pageId !== pageId) seenThisVisit.current = { pageId, ids: new Set() }
    const seen = seenThisVisit.current.ids
    const timers = new Map()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-widget-id')
          if (!id || seen.has(id)) continue
          if (entry.isIntersecting) {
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
      { threshold: 0.4 }
    )
    for (const el of root.querySelectorAll('[data-widget-id]')) observer.observe(el)
    return () => {
      observer.disconnect()
      for (const t of timers.values()) clearTimeout(t)
    }
    // `widgetIds` so widgets that arrive after the first render are watched too.
  }, [on, pageId, rootRef, widgetIds])
}
