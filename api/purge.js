import { FieldPath } from 'firebase-admin/firestore'
import { adminAuth, adminDb, getAccess, requireUser } from './_lib/firebaseAdmin.js'
import { spacePurgePlan, userPurgePlan } from '../src/lib/purge.js'
import { DEFAULT_SPACE } from '../src/lib/spaces.js'

// ---------------------------------------------------------------------
// Deleting a dashboard or a person, completely
// ---------------------------------------------------------------------
// POST { kind: 'space' | 'user', id, preview?: true }
//
// Here rather than in the browser for three reasons, each on its own
// enough:
//
//   THE SIGN-IN ACCOUNT. Deleting a person means deleting their Firebase
//   Authentication account, which only the Admin SDK can do.
//
//   OTHER PEOPLE'S DOCUMENTS. A person's grants, their messages in other
//   people's inboxes, their remarks on shared notes -- the rules rightly
//   refuse a browser most of those, even an admin's.
//
//   ALL OR NOTHING, AS NEAR AS FIRESTORE ALLOWS. A plan run from a tab that
//   closes halfway leaves exactly the mess this exists to remove. Here it
//   runs to the end whatever the browser does.
//
// What goes is worked out by `spacePurgePlan` / `userPurgePlan` in
// src/lib/purge.js, which is pure and tested. This file only gathers the
// documents and carries the plan out.
//
// `preview` returns the counts without touching anything, so the
// confirmation an admin reads says what will actually be removed.

const BATCH = 400 // under Firestore's 500 writes per batch, with room.

/** Every document in a collection, as `{ id, ...data }`. */
async function all(collection) {
  const snap = await adminDb.collection(collection).get()
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/** Documents whose id starts with `${prefix}` -- a person's own. */
async function byIdPrefix(collection, prefix) {
  const snap = await adminDb
    .collection(collection)
    .where(FieldPath.documentId(), '>=', prefix)
    .where(FieldPath.documentId(), '<', `${prefix}`)
    .get()
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

async function where(collection, field, op, value) {
  const snap = await adminDb.collection(collection).where(field, op, value).get()
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/** One list from several, each document once. */
function unique(...lists) {
  const byId = new Map()
  for (const list of lists) for (const doc of list) byId.set(doc.id, doc)
  return [...byId.values()]
}

async function gatherSpace(spaceId) {
  const [spaces, pages, sources, access, prefs, users, messages, alerts] = await Promise.all([
    all('spaces'),
    all('dashboards'),
    all('dataSources'),
    all('access'),
    all('userPrefs'),
    all('users'),
    where('messages', 'space', '==', spaceId),
    all('alerts'),
  ])
  // Row notes of this dashboard's own spreadsheets only -- asked for by
  // scope range per spreadsheet rather than by reading every note there is.
  const owned = sources.filter((s) => (s.space || DEFAULT_SPACE) === spaceId)
  const notes = (
    await Promise.all(
      owned.map(async (s) => {
        const snap = await adminDb
          .collection('rowNotes')
          .where('scope', '>=', `${s.id}::`)
          .where('scope', '<', `${s.id}::`)
          .get()
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      })
    )
  ).flat()
  return { spaces, pages, sources, access, prefs, users, messages, notes, alerts }
}

async function gatherUser(uid) {
  const [access, prefs, sent, received, broadcasts, callsFrom, callsTo, notes, usage, alerts] = await Promise.all([
    byIdPrefix('access', `${uid}_`),
    byIdPrefix('userPrefs', `${uid}_`),
    where('messages', 'from', '==', uid),
    where('messages', 'to', 'array-contains', uid),
    // Broadcasts carry no recipients, so a person's replies to them and
    // the record that they read them can only be found by looking.
    where('messages', 'audience', '==', 'all'),
    where('calls', 'from', '==', uid),
    where('calls', 'to', '==', uid),
    // Remarks are maps inside a list, which no query can reach into. An
    // admin deleting a person is rare enough to afford reading them all.
    all('rowNotes'),
    byIdPrefix('usage', `${uid}_`),
    where('alerts', 'to', 'array-contains', uid),
  ])
  return {
    access,
    prefs,
    messages: unique(sent, received, broadcasts),
    calls: unique(callsFrom, callsTo),
    notes,
    usage,
    alerts,
  }
}

/** Carry a plan out, in batches. Updates first, so nothing points at a deleted document mid-run. */
async function run(plan) {
  const writes = [
    ...plan.updates.map(({ path, data }) => (batch) => batch.set(adminDb.doc(path), data, { merge: true })),
    ...[...new Set(plan.deletes)].map((path) => (batch) => batch.delete(adminDb.doc(path))),
  ]
  for (let i = 0; i < writes.length; i += BATCH) {
    const batch = adminDb.batch()
    for (const write of writes.slice(i, i + BATCH)) write(batch)
    await batch.commit()
  }
}

function fail(status, message) {
  const err = new Error(message)
  err.statusCode = status
  return err
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return res.status(405).json({ error: 'Method not allowed' })
    }
    const caller = await requireUser(req)
    const { isAdmin } = await getAccess(caller.uid, 'ANY')
    if (!isAdmin) throw fail(403, 'Only an admin can delete')

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const kind = String(body.kind || '')
    const id = String(body.id || '').trim()
    const preview = body.preview === true
    if (!id) throw fail(400, 'Nothing to delete was named')

    if (kind === 'space') {
      if (id === DEFAULT_SPACE) throw fail(400, 'The first dashboard cannot be deleted')
      const plan = spacePurgePlan(id, await gatherSpace(id))
      if (!preview) await run(plan)
      return res.status(200).json({ ok: true, preview, counts: plan.counts })
    }

    if (kind === 'user') {
      // Never yourself: the panel that would undo it is the one you would
      // be locked out of, and it is how an account ends up with no admin.
      if (id === caller.uid) throw fail(400, 'You cannot delete your own account from here')
      const plan = userPurgePlan(id, await gatherUser(id))
      if (!preview) {
        await run(plan)
        // Sessions first, so an open tab stops being able to refresh its
        // token; then the account itself. Already gone is not a failure --
        // somebody deleted in the Firebase console is still worth cleaning up.
        try {
          await adminAuth.revokeRefreshTokens(id)
          await adminAuth.deleteUser(id)
        } catch (e) {
          if (e?.code !== 'auth/user-not-found') throw e
        }
      }
      return res.status(200).json({ ok: true, preview, counts: plan.counts })
    }

    throw fail(400, 'Unknown kind of thing to delete')
  } catch (e) {
    return res.status(e.statusCode || 500).json({ error: e.message || 'Internal error' })
  }
}
