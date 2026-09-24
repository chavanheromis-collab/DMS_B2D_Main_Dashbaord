import { requireUser, getAccess, adminDb } from './_lib/firebaseAdmin.js'
import { NOTE_REACH, withPageReach, withoutPageReach } from '../src/lib/noteReach.js'
import {
  appendRows,
  clearRows,
  deleteRows,
  fetchManyTabs,
  fetchSheetRows,
  listTabs,
  updateCell,
  updateCells,
} from './_lib/googleSheets.js'
import { valueIndexFor } from '../src/lib/columnValues.js'
import { accessFor, applyRowAccess, cleanRules, rowAccessDocId, rowPasses } from '../src/lib/rowAccess.js'
import { DEFAULT_SPACE, spaceOf } from '../src/lib/spaces.js'
import { staleRows } from '../src/lib/rowFingerprint.js'
import {
  canAdd,
  canDelete,
  clearPlan,
  creatableColumns,
  mapRow,
  pickedClearColumns,
  resolvePairs,
  routeFor,
  rowLimitOf,
} from '../src/lib/rowOps.js'

// ---------------------------------------------------------------------
// The one API route
// ---------------------------------------------------------------------
// v2: a "page" was PREMIA or HERO and owned exactly one spreadsheet.
// v3: a page is an admin-created dashboard that may pull from ANY number of
// spreadsheets, so data is addressed by a qualified REF:
//
//     "<sourceId>::<tabName>"
//
// The security rule is unchanged in spirit and still enforced here, not in
// the browser: a page may only read a ref whose source is on that page's
// own `sourceIds` list AND whose tab is on that source's own `tabs` list.
// A crafted request naming another page's spreadsheet is dropped, exactly as
// PREMIA could never read HERO's tabs before.

const REF_SEP = '::'

function parseRef(ref) {
  const s = String(ref ?? '')
  const at = s.indexOf(REF_SEP)
  if (at === -1) return { sourceId: '', tab: s }
  return { sourceId: s.slice(0, at), tab: s.slice(at + REF_SEP.length) }
}

const makeRef = (sourceId, tab) => `${sourceId}${REF_SEP}${tab}`

// --- Document loaders ---------------------------------------------------

async function getPage(pageId) {
  const snap = await adminDb.doc(`dashboards/${pageId}`).get()
  return snap.exists ? { id: snap.id, ...snap.data() } : null
}

async function getSources(sourceIds) {
  const ids = [...new Set((sourceIds || []).filter(Boolean))]
  if (ids.length === 0) return {}
  const snaps = await adminDb.getAll(...ids.map((id) => adminDb.doc(`dataSources/${id}`)))
  const out = {}
  snaps.forEach((snap) => {
    if (snap.exists) out[snap.id] = { id: snap.id, ...snap.data() }
  })
  return out
}

/**
 * v2 fallback. A workspace that hasn't been migrated yet still has its
 * config under `sheetConfigs/{PAGE}`; treating that document as a single
 * implicit source keeps the old two-page setup working unchanged while an
 * admin migrates at their own pace.
 */
async function getLegacyPage(pageName) {
  const snap = await adminDb.doc(`sheetConfigs/${pageName}`).get()
  if (!snap.exists) return null
  const data = snap.data()
  const tabs = data.tabs || (data.tabName ? [data.tabName] : [])
  return { legacy: true, id: pageName, sheetId: data.sheetId, tabs }
}

/**
 * Every ref this page is permitted to read: the cross-product of the page's
 * declared sources and each source's own permitted tabs.
 *
 * Computing it from stored config (rather than trusting the request) is what
 * makes ref scoping a real boundary instead of a UI convention.
 */
function allowedRefs(page, sources) {
  const allowed = new Set()
  for (const sourceId of page.sourceIds || []) {
    const source = sources[sourceId]
    if (!source) continue
    for (const tab of source.tabs || []) allowed.add(makeRef(sourceId, tab))
  }
  return allowed
}

/**
 * Reads a set of refs, batching per spreadsheet so a page drawing on three
 * sources costs three Google round-trips rather than one per tab. Each
 * source is fetched in parallel and a source that fails (deleted sheet,
 * revoked sharing) reports only its own refs as errored instead of blanking
 * the whole page.
 */
