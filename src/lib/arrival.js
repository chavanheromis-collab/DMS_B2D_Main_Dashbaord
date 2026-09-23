// ---------------------------------------------------------------------
// Is this an arrival, or is it the same visit carrying on?
// ---------------------------------------------------------------------
// The threshold and the dashboard chooser are what ARRIVING looks like:
// the account's mark held for a beat, then the tiles, then the dashboard
// you pick. That was played on every single load, which is right the first
// time and wrong the fourth -- a refresh to get fresh numbers out of a
// sheet is not somebody walking in, and making them watch the front door
// open again turns the nicest thing in the app into a toll gate.
//
// So a load asks one question first: has this tab been away long enough
// that showing up again is showing up?
//
//   PER TAB, NOT PER BROWSER. `sessionStorage` is scoped to the tab and
//   dies with it, which gives "opened a new tab" the right answer for
//   free: there is nothing stored, so it is an arrival. `localStorage`
//   would have made the second tab inherit the first one's visit and open
//   with no ceremony at all -- the exact case somebody means when they say
//   "open it fresh in a new tab".
//
//   MEASURED LOAD TO LOAD, not from activity. Every load stamps, whatever
//   it decides, so a person refreshing their way through an afternoon
//   keeps resetting the clock and never sees the threshold again; a tab
//   left sitting since before lunch is past it. The alternative -- a
//   heartbeat while the tab is open -- reads better on paper and cannot
//   work: pressing F5 is itself an interaction, so the stamp would be
//   refreshed on the way out and every arrival would look recent.
//
//   UNREADABLE STORAGE MEANS ARRIVAL. Private modes and locked-down
//   browsers throw on `sessionStorage`. Failing towards the ceremony gives
//   those visitors what the app did before any of this existed, which is a
//   front door rather than a silent grid.
//
// Pure: a store and a clock in, a decision out. The one impure thing is at
// the bottom, and it is the one place the real tab is touched.

/** How long a tab has to have been idle before coming back counts as arriving. */
export const AWAY_MS = 30 * 60 * 1000

export const ARRIVAL_KEY = 'dms.arrival'

/**
 * Was the last load long enough ago to call this one an arrival?
 *
 * Anything that is not a believable past timestamp says yes. A missing
 * stamp is a new tab; a broken one is a tab whose storage cannot be
 * trusted; a stamp in the FUTURE is a clock that has been put back, and
 * treating that as "seconds ago" would suppress the threshold until the
 * clock caught up -- which could be hours.
 */
export function isFreshArrival(lastLoad, now, awayMs = AWAY_MS) {
  const seen = Number(lastLoad)
  if (!Number.isFinite(seen) || seen <= 0) return true
  const gap = Number(now) - seen
  if (!Number.isFinite(gap) || gap < 0) return true
  return gap >= awayMs
}

/**
 * Decide, and stamp this load, in that order.
 *
 * The order is the whole point and is why this is one function rather than
 * a reader and a writer somebody has to remember to call in sequence: read
 * after write and every load looks recent, so the threshold would never
 * play again for the life of the tab.
 */
export function openArrival(store, now, awayMs = AWAY_MS) {
  let last = null
  try {
    last = store?.getItem(ARRIVAL_KEY) ?? null
  } catch {
    // Storage that refuses to be read is storage that knows nothing, and
    // knowing nothing is an arrival.
    last = null
  }

  const fresh = isFreshArrival(last, now, awayMs)

  try {
    store?.setItem(ARRIVAL_KEY, String(now))
  } catch {
    // Nothing to be done and nothing worth breaking a page load over. The
    // cost is that every load in this browser is an arrival, which is the
    // behaviour it had before.
  }

  return fresh
}

// Asking for the threshold on purpose -- the sidebar's dashboard button --
// deliberately does NOT come through here. It travels as a flag on the
// navigation instead, because clearing the stamp would leave the tab with
// no stamp at all until its next load: pick a dashboard, work for two
// minutes, refresh, and the missing stamp would read as a new tab and
// throw you straight back out to the tiles. A request to see the tiles
// once is not a request to keep being sent there.

// --- the one place the real tab is touched -------------------------------

/** `sessionStorage`, or nothing, without throwing on the way. */
export function tabStore() {
  try {
    return window.sessionStorage || null
  } catch {
    return null
  }
}

// Asked once and remembered, because the ANSWER changes the moment it is
// asked: `openArrival` stamps. Two callers want it -- the entry gate that
// redirects and the screen that plays the threshold -- and they must get
// the same answer, so whichever runs first decides for both.
let decided = null

/** Did this page load begin a visit, rather than continue one? */
export function freshArrival(now = Date.now()) {
  if (decided === null) decided = openArrival(tabStore(), now)
  return decided
}
