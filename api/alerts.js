import { adminDb, requireApproved } from './_lib/firebaseAdmin.js'
import { fetchManyTabs } from './_lib/googleSheets.js'
import { alertMessage, alertProblem, evaluateAlert, isDue, nextState } from '../src/lib/alerts.js'
import { applyComputed, computedFor } from '../src/lib/computed.js'

// ---------------------------------------------------------------------
// Checking threshold alerts
// ---------------------------------------------------------------------
// POST { action: 'check' }          -- any approved person. Checks every
//                                      alert that is due; see below.
// POST { action: 'test', alert }    -- admins. What an alert would say now,
//                                      without sending or recording anything.
// GET  with `Authorization: Bearer $CRON_SECRET`
//                                   -- a scheduled run (Vercel Cron), for
//                                      when nobody has the dashboard open.
//
// WHO CHECKS. There is no always-on server here, so every open dashboard
// asks every few minutes (src/hooks/useAlertPulse.js) and the answer is
// the same whoever asks: each alert says how often it wants looking at,
// and one that is not due is skipped. A scheduled run can be added on top
// so alerts still fire at night -- see the note at the bottom.
//
// ONCE, HOWEVER MANY ASK. Twenty open tabs asking at the same moment must
// not send twenty messages. An alert is CLAIMED in a transaction -- its
// `checkedAt` moved forward -- before it is checked, and a second caller
// finds it no longer due. The message and the new state are then written
// together.
//
// AGAINST THE WHOLE SHEET. An alert is about the business's numbers, not
// the rows whoever happened to ask may see; nothing about the asker shapes
// the answer, and nothing but "done" goes back to them.

// Per warm lambda: one sweep a minute at most, whoever asks.
const SWEEP_EVERY_MS = 60 * 1000
let lastSweep = 0

function problem(status, message) {
  const err = new Error(message)
  err.statusCode = status
  return err
}

/** The rows an alert watches, with the tab's calculated columns. */
async function rowsFor(ref, sourcesById) {
  const at = String(ref || '').indexOf('::')
  if (at < 0) throw problem(400, 'That tab is not connected')
  const sourceId = ref.slice(0, at)
  const tab = ref.slice(at + 2)
  let source = sourcesById.get(sourceId)
  if (source === undefined) {
    const snap = await adminDb.doc(`dataSources/${sourceId}`).get()
    source = snap.exists ? { id: snap.id, ...snap.data() } : null
    sourcesById.set(sourceId, source)
  }
  if (!source?.sheetId || !(source.tabs || []).includes(tab)) throw problem(400, 'That tab is not connected any more')
  const data = (await fetchManyTabs(source.sheetId, [tab]))[tab]
  if (data?.error) throw problem(502, data.error)
  return applyComputed(data?.rows || [], computedFor(source, tab), { headers: data?.headers || [] })
}

/** Claims one alert if it is due. Returns the claimed copy, or null. */
async function claim(id, now) {
  const ref = adminDb.doc(`alerts/${id}`)
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return null
    const alert = { id: snap.id, ...snap.data() }
    if (!isDue(alert, now.getTime())) return null
    tx.set(ref, { state: { ...(alert.state || {}), checkedAt: now.toISOString() } }, { merge: true })
    return alert
  })
}

/** Checks one claimed alert, records the result, sends if it tripped. */
async function checkOne(alert, sourcesById, now) {
  let result
  try {
    result = evaluateAlert(alert, await rowsFor(alert.ref, sourcesById), { now, timeZone: alert.timeZone || undefined })
  } catch (e) {
    result = { problem: e.message || 'Could not be checked', tripped: false }
  }
  const { fire, state } = nextState(alert.state, result, now)
  const batch = adminDb.batch()
  batch.set(adminDb.doc(`alerts/${alert.id}`), { state }, { merge: true })
  if (fire) batch.set(adminDb.collection('messages').doc(), alertMessage(alert, result, now))
  await batch.commit()
  return { id: alert.id, fired: fire, problem: result.problem || null }
}

/** Every due alert, each once. */
async function sweep(now = new Date()) {
  const snap = await adminDb.collection('alerts').where('enabled', '==', true).get()
  const due = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a) => isDue(a, now.getTime()))
  const sourcesById = new Map()
  const out = []
  // One at a time: a handful of alerts, each mostly waiting on a cached
  // sheet read, and a sheet read that fails for one must not fail the rest.
  for (const candidate of due) {
    try {
      const alert = await claim(candidate.id, now)
      if (alert) out.push(await checkOne(alert, sourcesById, now))
    } catch (e) {
      out.push({ id: candidate.id, fired: false, problem: e.message })
    }
  }
  return out
}

export default async function handler(req, res) {
  try {
    // A scheduled run. Vercel Cron sends the project's CRON_SECRET as a
    // bearer token; without the variable set, this door stays shut.
    if (req.method === 'GET') {
      const secret = process.env.CRON_SECRET
      if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
        return res.status(401).json({ error: 'Not allowed' })
      }
      lastSweep = Date.now()
      return res.status(200).json({ checked: await sweep() })
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST')
      return res.status(405).json({ error: 'Method not allowed' })
    }

    const { isAdmin } = await requireApproved(req)
    const body = req.body || {}

    if (body.action === 'test') {
      if (!isAdmin) return res.status(403).json({ error: 'Admins only' })
      const alert = body.alert || {}
      const issue = alertProblem(alert)
      if (issue) return res.status(200).json({ problem: issue })
      const rows = await rowsFor(alert.ref, new Map())
      const result = evaluateAlert(alert, rows, { now: new Date() })
      return res.status(200).json({
        value: result.value,
        previous: result.previous,
        changePct: result.changePct,
        tripped: result.tripped,
        text: result.text,
        rows: rows.length,
      })
    }

    if (body.action === 'check') {
      if (Date.now() - lastSweep < SWEEP_EVERY_MS) return res.status(200).json({ skipped: true })
      lastSweep = Date.now()
      const checked = await sweep()
      // Only counts go back: what an alert found is for the people it
      // names, and they get it as a message.
      return res.status(200).json({ checked: checked.length, fired: checked.filter((c) => c.fired).length })
    }

    return res.status(400).json({ error: 'Unknown action' })
  } catch (e) {
    return res.status(e.statusCode || 500).json({ error: e.message || 'Internal error' })
  }
}

// A scheduled run, so alerts fire with nobody online: set CRON_SECRET in
// the Vercel project, and add to vercel.json
//
//   "crons": [{ "path": "/api/alerts", "schedule": "*/15 * * * *" }]
//
// (The Hobby plan allows one run a day; Pro allows the schedule above.)