async function fetchRefs(refs, sources) {
  const bySource = new Map()
  for (const ref of refs) {
    const { sourceId, tab } = parseRef(ref)
    if (!bySource.has(sourceId)) bySource.set(sourceId, [])
    bySource.get(sourceId).push(tab)
  }

  const out = {}
  await Promise.all(
    Array.from(bySource.entries()).map(async ([sourceId, tabs]) => {
      const source = sources[sourceId]
      if (!source?.sheetId) {
        for (const tab of tabs) {
          out[makeRef(sourceId, tab)] = { headers: [], rows: [], error: 'That spreadsheet is no longer connected' }
        }
        return
      }
      try {
        const data = await fetchManyTabs(source.sheetId, tabs)
        for (const [tab, result] of Object.entries(data)) out[makeRef(sourceId, tab)] = result
      } catch (e) {
        for (const tab of tabs) out[makeRef(sourceId, tab)] = { headers: [], rows: [], error: e.message }
      }
    })
  )
  return out
}

/**
 * Keeps every source's header list current from the real sheet, so the
 * admin's column pickers show a column renamed in Google without anyone
 * retyping it. Fire-and-forget: a failed sync must never fail the read.
 */
function syncHeaders(data) {
  const bySource = new Map()
  for (const [ref, result] of Object.entries(data)) {
    if (!result?.headers?.length) continue
    const { sourceId, tab } = parseRef(ref)
    if (!sourceId) continue
    if (!bySource.has(sourceId)) bySource.set(sourceId, {})
    bySource.get(sourceId)[tab] = result.headers
  }
  for (const [sourceId, tabHeaders] of bySource.entries()) {
    adminDb.doc(`dataSources/${sourceId}`).set({ tabHeaders }, { merge: true }).catch(() => {})
  }
}

// --- Which row notes a person may read ------------------------------------
// Written here because this is where the question is already answered: a
// page's readable tabs, for this person, checked against their grant. The
// rules read it back to decide which notes they may see -- see
// src/lib/noteReach.js and firestore.rules.
//
// One read per page load, and a write only when the answer changed. Never
// allowed to fail a page load: a person who cannot see remarks for a moment
// is a smaller problem than one who cannot see their data.

async function rememberReach(uid, pageId, refs) {
  try {
    const ref = adminDb.doc(`${NOTE_REACH}/${uid}`)
    const snap = await ref.get()
    const next = withPageReach(snap.exists ? snap.data() : null, pageId, Array.from(refs || []))
    if (next) await ref.set({ ...next, updatedAt: new Date().toISOString() })
  } catch (e) {
    console.error('note reach not recorded:', e?.message || e)
  }
}

async function forgetReach(uid, pageId) {
  try {
    const ref = adminDb.doc(`${NOTE_REACH}/${uid}`)
    const snap = await ref.get()
    const next = snap.exists ? withoutPageReach(snap.data(), pageId) : null
    if (next) await ref.set({ ...next, updatedAt: new Date().toISOString() })
  } catch (e) {
    console.error('note reach not cleared:', e?.message || e)
  }
}

// --- Row access by who somebody is ------------------------------------------
// A dashboard's rules ("the Region attribute limits the Region column") and
// each person's own values, applied HERE, before a single row leaves -- see
// src/lib/rowAccess.js. Hiding rows in the browser would be a rule anybody
// could read round in the network tab.
//
// The rules are one small settings document per dashboard, kept for fifteen
// seconds per warm lambda: every page load reads them, and a change an
// admin makes is in force by the next refresh either way.

const RULES_TTL_MS = 15 * 1000
const rulesCache = new Map()

async function rowAccessRules(spaceId) {
  const id = rowAccessDocId(spaceId)
  const hit = rulesCache.get(id)
  if (hit && hit.expires > Date.now()) return hit.rules
  const snap = await adminDb.doc(`settings/${id}`).get()
  const rules = cleanRules(snap.exists ? snap.data()?.rules : [])
  rulesCache.set(id, { rules, expires: Date.now() + RULES_TTL_MS })
  return rules
}

/**
 * The fetched tabs, each narrowed to this person's rows. New objects
 * throughout: the fetch comes out of a cache shared by everybody on this
 * lambda, and narrowing it in place would hand the next caller one
 * person's slice of the sheet.
 */
function withRowAccess(data, rules, profile) {
  if (!rules.length) return data
  const out = {}
  for (const [ref, result] of Object.entries(data || {})) {
    if (!result?.rows) {
      out[ref] = result
      continue
    }
    const rows = applyRowAccess(result.rows, result.headers || [], rules, profile)
    out[ref] = rows === result.rows ? result : { ...result, rows }
  }
  return out
}

/**
 * Refuses a write aimed at a row this person cannot see. A row number is
 * all a write carries, and row numbers can be guessed; the page not
 * showing a row is not the same as the row being out of reach.
 *
 * `sheet` when the caller already read it fresh; otherwise the cached read,
 * which is the one the page was drawn from.
 */
