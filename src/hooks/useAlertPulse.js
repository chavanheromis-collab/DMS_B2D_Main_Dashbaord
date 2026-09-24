import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { checkAlerts } from '../lib/sheetsApi'

/** How often an open, visible dashboard nudges the alert check. */
const EVERY_MS = 5 * 60 * 1000
/** First nudge a little after opening, not in the middle of the page load. */
const FIRST_AFTER_MS = 20 * 1000

/**
 * Keeps threshold alerts being checked while anybody has the dashboard open.
 *
 * There is no always-on server to watch the numbers, so the open tabs take
 * turns asking -- see api/alerts.js, which decides what is due and makes
 * sure each alert is checked once however many tabs ask. A hidden tab does
 * not ask: somebody's forgotten laptop is not a reason to spend requests.
 *
 * Silent. An alert that cannot be checked says so on its own card in the
 * admin panel; the person reading a page has nothing to do about it.
 */
export function useAlertPulse() {
  const { user, userDoc, getIdToken } = useAuth()
  const approved = userDoc?.role === 'admin' || userDoc?.status === 'active'

  useEffect(() => {
    if (!user?.uid || !approved) return undefined
    let stopped = false

    const nudge = async () => {
      if (stopped || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) return
      try {
        await checkAlerts(await getIdToken())
      } catch {
        // Nothing to show a reader. See above.
      }
    }

    const first = setTimeout(nudge, FIRST_AFTER_MS)
    const every = setInterval(nudge, EVERY_MS)
    return () => {
      stopped = true
      clearTimeout(first)
      clearInterval(every)
    }
  }, [user?.uid, approved, getIdToken])
}
