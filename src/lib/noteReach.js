import { parseRef } from './refs.js'

// ---------------------------------------------------------------------
// Which row notes a person may read
// ---------------------------------------------------------------------
// A remark sits on a row of a TAB -- "called, wants the red one", on a
// customer's line -- and anybody approved could read every remark on every
// tab, including tabs of pages they have no access to at all. The rules
// could not do better on their own: they cannot walk from a note, to the
// pages that show its tab, to this person's grant on one of them.
//
// The server already makes exactly that decision. Every time somebody opens
// a page, api/sheets.js checks their grant and works out which tabs of that
// page they may read, before sending a single row. So it writes the answer
// down here, in `noteReach/{uid}`, and the rules check a note's tab against
// it. What somebody may READ in a remark is then what they may read in the
// sheet itself -- the one question, answered in one place.
//
// It stays live: notes are still a real-time listener; only the rule
// behind it changed.
//
//   PER PAGE, so opening one page never takes away what another granted,
//   and losing one page takes away only that page's tabs.
//
//   REVOKED IMMEDIATELY. The admin panel deletes the whole record when it
//   takes a page away from somebody; their next page load writes back only
//   what they can still open. A refused page load removes that page too.
//
// Pure: a record and a page's tabs in, the next record out -- or `null`
// when nothing would change, so the server writes only when it must.

export const NOTE_REACH = 'noteReach'

/**
 * The scopes one tab answers to: its ref, and its bare name.
 *
 * The bare name is for notes written before tabs were addressed by ref,
 * whose scope is just "MASTER". It is slightly wider than the ref -- two
 * spreadsheets can both have a MASTER -- and only ever reaches notes that
 * old, which no new note can be.
 */
export function scopesOf(ref) {
  const value = String(ref || '').trim()
  if (!value) return []
  const { tab } = parseRef(value)
  return tab && tab !== value ? [value, tab] : [value]
}

/** Every scope a record reaches, sorted, each once. */
export function reachScopes(byPage) {
  const out = new Set()
  for (const refs of Object.values(byPage || {})) {
    for (const ref of refs || []) for (const scope of scopesOf(ref)) out.add(scope)
  }
  return [...out].sort()
}

const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || [])

/**
 * The record with this page's tabs set to `refs`, or null if it already
 * says exactly that.
 */
export function withPageReach(record, pageId, refs) {
  if (!pageId) return null
  const wanted = [...new Set((refs || []).filter(Boolean).map(String))].sort()
  const byPage = { ...(record?.byPage || {}) }
  if (same(byPage[pageId], wanted) && same(record?.scopes, reachScopes(byPage))) return null
  if (wanted.length) byPage[pageId] = wanted
  else delete byPage[pageId]
  return { byPage, scopes: reachScopes(byPage) }
}

/** The record without this page, or null if it was not in it. */
export function withoutPageReach(record, pageId) {
  if (!pageId || !record?.byPage || !(pageId in record.byPage)) return null
  const byPage = { ...record.byPage }
  delete byPage[pageId]
  return { byPage, scopes: reachScopes(byPage) }
}