async function guardRows(access, spaceId, sheetId, tab, rowNumbers, sheet = null) {
  if (access.isAdmin) return
  const rules = await rowAccessRules(spaceId)
  if (!rules.length) return
  const data = sheet || (await fetchSheetRows(sheetId, tab))
  const limit = accessFor(rules, access.profile, data.headers || [])
  if (!limit.limited) return
  const byNumber = new Map((data.rows || []).map((r) => [r._row, r]))
  for (const n of rowNumbers) {
    const row = byNumber.get(Number(n))
    if (!row || !rowPasses(row, limit)) throw forbid('That row is outside the rows you can see')
  }
}

// --- Handler ------------------------------------------------------------

export default async function handler(req, res) {
  try {
    const decoded = await requireUser(req)
    const uid = decoded.uid

    // AWAITED, not merely returned. `return somePromise` inside a `try`
    // finishes the try block synchronously: the promise is handed back and
    // its later rejection lands on whoever called this handler, NOT in the
    // catch below. Every refusal raised deeper in -- a 403 on a row
    // operation, the 409 that says the rows have moved, a bad request from
    // Google -- would then reach the browser as an unhandled crash rather
    // than as the sentence explaining it, and the client would report the
    // API as being down.
    if (req.method === 'GET') return await handleGet(req, res, uid)
    if (req.method === 'POST') return await handlePost(req, res, uid)

    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (e) {
    const status = e.statusCode || 500
    return res.status(status).json({ error: e.message || 'Internal error' })
  }
}

async function handleGet(req, res, uid) {
  const action = String(req.query.action || '')
  const pageId = String(req.query.page || req.query.sheet || '')

  // --- Admin-only: discover a spreadsheet's real tab names ---------------
  // Runs BEFORE a source is saved (that's the point of it), so it takes a
  // raw sheetId and is gated purely on the caller being an admin.
  if (action === 'listTabs') {
    const { isAdmin } = await getAccess(uid, pageId || 'ANY')
    if (!isAdmin) return res.status(403).json({ error: 'Admins only' })

    let sheetId = String(req.query.sheetId || '')
    if (!sheetId && req.query.sourceId) {
      const snap = await adminDb.doc(`dataSources/${String(req.query.sourceId)}`).get()
      sheetId = snap.exists ? snap.data().sheetId || '' : ''
    }
    if (!sheetId) return res.status(400).json({ error: 'No spreadsheet ID given' })
    return res.status(200).json(await listTabs(sheetId))
  }

  // --- Admin-only: pull one source's tabs and refresh its header lists ---
  //
  // Headers are normally written as a side effect of a dashboard loading,
  // which meant a freshly connected spreadsheet had no known columns until
  // someone opened a page that used it -- and you cannot build that page
  // without the columns. This breaks the circle: sync the source directly,
  // from the panel where you just added it.
  if (action === 'syncSource') {
    const { isAdmin } = await getAccess(uid, 'ANY')
    if (!isAdmin) return res.status(403).json({ error: 'Admins only' })

    const sourceId = String(req.query.sourceId || '')
    if (!sourceId) return res.status(400).json({ error: 'Missing "sourceId"' })

    const snap = await adminDb.doc(`dataSources/${sourceId}`).get()
    if (!snap.exists) return res.status(404).json({ error: 'That spreadsheet is not connected' })

    const source = snap.data()
    const tabs = (source.tabs || []).filter(Boolean)
    if (!source.sheetId) return res.status(400).json({ error: 'No spreadsheet ID saved for this source' })
    if (tabs.length === 0) return res.status(400).json({ error: 'No tabs are selected for this source' })

    const data = await fetchManyTabs(source.sheetId, tabs)

    const tabHeaders = {}
    // What is actually IN each column, so a condition can be PICKED rather
    // than typed from memory and spelled wrong. Collected here because the
    // rows are already in hand -- this costs no extra call to Google -- and
    // it lasts until the next sync, which is the right lifetime: it
    // describes the data as it was last read, and so does everything else.
    const tabValues = {}
    const summary = {}
    for (const [tab, result] of Object.entries(data)) {
      if (result?.headers?.length) tabHeaders[tab] = result.headers
      if (result?.rows?.length) {
        const index = valueIndexFor(result.rows, result.headers || [])
        if (Object.keys(index).length > 0) tabValues[tab] = index
      }
      summary[tab] = {
        rows: result?.rows?.length ?? 0,
        columns: result?.headers?.length ?? 0,
        error: result?.error || null,
        // A handful of real rows, so the calculated-column editor can show
        // what a formula actually produces instead of asking an admin to
        // save it, open a dashboard and look. The data is already in hand
        // here -- this costs no extra call to Google -- and it never
        // touches Firestore, so nothing is cached anywhere it shouldn't be.
        sample: (result?.rows || []).slice(0, 8),
      }
    }

    const syncedAt = new Date().toISOString()
    // Awaited, unlike the fire-and-forget sync on a normal read: the panel
    // reports success, so it must not claim a write that never landed.
    await adminDb
      .doc(`dataSources/${sourceId}`)
      .set({ tabHeaders, tabValues, lastSyncedAt: syncedAt }, { merge: true })

    return res.status(200).json({ tabs: summary, syncedAt })
  }

  if (!pageId) return res.status(400).json({ error: 'Missing "page" query param' })

  const access = await getAccess(uid, pageId)
  if (!access.canView) {
    // Refused here, so refused its remarks too -- whatever an earlier visit
    // recorded for this page goes with it.
    await forgetReach(uid, pageId)
    return res.status(403).json({ error: 'No access to this page' })
  }

  // "View as" -- an admin looking at the page through somebody else's eyes
  // (see src/lib/viewAs.js). Only an admin may ask; the answer is exactly
  // what that person would be sent: refused if they cannot open the page,
  // and narrowed by THEIR row access. Nothing is recorded on their behalf.
  const asUser = String(req.query.asUser || '').trim()
  let viewer = access
  if (asUser && asUser !== uid) {
    if (!access.isAdmin) return res.status(403).json({ error: 'Only an admin can view as somebody else' })
    viewer = await getAccess(asUser, pageId)
    if (!viewer.canView) return res.status(403).json({ error: 'That person cannot open this page' })
  }

  const page = await getPage(pageId)

  // --- v2 fallback: an unmigrated PREMIA / HERO page ---------------------
  if (!page) {
    const legacy = await getLegacyPage(pageId)
    if (!legacy?.sheetId) return res.status(200).json({ tabs: {}, notConfigured: true })

    const requested = splitList(req.query.tabs)
    const tabsToRead = requested.length ? requested.filter((t) => legacy.tabs.includes(t)) : legacy.tabs
    if (tabsToRead.length === 0) return res.status(200).json({ tabs: {} })

    // Admins reach every note by the rules themselves; nothing to record.
    const [data] = await Promise.all([
      fetchManyTabs(legacy.sheetId, tabsToRead),
      access.isAdmin ? null : rememberReach(uid, pageId, legacy.tabs),
    ])
    const tabHeaders = {}
    for (const [tab, result] of Object.entries(data)) {
      if (result?.headers?.length) tabHeaders[tab] = result.headers
    }
    if (Object.keys(tabHeaders).length) {
      adminDb.doc(`sheetConfigs/${pageId}`).set({ tabHeaders }, { merge: true }).catch(() => {})
    }
    const visible = viewer.isAdmin ? data : withRowAccess(data, await rowAccessRules(DEFAULT_SPACE), viewer.profile)
    res.setHeader('Cache-Control', 'private, max-age=10')
    return res.status(200).json({ tabs: visible, legacy: true })
  }

  const sources = await getSources(page.sourceIds)
  const allowed = allowedRefs(page, sources)
  if (allowed.size === 0) return res.status(200).json({ tabs: {}, notConfigured: true })

  // `?refs=a::MASTER,b::Quotations` reads a subset; omitting it reads every
  // ref the page is allowed. Either way the result is intersected with
  // `allowed`, so an unknown ref is dropped rather than fetched.
  const requested = splitList(req.query.refs)
  const refsToRead = requested.length ? requested.filter((r) => allowed.has(r)) : Array.from(allowed)

  if (refsToRead.length === 0) {
    return res.status(200).json({ tabs: {}, error: 'None of the requested tabs belong to this page' })
  }

  // Recorded alongside the fetch rather than after it, so it costs the page
  // load nothing -- and finished before the answer goes back, so the notes
  // listener the table opens next is already allowed. The WHOLE allowed set,
  // not just what this request read: a page asking for one tab at a time
  // must not lose the remarks on its others.
  const [data] = await Promise.all([
    fetchRefs(refsToRead, sources),
    access.isAdmin ? null : rememberReach(uid, pageId, allowed),
  ])
  syncHeaders(data)

  // PRIVATE, not `s-maxage`. This response is spreadsheet data chosen by
  // who is asking -- the access check above is per user -- and every caller
  // hits the same URL for the same page. A shared cache keyed on that URL
  // would hand one person's rows to somebody with no grant at all. The
  // browser may still keep its own copy for a few seconds, and the warm
  // lambda's own 15-second cache already collapses a burst of loads across
  // users into one Google call, which is where the saving actually came
  // from.
  // This person's rows only. After the header sync above, which describes
  // the sheet rather than anybody's share of it.
  const visible = viewer.isAdmin ? data : withRowAccess(data, await rowAccessRules(spaceOf(page)), viewer.profile)

  res.setHeader('Cache-Control', 'private, max-age=10')
  return res.status(200).json({ tabs: visible })
}

async function handlePost(req, res, uid) {
  const body = req.body || {}
  const pageId = body.page || body.sheet

  // Whole-row work is a different request with a different permission, so
  // it forks before any of the cell handling below. `op` is absent on every
  // request the browser sent before row operations existed, which is what
  // keeps this a pure addition rather than a change to the write path.
  if (body.op) return handleRowOp(req, res, uid, pageId, body)

  const { ref, tab, row, column, value } = body

  // A fill drag sends many rows of ONE column. One column, because the
  // permission below clears a column by name -- see updateCells for why
  // letting each entry name its own would make that grant meaningless.
  const cells = Array.isArray(body.cells) ? body.cells : null

  // `headers` is still accepted in the body and deliberately ignored: the
  // column is located in the sheet's own header row (see updateCell), so a
  // request cannot choose which column its permission applies to. Older
  // browsers still send it; there is nothing to break.
  if (!pageId || !column || (!row && !cells)) {
    return res.status(400).json({ error: 'Missing page, row or column in request body' })
  }
  if (cells && cells.length === 0) {
    return res.status(400).json({ error: 'Nothing to write' })
  }

  const access = await getAccess(uid, pageId)
  if (!access.canView) return res.status(403).json({ error: 'No access to this page' })

  const page = await getPage(pageId)

  // --- v2 fallback -------------------------------------------------------
  if (!page) {
    const legacy = await getLegacyPage(pageId)
    if (!legacy?.sheetId || !tab || !legacy.tabs.includes(tab)) {
      return res.status(400).json({ error: 'That tab is not configured for this page' })
    }
    const allowedLegacy = access.isAdmin || (access.editable?.[tab] || []).includes(column)
    if (!allowedLegacy) {
      return res.status(403).json({ error: `You are not allowed to edit "${column}" on the ${tab} tab` })
    }
    await guardRows(access, DEFAULT_SPACE, legacy.sheetId, tab, cells ? cells.map((c) => c?.row) : [row])
    return res
      .status(200)
      .json(
        cells
          ? await updateCells(legacy.sheetId, tab, column, cells)
          : await updateCell(legacy.sheetId, tab, row, column, value)
      )
  }

  const targetRef = ref || (tab && page.sourceIds?.length ? makeRef(page.sourceIds[0], tab) : '')
  if (!targetRef) return res.status(400).json({ error: 'Missing "ref" in request body' })

  const sources = await getSources(page.sourceIds)
  if (!allowedRefs(page, sources).has(targetRef)) {
    return res.status(400).json({ error: 'That tab is not configured for this page' })
  }

  // Edit rights are granted per REF, since one page now spans tabs from
  // different spreadsheets that may share a tab name. Admins edit anything;
  // every write is re-checked here, so the browser can never grant itself
  // permission by hiding the pencil or editing the request.
  const allowed = access.isAdmin || (access.editable?.[targetRef] || []).includes(column)
  if (!allowed) {
    const { tab: tabName } = parseRef(targetRef)
    return res.status(403).json({ error: `You are not allowed to edit "${column}" on the ${tabName} tab` })
  }

  const { sourceId, tab: tabName } = parseRef(targetRef)
  const source = sources[sourceId]
  if (!source?.sheetId) return res.status(400).json({ error: 'That spreadsheet is no longer connected' })

  // Only rows this person can see -- see `guardRows`.
  await guardRows(access, spaceOf(page), source.sheetId, tabName, cells ? cells.map((c) => c?.row) : [row])

  return res
    .status(200)
    .json(
      cells
        ? await updateCells(source.sheetId, tabName, column, cells)
        : await updateCell(source.sheetId, tabName, row, column, value)
    )
}

// ---------------------------------------------------------------------
// Whole-row operations
// ---------------------------------------------------------------------
// Deleting rows, and sending them to another tab. Both decompose into
// exactly two permissions -- ADD on the tab a row lands on, DELETE on the
// tab it leaves -- which is the point of modelling them that way (see
// src/lib/rowOps.js): a move cannot be granted by accident to somebody who
// was only meant to copy.
//
// Rows are never CREATED here. A record is entered where records are
// entered; a dashboard's business is what happens to it afterwards.
//
// Everything here re-derives its answer from stored config, exactly as the
// read path does. The browser's idea of what it may do decides which
// buttons it draws and nothing else.

/** The refs a page may touch at all, and this user's rights on one of them. */
async function rowOpContext(uid, pageId, refs) {
  const access = await getAccess(uid, pageId)
  if (!access.canView) {
    const err = new Error('No access to this page')
    err.statusCode = 403
    throw err
  }

  const page = await getPage(pageId)
  if (!page) {
    // Deliberately not offered on unmigrated v2 pages. Those address data
    // by bare tab name with no source behind it, and a delete is not the
    // operation to run through a compatibility path that cannot say which
    // spreadsheet it is pointing at.
    const err = new Error('Row operations need a migrated page')
    err.statusCode = 400
    throw err
  }

  const sources = await getSources(page.sourceIds)
  const allowed = allowedRefs(page, sources)
  for (const ref of refs) {
    if (!allowed.has(ref)) {
      const err = new Error('That tab is not configured for this page')
      err.statusCode = 400
      throw err
    }
  }

  return { access, page, sources }
}

/** The spreadsheet and tab behind a ref, or a 400 saying it has gone. */
function sheetFor(sources, ref) {
  const { sourceId, tab } = parseRef(ref)
  const source = sources[sourceId]
  if (!source?.sheetId) {
    const err = new Error('That spreadsheet is no longer connected')
    err.statusCode = 400
    throw err
  }
  return { sheetId: source.sheetId, tab }
}

const forbid = (message) => {
  const err = new Error(message)
  err.statusCode = 403
  return err
}

/**
 * Reads a tab fresh and refuses unless every row is still what was read.
 *
 * The whole set or none of it. Skipping the rows that moved and deleting
 * the rest is the outcome hardest to notice afterwards -- some of what was
 * ticked is gone, some is not, and nothing says which was which.
 */
async function verifyRows(sheetId, tab, wanted) {
  const sheet = await fetchSheetRows(sheetId, tab, { fresh: true })
  const stale = staleRows(wanted, sheet.rows)
  if (stale.length > 0) {
    const err = new Error(
      `${stale.length === 1 ? 'A row has' : `${stale.length} rows have`} changed in the sheet since this page ` +
        'was loaded. Refresh and try again.'
    )
    err.statusCode = 409
    throw err
  }
  return sheet
}

/**
 * The table a transfer was launched from, and the route it defines.
 *
 * Read from the STORED page, never from the request. The browser says
 * which widget it is looking at; everything about what that widget may do
 * -- whether it copies, whether it moves, where to, and which column
 * becomes which -- is read back out of the document an admin saved.
 *
 * That is the same rule the read path follows for refs, and it is what
 * makes the mapping an admin's decision rather than a suggestion: a
 * crafted request cannot name its own pairs any more than it can name its
 * own destination.
 */
function tableWidget(page, body, ref) {
  const widgetId = String(body.widget || '')
  const widget = (page.widgets || []).find((w) => w?.id === widgetId)

  if (!widget || widget.type !== 'table' || widget.tab !== ref) {
    const err = new Error('That table is not on this page')
    err.statusCode = 400
    throw err
  }
  return widget
}

function transferRoute(page, body, ref, target, move) {
  const widget = tableWidget(page, body, ref)

  if (!widget[move ? 'canMoveRows' : 'canCopyRows']) {
    throw forbid(`This table does not ${move ? 'move' : 'copy'} rows`)
  }

  const route = routeFor(widget, target)
  if (!(widget.copyTargets || []).some((entry) => (typeof entry === 'string' ? entry : entry?.ref) === target)) {
    const err = new Error('That tab is not a destination for this table')
    err.statusCode = 400
    throw err
  }
  return route
}

/**
 * The column names a request picked, as a list.
 *
 * An ARRAY, read as one -- never a comma-joined string. A header is
 * whatever somebody typed in Google, and "Amount, incl. GST" is a perfectly
 * ordinary thing to call a column; splitting on commas would turn one
 * column nobody may empty into two names that match nothing.
 *
 * Absent means "no choice made", which `pickedClearColumns` reads as the
 * whole plan.
 */
function columnsFrom(body) {
  return (Array.isArray(body?.columns) ? body.columns : [])
    .map((column) => String(column ?? '').trim())
    .filter(Boolean)
}

/** [{ row, fp }] out of a request body, validated. */
function rowRefsFrom(body) {
  const list = Array.isArray(body.rows) ? body.rows : []
  const out = []
  for (const entry of list) {
    const row = Number(entry?.row)
    if (!Number.isInteger(row) || row < 2) {
      const err = new Error('That row cannot be used')
      err.statusCode = 400
      throw err
    }
    out.push({ row, fp: String(entry?.fp || '') })
  }
  return out
}

/**
 * There is at least one row, and not more than this table allows.
 *
 * The cap is read off the stored widget like everything else here. A
 * browser that thinks it may send five hundred because somebody edited
 * the number in front of them is not the authority on what the saved
 * page says.
 */
function requireSome(rows, limit) {
  if (rows.length === 0) {
    const err = new Error('No rows were given')
    err.statusCode = 400
    throw err
  }
  if (rows.length > limit) {
    const err = new Error(`That is more than ${limit} rows in one go — the most this table allows`)
    err.statusCode = 400
    throw err
  }
}

async function handleRowOp(req, res, uid, pageId, body) {
  const op = String(body.op)
  const ref = String(body.ref || '')
  const target = String(body.target || '')

  if (!pageId || !ref) return res.status(400).json({ error: 'Missing page or ref' })

  const refs = op === 'copy' || op === 'move' ? [ref, target] : [ref]
  if ((op === 'copy' || op === 'move') && !target) {
    return res.status(400).json({ error: 'Missing the tab to send rows to' })
  }

  const { access, sources, page } = await rowOpContext(uid, pageId, refs.filter(Boolean))

  if (op === 'delete') return deleteOp(res, access, sources, page, ref, body)
  if (op === 'clear') return clearOp(res, access, sources, page, ref, body)
  if (op === 'copy' || op === 'move') {
    return copyOp(res, access, sources, page, ref, target, body, op === 'move')
  }

  return res.status(400).json({ error: `Unknown row operation "${op}"` })
}

/**
 * The columns a row landing on this ref may carry.
 *
 * The same grant that governs editing that column afterwards. A copy that
 * could land a column its author could not then correct would be a way
 * round the column grants rather than a feature.
 */
function writableColumns(access, ref, headers) {
  return creatableColumns(headers, access.editable?.[ref] || [], access.isAdmin)
}

/**
 * Removes rows, for good.
 *
 * The table is identified for the same two reasons every other operation
 * identifies it: its cap on how many rows one press may take, and the
 * admin's switch. A grant is per TAB, so without the switch a delete
 * could be aimed at a table whose admin deliberately did not offer one --
 * the check every other row operation makes, and the one this was missing
 * while it had no reason to look the widget up.
 */
async function deleteOp(res, access, sources, page, ref, body) {
  if (!canDelete(access, ref, access.isAdmin)) throw forbid('You are not allowed to delete rows from this tab')

  const widget = tableWidget(page, body, ref)
  if (!widget.canDeleteRows) throw forbid('This table does not delete rows')

  const { sheetId, tab } = sheetFor(sources, ref)
  const wanted = rowRefsFrom(body)
  requireSome(wanted, rowLimitOf(widget))

  const sheet = await verifyRows(sheetId, tab, wanted)
  await guardRows(access, spaceOf(page), sheetId, tab, wanted.map((w) => w.row), sheet)
  return res.status(200).json(await deleteRows(sheetId, tab, wanted.map((w) => w.row)))
}

/**
 * Empties rows in place, leaving them where they are.
 *
 * Governed by the COLUMN grants and by nothing else, which is the whole
 * shape of this operation: emptying a cell is writing '' into it, so
 * whoever may type in Status may blank Status, and doing forty rows at
 * once is a change of scale rather than of permission. There is no "may
 * clear" right to hold, and inventing one would let an admin grant the
 * blanking of a column its holder cannot write.
 *
 * What that leaves the server to check is everything the browser must not
 * be trusted with, all of it re-derived from stored config:
 *
 *   THE TABLE OFFERS IT. Read off the saved widget -- the same rule a
 *   transfer follows, so a crafted request cannot switch an operation on
 *   for a table whose admin left it off.
 *
 *   THE COLUMNS. This person's grants on this ref, intersected with the
 *   sheet's real header row, minus whatever the admin marked as fields a
 *   record must always have. That last exclusion is what separates a clear
 *   from a delete: a cleared row is still a row, and one that has lost the
 *   field identifying it is worse than one that is gone -- it still looks
 *   like a record. The detail form refuses to empty those one at a time;
 *   two hundred at once cannot be the way round it.
 *
 *   WHICH OF THEM, if the request says. A clear used to take every column
 *   the person could write, which on an admin's table is the whole row --
 *   so "empty the two follow-up fields on these eleven rows" was not a
 *   thing anybody could ask for. The dialog now picks, and the picked list
 *   is INTERSECTED with the set above rather than believed: it can only
 *   ever empty fewer columns than the grants already allowed, never one
 *   more. See `pickedClearColumns`.
 *
 *   THE ROWS ARE STILL THE ROWS. Same fingerprint check as a delete, and
 *   the same all-or-nothing refusal. Clearing is not undoable either, and
 *   clearing the wrong rows is exactly as bad as deleting the right
 *   number of wrong ones.
 */
async function clearOp(res, access, sources, page, ref, body) {
  const widget = tableWidget(page, body, ref)
  if (!widget.canClearRows) throw forbid('This table does not clear rows')
  if (!widget.editable) throw forbid('Nothing on this table can be edited')

  const { sheetId, tab } = sheetFor(sources, ref)
  const wanted = rowRefsFrom(body)
  requireSome(wanted, rowLimitOf(widget))

  const sheet = await verifyRows(sheetId, tab, wanted)
  await guardRows(access, spaceOf(page), sheetId, tab, wanted.map((w) => w.row), sheet)
  const plan = clearPlan(widget, sheet.headers, {
    editable: access.editable?.[ref] || [],
    isAdmin: access.isAdmin,
  })
  if (plan.clear.length === 0) throw forbid('None of these columns can be emptied')

  // What the browser asked for, INTERSECTED with what the plan allows --
  // see `pickedClearColumns`. The request can only ever empty fewer
  // columns than the stored config already permits, never more, so the
  // picker on the dialog is a narrowing and not a new way in.
  const clear = pickedClearColumns(plan, columnsFrom(body))
  if (clear.length === 0) throw forbid('None of those columns can be emptied')

  return res.status(200).json(await clearRows(sheetId, tab, wanted.map((w) => w.row), clear))
}

/**
 * Sends rows to another tab, and on a move takes them off this one.
 *
 * Both halves are checked BEFORE either runs. A move whose delete is
 * refused after its append has landed leaves the rows duplicated across two
 * tabs, which is worse than either half failing on its own -- and is not
 * something the person who pressed the button can see, because the tab they
 * are looking at still shows what it showed.
 *
 * The values are read from the SOURCE SHEET rather than from the request:
 * a copy is a statement about rows that exist, so letting the browser
 * supply the contents would make it a create wearing a name that stops
 * anybody reviewing it -- and would let a reader land values on the target
 * that they could never have typed there.
 *
 * The MAPPING is read from the stored widget, not from the request. Where
 * a value lands is an admin's decision about the sheet, and one a reader
 * must not be able to re-point on the way past -- otherwise "what is in
 * the Booking Ref column" stops having one answer and the person
 * reconciling the month cannot tell a typo from a re-mapping.
 *
 * Both ends are then resolved against the real header rows, so a pair
 * naming a column somebody has since deleted in Google is dropped rather
 * than writing into nowhere. An empty mapping falls back to matching by
 * name, which is what this did before routes existed.
 *
 * The column grants are checked on top of all of it: a route may not land
 * a value in a column this person could not type into on the target.
 */
async function copyOp(res, access, sources, page, ref, target, body, move) {
  if (!canAdd(access, target, access.isAdmin)) throw forbid('You are not allowed to add rows to that tab')
  if (move && !canDelete(access, ref, access.isAdmin)) {
    throw forbid('You are not allowed to remove rows from this tab, so they can only be copied')
  }
  if (ref === target) {
    const err = new Error('Those are the same tab — use Duplicate')
    err.statusCode = 400
    throw err
  }

  const from = sheetFor(sources, ref)
  const to = sheetFor(sources, target)
  const wanted = rowRefsFrom(body)
  // The cap belongs to the table the rows are LEAVING -- that is the one
  // whose admin is looking at a select-all over their own rows. The route
  // is read out of the same widget a line later.
  requireSome(wanted, rowLimitOf(tableWidget(page, body, ref)))

  const sheet = await verifyRows(from.sheetId, from.tab, wanted)
  await guardRows(access, spaceOf(page), from.sheetId, from.tab, wanted.map((w) => w.row), sheet)
  const byNumber = new Map(sheet.rows.map((r) => [r._row, r]))

  // Resolved against the grants on the TARGET, which is where the values
  // are about to live and so whose column grants govern them. The pairs are
  // narrowed to allowed destinations FIRST, so a pair aimed at a column
  // this person may not write is dropped rather than the whole request
  // refused -- the same choice `scrubRow` made, and for the same reason:
  // the record is still worth having and what is missing is visible in the
  // column it is missing from.
  const targetSheet = await fetchSheetRows(to.sheetId, to.tab, { fresh: true })
  const allowed = new Set(writableColumns(access, target, targetSheet.headers))
  const route = transferRoute(page, body, ref, target, move)
  const { pairs } = resolvePairs(route.pairs, sheet.headers, targetSheet.headers)
  const permitted = pairs.filter((p) => allowed.has(p.to))
  if (permitted.length === 0) {
    throw forbid('None of those columns can be written on that tab')
  }

  const rows = wanted.map(({ row }) => mapRow(byNumber.get(row), permitted))

  const added = await appendRows(to.sheetId, to.tab, rows)
  if (!move) return res.status(200).json({ ...added, moved: false })

  // Re-verified rather than trusted: the append is a round trip, and the
  // rows about to be deleted have to be the rows that were just read.
  await verifyRows(from.sheetId, from.tab, wanted)
  const removed = await deleteRows(from.sheetId, from.tab, wanted.map((w) => w.row))
  return res.status(200).json({ ...added, ...removed, moved: true })
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}
