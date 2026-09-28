// ---------------------------------------------------------------------
// Where "back" goes from the admin panel
// ---------------------------------------------------------------------
// The admin panel edits whichever dashboard is open, so leaving it means
// going back INTO that dashboard -- to the page you were on -- not out to
// the tiles of every dashboard. The root cannot answer that: with more than
// one dashboard, `/` is the chooser.
//
// So each dashboard remembers, per tab, the last page opened in it, and the
// back arrow goes there. A page since deleted, or moved to another
// dashboard, is not trusted: back then goes to the dashboard itself, by its
// own link, which opens its first page without asking which dashboard.
//
// Pure apart from the storage it is handed.

import { DEFAULT_SPACE, spaceOf } from './spaces.js'

const KEY = 'dash_last_page'

const store = (storage) => {
  if (storage) return storage
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

function readAll(storage) {
  try {
    const parsed = JSON.parse(store(storage)?.getItem(KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** Remember that this page, in this dashboard, is where the person is. */
export function rememberPage(spaceId, pageId, { storage } = {}) {
  if (!pageId) return
  try {
    const all = readAll(storage)
    all[spaceId || DEFAULT_SPACE] = pageId
    store(storage)?.setItem(KEY, JSON.stringify(all))
  } catch {
    // Not remembered: back goes to the dashboard's first page instead.
  }
}

/**
 * Where the admin panel's back arrow goes: the last page opened in this
 * dashboard if it is still one of its pages, otherwise the dashboard's own
 * link -- never the root, which is the chooser.
 */
export function backToDashboard(spaceId, pages = [], { storage } = {}) {
  const space = spaceId || DEFAULT_SPACE
  const last = readAll(storage)[space]
  const page = last && (pages || []).find((p) => p.id === last)
  if (page && spaceOf(page) === space) return `/d/${page.id}`
  return `/s/${space}`
}
