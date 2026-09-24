// Talks to our own /api/sheets serverless function, which in turn talks to
// the Google Sheets API using a service account. The browser never calls
// Google directly and never needs a Sheets OAuth token -- it only sends a
// Firebase ID token, which proves who's asking so the server can check
// that person's permissions.

export class SheetsAuthError extends Error {
  constructor(msg) {
    super(msg)
    this.name = 'SheetsAuthError'
  }
}

async function apiFetch(idToken, url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  // The API route always responds with JSON when it actually runs. Anything
  // else means the serverless function never executed (e.g. running plain
  // `vite` locally, or a deployment/routing misconfiguration) -- catch that
  // with an actionable message instead of a cryptic JSON parse error.
  const contentType = res.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    const text = await res.text()
    let hint = `The server returned an unexpected response (status ${res.status}).`
    if (text.trim().startsWith('<')) {
      hint =
        "The /api backend isn't running -- the app's own HTML page came back instead of data. " +
        'Locally, run "npm run dev" rather than "npm run dev:frontend-only". ' +
        "If this is deployed, check that the Vercel deployment succeeded."
    } else if (/^\s*(import|export)\s/.test(text)) {
      hint =
        "The /api backend returned raw source instead of running it -- Vercel isn't executing it as a " +
        "serverless function. Check the project's Root Directory setting (it must contain package.json " +
        'and the /api folder) and confirm the latest deployment succeeded.'
    }
    throw new Error(hint)
  }

  const body = await res.json()
  if (res.status === 401) throw new SheetsAuthError('Your sign-in session has expired. Please sign in again.')
  if (res.status === 403) throw new SheetsAuthError(body.error || "You don't have access to this page.")
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`)
  return body
}

/**
 * Reads a dashboard page's data in one request.
 *
 * `refs` are qualified "<sourceId>::<tabName>" addresses (see lib/refs.js) --
 * a page may pull from several spreadsheets at once, and the server batches
 * per spreadsheet before replying. Pass none to read everything the page is
 * allowed. Returns { tabs: { [ref]: { headers, rows, error? } } }.
 */
export async function fetchPageData(idToken, pageId, refs, { asUser = null } = {}) {
  const params = new URLSearchParams({ page: pageId })
  if (refs?.length) params.set('refs', refs.join(','))
  // "View as": an admin asking for the rows this person would be sent.
  if (asUser) params.set('asUser', asUser)
  return apiFetch(idToken, `/api/sheets?${params.toString()}`)
}

/**
 * Reads an UNMIGRATED v2 page, whose config still lives under
 * `sheetConfigs/{PAGE}` and addresses data by bare tab name.
 */
export async function fetchLegacyPageData(idToken, page, tabs) {
  const params = new URLSearchParams({ page })
  if (tabs?.length) params.set('tabs', tabs.join(','))
  return apiFetch(idToken, `/api/sheets?${params.toString()}`)
}

/**
 * Admin-only: asks Google for the actual tab names inside a spreadsheet so
 * the admin panel can show a picker instead of a free-text box. Runs before
 * a data source has been saved, hence the raw sheetId.
 */
export async function fetchSpreadsheetTabs(idToken, sheetId, sourceId) {
  const params = new URLSearchParams({ action: 'listTabs' })
  if (sheetId) params.set('sheetId', sheetId)
  if (sourceId) params.set('sourceId', sourceId)
  return apiFetch(idToken, `/api/sheets?${params.toString()}`)
}

/**
 * Admin-only: reads every selected tab of one connected spreadsheet and
 * refreshes its stored column lists.
 *
 * Normally headers are written as a side effect of a dashboard loading. That
 * left a circle for a newly connected sheet -- no known columns until a page
 * used it, and no way to build that page without the columns. This is the
 * way out, called from the Data Sources panel.
 *
 * Returns { tabs: { [tab]: { rows, columns, error } }, syncedAt }.
 */
export async function syncSource(idToken, sourceId) {
  const params = new URLSearchParams({ action: 'syncSource', sourceId })
  return apiFetch(idToken, `/api/sheets?${params.toString()}`)
}

/**
 * Writes a single cell back to the spreadsheet, addressed by ref + column
 * NAME. The server re-checks that this user may edit this column on this
 * ref before touching Google.
 *
 * The column's position is deliberately not sent. The server finds the name
 * in the sheet's own header row, which is both the only way the permission
 * check can mean anything -- a request that chose the position could put an
 * allowed name over a forbidden column -- and the only way an edit stays
 * correct when somebody inserts a column in Google while this page is open.
 */
export async function updateCell(idToken, pageId, ref, rowNumber, columnName, value) {
  return apiFetch(idToken, '/api/sheets', {
    method: 'POST',
    body: JSON.stringify({ page: pageId, ref, row: rowNumber, column: columnName, value }),
  })
}

/**
 * Writes many cells of ONE column in a single request -- a fill drag, and
 * the cascade a clearing rule sets off.
 *
 * `cells` is [{ row, value }]. The column is named once, at the top, for
 * the same reason its position is never sent: it is what the server checks
 * the permission against, and a per-entry column would let one grant write
 * anywhere on the sheet.
 *
 * One request rather than one per cell is not only speed. Forty writes with
 * a reload between each is a table that flickers for half a minute, and a
 * failure at the twentieth leaves a span half filled with nothing on screen
 * to say where it stopped.
 */
export async function updateCells(idToken, pageId, ref, columnName, cells) {
  return apiFetch(idToken, '/api/sheets', {
    method: 'POST',
    body: JSON.stringify({ page: pageId, ref, column: columnName, cells }),
  })
}

// ---------------------------------------------------------------------
// Whole rows
// ---------------------------------------------------------------------
// One endpoint, one `op`, because both operations are the same request with
// a different verb and the same two permissions behind them (see
// lib/rowOps.js). Separate routes would be separate places to forget a
// check.
//
// Every destructive one sends `rows` as [{ row, fp }] -- the address AND
// the fingerprint the server itself handed out with that row. The browser
// never computes a fingerprint, only echoes one, so the two sides cannot
// drift on how a value is spelled. See lib/rowFingerprint.js for why a row
// number alone is not enough to delete by.

function rowOp(idToken, body) {
  return apiFetch(idToken, '/api/sheets', { method: 'POST', body: JSON.stringify(body) })
}

/**
 * Removes rows, for good. Refused entirely if any of them has moved.
 *
 * `widget` is an id, not a decision: the server looks the table up on the
 * stored page and reads its delete switch and its cap on how many rows
 * one press may take from there.
 */
export async function deleteRows(idToken, pageId, ref, rows, { widget = '' } = {}) {
  return rowOp(idToken, { op: 'delete', page: pageId, ref, rows, widget })
}

/**
 * Empties rows without removing them.
 *
 * `columns` is which of them to empty -- the ticks on the dialog. It is a
 * NARROWING and nothing else: the server still works out what this person
 * may empty from their column grants and the admin's required-field list,
 * both read out of stored config, and then keeps only the names that are
 * on both lists. Sending a column somebody may not write does not empty
 * it; leaving the list out empties everything they may, which is what a
 * clear did before the picker existed.
 */
export async function clearRows(idToken, pageId, ref, rows, { widget = '', columns = null } = {}) {
  return rowOp(idToken, {
    op: 'clear',
    page: pageId,
    ref,
    rows,
    widget,
    ...(Array.isArray(columns) ? { columns } : {}),
  })
}

/**
 * Sends rows to another tab, and on a move takes them off this one.
 *
 * Neither the values nor the MAPPING are sent. The values are read off the
 * source sheet and the column pairs off the stored widget, so a copy is a
 * statement about rows that exist, landing where an admin said they land.
 * `widget` is the only new thing the browser contributes and it is an id,
 * not a decision -- the server looks it up on the page and reads the route
 * back out of it.
 *
 * Both halves are authorised before either runs: a move whose delete is
 * refused after its append has landed would leave the rows on both tabs,
 * which is worse than either half failing on its own.
 */
export async function copyRowsTo(idToken, pageId, ref, target, rows, { move = false, widget = '' } = {}) {
  return rowOp(idToken, { op: move ? 'move' : 'copy', page: pageId, ref, target, rows, widget })
}

/**
 * Deletes a dashboard or a person COMPLETELY, on the server -- see
 * api/purge.js. `preview` returns what would go without touching anything.
 * Admins only; the server checks.
 */
export async function purge(idToken, kind, id, { preview = false } = {}) {
  return apiFetch(idToken, '/api/purge', {
    method: 'POST',
    body: JSON.stringify({ kind, id, preview }),
  })
}

/**
 * Asks the server to check every threshold alert that is due -- see
 * api/alerts.js. Any open dashboard may ask; the server decides what is due
 * and makes sure each alert is checked once however many ask.
 */
export async function checkAlerts(idToken) {
  return apiFetch(idToken, '/api/alerts', { method: 'POST', body: JSON.stringify({ action: 'check' }) })
}

/** What an alert would say right now, without sending anything. Admins only. */
export async function testAlert(idToken, alert) {
  return apiFetch(idToken, '/api/alerts', { method: 'POST', body: JSON.stringify({ action: 'test', alert }) })
}
