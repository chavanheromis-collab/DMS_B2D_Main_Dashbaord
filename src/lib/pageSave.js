import { doc, runTransaction, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { stripUndefined } from './firestoreSafe'
import { mergeById, mergeLayout, sameContent } from './listMerge'

// ---------------------------------------------------------------------
// Saving a page without overwriting a colleague
// ---------------------------------------------------------------------
// Every save of a page's widgets used to write the list it had in hand,
// whole. Two admins -- or one admin in two tabs -- saving the same page
// meant the second quietly threw away the first. These do the same save
// inside a TRANSACTION: read what the page holds now, and if it is not
// what this edit started from, merge (see lib/listMerge.js) before
// writing. If somebody else writes in between, Firestore retries the whole
// thing against the newer copy, so even two saves a second apart cannot
// cross.
//
// Returns what was written and which items both sides had changed.

/**
 * One list field of a page, merged against the LATEST copy this browser
 * holds, and written as an ordinary write.
 *
 * For the saves that happen while somebody works -- typing in a widget's
 * editor, dragging, restyling. NOT a transaction, and on purpose:
 *
 *   ORDER. Firestore sends one browser's plain writes in the order they
 *   were made. Transactions carry no such promise: a save started while an
 *   earlier one was still retrying could land first, and the earlier one
 *   -- holding OLDER text -- then won. That is how deleted characters came
 *   back into a field a moment after they were deleted.
 *
 *   SPEED. A plain write shows on screen at once; a transaction shows
 *   nothing until the server has answered, which is the lag of typing into
 *   something that saves itself.
 *
 * `theirs` is the list as the live listener has it now -- which already
 * includes this browser's own writes still on their way, so a person's
 * own edits never count as somebody else's. A colleague's change to
 * ANOTHER widget, delivered by the listener, is merged in rather than
 * written over.
 */
export async function writeListMerged(pageId, field, base, mine, theirs) {
  const merged = sameContent(theirs || [], base || [])
    ? { list: mine, conflicts: [] }
    : mergeById(base || [], mine, theirs || [])
  await setDoc(doc(db, 'dashboards', pageId), stripUndefined({ [field]: merged.list }), { merge: true })
  return merged
}

/**
 * One list field of a page -- `widgets`, `controls` -- merged against the
 * page as it is now, inside a transaction. For one deliberate save at a
 * time; see `writeListMerged` for why saves made while typing must not use
 * it. `base` is the list the new one was worked out from.
 */
export async function saveListMerged(pageId, field, base, mine) {
  const ref = doc(db, 'dashboards', pageId)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const theirs = (snap.exists() ? snap.data()[field] : null) || []
    const merged = sameContent(theirs, base || []) ? { list: mine, conflicts: [] } : mergeById(base || [], mine, theirs)
    tx.set(ref, stripUndefined({ [field]: merged.list }), { merge: true })
    return merged
  })
}

/**
 * A whole edited layout -- the admin panel's draft -- merged the same way.
 *
 * `readLayout(page)` turns the stored document into the same shape as the
 * draft, so the three being compared are like with like. `extra` is
 * written alongside, unmerged (the panel's clean-up of retired fields).
 */
export async function saveLayoutMerged(pageId, base, mine, readLayout, extra = {}) {
  const ref = doc(db, 'dashboards', pageId)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const theirs = readLayout(snap.exists() ? { id: pageId, ...snap.data() } : null)
    const merged = sameContent(theirs, base) ? { layout: mine, conflicts: {} } : mergeLayout(base, mine, theirs)
    tx.set(ref, stripUndefined({ ...merged.layout, ...extra }), { merge: true })
    return merged
  })
}
