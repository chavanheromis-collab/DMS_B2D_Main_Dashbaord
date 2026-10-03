// ---------------------------------------------------------------------
// Telling the usage tracker that somebody did something
// ---------------------------------------------------------------------
// A filter changed, a chart clicked into, a download, a search. These
// happen in a dozen components that should not each be wired to the
// tracker, so they announce it on the window and the tracker -- the one
// mounted on the page, counting for the person signed in -- listens. Nobody
// listening (the admin panel, an editing session) means nothing is counted,
// which is right.
//
// Never throws: counting must never be the reason a click failed.

export const USAGE_EVENT = 'dash:usage'

/** kind: control | button | drill | wcontrol | search | export | load. */
export function reportUsage(kind, id = '', extra = {}) {
  try {
    if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return
    window.dispatchEvent(new CustomEvent(USAGE_EVENT, { detail: { kind, id: String(id ?? ''), ...extra } }))
  } catch {
    // Counting is never worth an error.
  }
}
