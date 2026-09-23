import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Database, Link2, Plus, RefreshCw, Save, Share2, Trash2 } from 'lucide-react'
import { useSpace } from '../../context/SpaceContext.jsx'
import { DEFAULT_SPACE, DEFAULT_SPACE_NAME, spaceOf } from '../../lib/spaces'
import { isBorrowedSource, withSpace, withoutSpace } from '../../lib/membership'
import { extractSheetId } from '../../lib/config'
import { fetchSpreadsheetTabs, syncSource } from '../../lib/sheetsApi'
import { emptySource } from '../../lib/workspace'
import { useAuth } from '../../context/AuthContext.jsx'
import { Btn, Field, SectionTabs, Select, TextInput, stableEqual } from './ui.jsx'
import ComputedColumns from './ComputedColumns.jsx'

/**
 * Connects any number of spreadsheets to the workspace.
 *
 * This replaces v2's "one spreadsheet per page". A source is connected ONCE
 * here and can then be used by as many dashboard pages as you like -- so the
 * sales sheet feeding four different pages is loaded, cached and permissioned
 * as one thing, not four.
 *
 * The tab list saved per source is still the security boundary: the API
 * refuses to read a tab that isn't ticked here, so an unticked tab can't be
 * reached even by crafting a request by hand.
 */
export default function DataSourcesPanel({ sources, pages, onSave, onDelete, onShare }) {
  const { spaces, spaceId } = useSpace()
  const nameOf = (id) => spaces.find((sp) => sp.id === id)?.name || (id === DEFAULT_SPACE ? DEFAULT_SPACE_NAME : id)
  const others = spaces.filter((sp) => sp.id !== spaceId)
  const { getIdToken } = useAuth()
  const [syncingAll, setSyncingAll] = useState(false)
  const [allReport, setAllReport] = useState(null)

  const syncable = sources.filter((s) => s.sheetId && (s.tabs || []).length > 0)

  /**
   * Refreshes every connected sheet.
   *
   * Sequential rather than parallel: each one is several Google API calls,
   * and firing a dozen spreadsheets at once is how you meet a rate limit.
   * One failing source is recorded and the rest continue.
   */
  async function syncAll() {
    setSyncingAll(true)
    setAllReport(null)
    const report = { ok: 0, failed: [] }
    try {
      const idToken = await getIdToken()
      for (const source of syncable) {
        try {
          await syncSource(idToken, source.id)
          report.ok += 1
        } catch (e) {
          report.failed.push(`${source.name}: ${e.message}`)
        }
      }
    } finally {
      setAllReport(report)
      setSyncingAll(false)
    }
  }

  /**
   * What is unsaved, and how to save it.
   *
   * Each card owns its own draft -- it has to, because a card is a form
   * and a form is edited in place -- so the panel cannot see the unsaved
   * work from up here. Instead every card reports itself: `{ dirty, save }`
   * against its id, replaced whenever either changes and removed when the
   * card goes.
   *
   * Held as STATE rather than a ref, because the button's own label counts
   * them; a ref would leave "Save 2 changes" on screen after both had been
   * saved.
   */
  const [pending, setPending] = useState({})

  const report = useCallback((id, entry) => {
    setPending((current) => {
      // An unchanged card is absent rather than present-and-false, so the
      // count is `Object.keys().length` and cannot drift.
      if (!entry?.dirty) {
        if (!current[id]) return current
        const next = { ...current }
        delete next[id]
        return next
      }
      return { ...current, [id]: entry }
    })
  }, [])

  const unsaved = Object.values(pending)

  /**
   * Saves every card that has something to save.
   *
   * Each card's own Save button is still there and still the one an admin
   * reaches for while they are inside a card. This is for the other way
   * round: three cards opened, tabs ticked in two of them, and the memory
   * of which two is the thing that fails. A card whose draft is not yet
   * saveable -- no sheet id, no tabs ticked -- reports itself as not
   * dirty, so this cannot write a half-filled source.
   */
  function saveAll() {
    for (const entry of unsaved) entry.save()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <Btn variant="accent" onClick={() => onSave(emptySource(`Spreadsheet ${sources.length + 1}`))}>
          <Plus size={13} /> Connect a spreadsheet
        </Btn>

        {/* Beside Sync all, and it says the COUNT -- an admin who has been
            through three cards wants to know there are two changes waiting,
            not merely that the button is available. Disabled when there is
            nothing, so it is also the answer to "did I save that?". */}
        <Btn
          variant="primary"
          onClick={saveAll}
          disabled={unsaved.length === 0}
          title={unsaved.length === 0 ? 'Nothing to save' : `Save ${unsaved.length} unsaved source${unsaved.length === 1 ? '' : 's'}`}
        >
          <Save size={12} />
          {unsaved.length === 0 ? 'All saved' : `Save ${unsaved.length} change${unsaved.length === 1 ? '' : 's'}`}
        </Btn>

        {syncable.length > 1 && (
          <Btn onClick={syncAll} disabled={syncingAll}>
            <RefreshCw size={12} className={syncingAll ? 'animate-spin' : ''} />
            {syncingAll ? 'Syncing…' : `Sync all ${syncable.length}`}
          </Btn>
        )}

        <p className="max-w-lg text-[11px] text-slate-400">
          Each spreadsheet is connected once and can then feed any number of pages. Remember to share the sheet with
          your service account’s email, exactly as you’d share it with a person.
        </p>
      </div>

      {allReport && (
        <p
          className={`rounded-lg px-2 py-1.5 text-[11px] ${
            allReport.failed.length ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          Synced {allReport.ok} of {syncable.length}.
          {allReport.failed.length > 0 && ` Failed — ${allReport.failed.join('; ')}`}
        </p>
      )}

      {sources.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
          No spreadsheets connected yet. Add the first one above.
        </p>
      )}

      <div className="space-y-3">
        {sources.map((source) => {
          const usedBy = pages.filter((p) => (p.sourceIds || []).includes(source.id))
          // Lent by another dashboard: shown, usable by this dashboard's
          // pages, but edited where it belongs. See `sourcesFor`.
          if (isBorrowedSource(source, spaceId)) {
            return (
              <BorrowedSource
                key={source.id}
                source={source}
                owner={nameOf(spaceOf(source))}
                usedBy={usedBy}
                onStop={() => {
                  const warn = usedBy.length
                    ? `${usedBy.length} page${usedBy.length === 1 ? '' : 's'} here read from “${source.name}” and will stop showing its data. `
                    : ''
                  if (!window.confirm(`${warn}Stop using “${source.name}” in this dashboard? It stays connected in ${nameOf(spaceOf(source))}.`)) return
                  onShare?.(source.id, withoutSpace(source.sharedWith, spaceId))
                }}
              />
            )
          }
          return (
            <div key={source.id} className="space-y-1">
              <SourceCard source={source} usedBy={usedBy} onSave={onSave} onDelete={onDelete} onReport={report} />
              {others.length > 0 && (
                <ShareRow
                  source={source}
                  others={others}
                  onToggle={(id, on) =>
                    onShare?.(source.id, on ? withSpace(source.sharedWith, id) : withoutSpace(source.sharedWith, id))
                  }
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** "3 minutes ago" — a sync time only needs to be roughly right. */
function agoText(iso) {
  if (!iso) return null
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return null
  const mins = Math.round((Date.now() - then) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function SourceCard({ source, usedBy, onSave, onDelete, onReport }) {
  const { getIdToken } = useAuth()
  const [draft, setDraft] = useState(source)
  const [available, setAvailable] = useState([])
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [syncReport, setSyncReport] = useState(null)
  // A handful of real rows per tab, from the last sync. Component state
  // only: this is for showing an admin what a formula produces, and rows
  // have no business being written into the workspace document.
  const [samples, setSamples] = useState({})
  // A source card is tall: a sheet id, forty tab checkboxes, the calculated
  // columns and a sync report. Three of them and the one you want is off the
  // bottom of the screen. Folded by default, and the closed row says enough
  // to pick the right one without opening any of them.
  //
  // Up here with the other hooks, not beside the early return it controls:
  // a hook below that return would be skipped whenever the card is folded,
  // which is the "rendered fewer hooks than expected" crash.
  const [open, setOpen] = useState(false)

  // Which part of the card is on screen. A connected source is nearly
  // always opened to change its tabs or its calculated columns, not to
  // re-paste a link nobody has touched since the day it was set up -- so
  // the section that opens is the one there is a reason to open.
  //
  // Same rule as `open` above: a hook, so it lives with the other hooks.
  const [part, setPart] = useState(() => ((source.tabs || []).length > 0 ? 'tabs' : 'connect'))

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const sheetId = extractSheetId(draft.sheetId)
  const dirty = !stableEqual({ ...draft, sheetId }, source)

  /**
   * Whether this card has work that can actually be written.
   *
   * Not the same question as `dirty`: a card being filled in for the first
   * time is dirty from the first keystroke and cannot be saved until it
   * has a spreadsheet and at least one tab. The card's own Save button has
   * always used this, and Save-all uses the identical test -- so a card
   * that looks unsaveable here is one Save-all leaves alone, rather than
   * writing a half-filled source nobody asked it to.
   */
  const saveable = dirty && Boolean(sheetId) && (draft.tabs || []).length > 0

  // Kept in a ref and refreshed every render, so the thing reported to
  // the panel below never has to change identity. Put in the effect's
  // dependencies instead, it would be a new function on every keystroke --
  // and `onSave` arrives from the admin page as a fresh arrow each time it
  // renders, so the effect would fire on renders that changed nothing here
  // at all.
  const commitRef = useRef(null)
  commitRef.current = () => {
    onSave({ ...draft, sheetId })
    setMessage({ type: 'ok', text: 'Saved.' })
  }

  const commit = useCallback(() => commitRef.current?.(), [])

  /**
   * Tells the panel what is waiting here, so its Save-all can reach it.
   *
   * A card owns its own draft -- it is a form, and a form is edited in
   * place -- so the only way the panel above can know is for the card to
   * say. It reports a BOOLEAN and a stable function, which is why this
   * fires when the card becomes saveable or stops being saveable and not
   * once per character typed.
   *
   * Withdrawn when the card unmounts, or a deleted source would leave a
   * save behind pointing at a document that has gone.
   */
  useEffect(() => {
    onReport?.(source.id, saveable ? { dirty: true, save: commit } : null)
  }, [onReport, source.id, saveable, commit])

  useEffect(() => () => onReport?.(source.id, null), [onReport, source.id])

  async function loadTabs() {
    if (!sheetId) {
      setMessage({ type: 'error', text: 'Paste a spreadsheet link or ID first.' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const idToken = await getIdToken()
      const result = await fetchSpreadsheetTabs(idToken, sheetId, source.id)
      setAvailable(result.tabs || [])
      setTitle(result.title || '')
      // Name the source after the spreadsheet the first time, so nobody has
      // to invent a name for something Google already named.
      if (result.title && /^Spreadsheet \d+$/.test(draft.name)) set({ name: result.title })
      if (!result.tabs?.length) setMessage({ type: 'error', text: 'That spreadsheet has no readable tabs.' })
    } catch (e) {
      setMessage({
        type: 'error',
        text: `${e.message} — make sure the sheet is shared with your service account's email.`,
      })
    } finally {
      setBusy(false)
    }
  }

  /**
   * Reads the saved tabs and refreshes their column lists.
   *
   * Deliberately reads what is SAVED, not the draft: syncing tabs you have
   * ticked but not saved would report columns for a configuration that isn't
   * stored anywhere. The button is disabled while there are unsaved changes
   * and says why.
   */
  async function sync() {
    setSyncing(true)
    setSyncReport(null)
    setMessage(null)
    try {
      const idToken = await getIdToken()
      const result = await syncSource(idToken, source.id)
      setSyncReport(result)
      setSamples(
        Object.fromEntries(Object.entries(result.tabs || {}).map(([tab, info]) => [tab, info.sample || []]))
      )
    } catch (e) {
      setMessage({ type: 'error', text: e.message })
    } finally {
      setSyncing(false)
    }
  }

  const shownTabs = available.length ? available : draft.tabs || []
  const selected = draft.tabs || []
  const computedCount = Object.values(source.computed || {}).reduce(
    (sum, list) => sum + (list || []).filter((c) => c?.name && c?.formula).length,
    0
  )
  const lastSynced = agoText(source.lastSyncedAt)
  const knownColumns = Object.keys(source.tabHeaders || {}).length
  const needsSync = selected.length > 0 && knownColumns < selected.length

  function toggleTab(name) {
    set({ tabs: selected.includes(name) ? selected.filter((t) => t !== name) : [...selected, name] })
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-slate-300 hover:bg-slate-50/60"
      >
        <ChevronRight size={14} className="shrink-0 text-slate-400" />
        <Database size={14} className="shrink-0 text-slate-400" />
        <span className="truncate font-medium text-ink">{source.name || 'Untitled spreadsheet'}</span>

        <span className="truncate text-[11px] text-slate-400">
          {selected.length} tab{selected.length === 1 ? '' : 's'}
          {computedCount > 0 && ` · ${computedCount} calculated`}
          {lastSynced ? ` · synced ${lastSynced}` : ' · never synced'}
        </span>

        {/* The two things that decide whether this card needs opening. */}
        {dirty && (
          <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">unsaved</span>
        )}
        {needsSync && !dirty && (
          <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">needs a sync</span>
        )}

        <span className="ml-auto shrink-0 text-[11px] text-slate-400">
          {usedBy.length === 0 ? 'unused' : `used by ${usedBy.length} page${usedBy.length === 1 ? '' : 's'}`}
        </span>
      </button>
    )
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <button
        onClick={() => setOpen(false)}
        className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-700"
      >
        <ChevronDown size={14} /> {source.name || 'Untitled spreadsheet'}
      </button>

      {/* Three sections as three buttons rather than three open forms.
          A source with forty tabs and a dozen calculated columns is a card
          taller than the screen, and everything below the fold may as well
          not exist. The marks say what each holds, so folding them away
          does not hide what is configured. */}
      <SectionTabs
        className="mb-2"
        active={part}
        onPick={setPart}
        sections={[
          { key: 'connect', label: 'Connection', hint: 'The name, the spreadsheet and the date format' },
          {
            key: 'tabs',
            label: 'Tabs',
            badge: selected.length,
            hint: 'Which sheets in it this workspace may read',
          },
          {
            key: 'computed',
            label: 'Calculated',
            badge: computedCount,
            hint: 'Columns worked out from the others',
          },
        ]}
      />

      {part === 'connect' && (
      <>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label="Name shown in pickers" className="w-56">
          <TextInput value={draft.name} onChange={(v) => set({ name: v })} placeholder="Premia Sales" />
        </Field>
        <Field label="Google Sheet link or ID" className="min-w-[260px] flex-1">
          <TextInput
            value={draft.sheetId}
            onChange={(v) => set({ sheetId: v })}
            placeholder="https://docs.google.com/spreadsheets/d/1F0HI0…/edit"
          />
        </Field>
        <Btn onClick={loadTabs} variant="accent" disabled={busy}>
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> Load tabs
        </Btn>

        <button
          onClick={() => {
            if (usedBy.length > 0) return
            // eslint-disable-next-line no-alert
            if (window.confirm(`Disconnect "${source.name}"? Its data stays in Google — only this connection is removed.`)) {
              onDelete(source.id)
            }
          }}
          disabled={usedBy.length > 0}
          title={
            usedBy.length > 0
              ? `In use by ${usedBy.map((p) => p.name).join(', ')} — remove it from those pages first`
              : 'Disconnect this spreadsheet'
          }
          className="rounded-lg p-2 text-slate-300 hover:bg-rose-50 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {title && (
        <p className="mb-2 flex items-center gap-1 text-xs text-emerald-600">
          <Check size={12} /> Connected to “{title}” · {available.length} tabs found
        </p>
      )}

      <Field
        label="Date format in this spreadsheet"
        className="w-64"
        hint="Only matters for ambiguous dates like 05/06/2024."
      >
        <Select
          value={draft.dateOrder || 'DMY'}
          onChange={(v) => set({ dateOrder: v })}
          options={[
            { value: 'DMY', label: 'Day / Month / Year (25/06/2024)' },
            { value: 'MDY', label: 'Month / Day / Year (06/25/2024)' },
          ]}
        />
      </Field>
      </>
      )}

      {/* Whatever went wrong stays on screen whichever section you are in:
          a message about a load that failed is not part of a section. */}
      {message && (
        <p className={`mb-2 text-xs ${message.type === 'error' ? 'text-rose-500' : 'text-slate-500'}`}>{message.text}</p>
      )}

      {part === 'tabs' && (
      <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
        <Database size={11} /> Tabs this workspace may read
        {selected.length > 0 && <span className="text-slate-400">({selected.length} selected)</span>}
      </p>

      {shownTabs.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
          No tabs yet — paste the sheet link above and click “Load tabs”.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3 lg:grid-cols-4">
          {shownTabs.map((name) => (
            <label
              key={name}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                selected.includes(name)
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <input type="checkbox" checked={selected.includes(name)} onChange={() => toggleTab(name)} />
              <span className="truncate" title={name}>
                {name}
              </span>
            </label>
          ))}
        </div>
      )}

      {available.length > 0 && (
        <div className="mt-2 flex gap-3 text-xs">
          <button className="text-indigo-600 underline" onClick={() => set({ tabs: available })}>
            Select all
          </button>
          <button className="text-slate-400 underline" onClick={() => set({ tabs: [] })}>
            Clear
          </button>
        </div>
      )}
      </div>
      )}

      {part === 'computed' && selected.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
          Pick some tabs first — a calculated column is worked out from the columns in one of them.
        </p>
      )}

      {part === 'computed' && selected.length > 0 && (
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-3">
          <ComputedColumns
            sourceId={source.id}
            tabs={selected}
            tabHeaders={source.tabHeaders || {}}
            computed={draft.computed || {}}
            sampleRows={samples}
            dateOrder={draft.dateOrder || 'DMY'}
            onChange={(next) => set({ computed: next })}
          />
        </div>
      )}

      {/* Save and Sync are not a section -- they act on the whole card, and
          an admin who has just changed a tab must not have to find their
          way back to a particular tab strip to save it. */}
      <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
        <div className="flex items-center gap-2 pb-1">
          <Btn variant="primary" disabled={!saveable} onClick={commit}>
            Save source
          </Btn>

          {/* Pulls the saved tabs and refreshes their column lists, so the
              widget pickers know what's in this sheet without anyone having
              to open a dashboard first. */}
          <Btn
            onClick={sync}
            disabled={syncing || dirty || !source.sheetId || (source.tabs || []).length === 0}
            title={
              dirty
                ? 'Save the source first — sync reads what is stored, not what is on screen'
                : 'Read the selected tabs and refresh their column lists'
            }
            className={needsSync && !dirty ? '!border-amber-300 !bg-amber-50 !text-amber-700' : ''}
          >
            <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Syncing…' : 'Sync data'}
          </Btn>

          {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
        </div>

        <p className="ml-auto pb-2 text-[11px] text-slate-400">
          {usedBy.length === 0 ? 'Not used by any page yet' : `Used by ${usedBy.map((p) => p.name).join(', ')}`}
        </p>
      </div>

      {/* --- Sync state ------------------------------------------------- */}
      {!dirty && needsSync && !syncReport && (
        <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700">
          {knownColumns === 0
            ? 'No columns known yet — hit Sync data so the widget and filter pickers can offer this sheet’s columns.'
            : `Columns known for ${knownColumns} of ${selected.length} tabs — Sync data to fetch the rest.`}
        </p>
      )}

      {syncReport && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <Check size={11} className="text-emerald-600" />
            Synced {Object.keys(syncReport.tabs).length} tab
            {Object.keys(syncReport.tabs).length === 1 ? '' : 's'}
          </p>
          <div className="grid grid-cols-1 gap-0.5 md:grid-cols-2 lg:grid-cols-3">
            {Object.entries(syncReport.tabs).map(([tab, info]) => (
              <p key={tab} className="truncate text-[10px]" title={info.error || undefined}>
                <span className="font-medium text-slate-600">{tab}</span>{' '}
                {info.error ? (
                  // A single bad tab is reported on its own line rather than
                  // failing the whole sync -- the other tabs are still fine.
                  <span className="text-rose-600">· {info.error}</span>
                ) : (
                  <span className="text-slate-400">
                    · {info.rows.toLocaleString('en-IN')} rows · {info.columns} cols
                  </span>
                )}
              </p>
            ))}
          </div>
        </div>
      )}

      {lastSynced && !syncReport && (
        <p className="mt-1.5 text-[10px] text-slate-400">Last synced {lastSynced}</p>
      )}
    </div>
  )
}

/**
 * Which other dashboards may use this connection.
 *
 * A dashboard's spreadsheets are its own until an admin says otherwise --
 * and saying otherwise LENDS the connection rather than copying it: one
 * sheet id, one tab list, one sync, and the owner stays the only place it
 * is edited. The server needs nothing new: it still reads only tabs ticked
 * on the source, for pages the person has been granted.
 */
function ShareRow({ source, others, onToggle }) {
  const shared = Array.isArray(source.sharedWith) ? source.sharedWith : []
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-slate-500">
      <Share2 size={11} className="text-slate-400" />
      <span>Also usable in</span>
      {others.map((sp) => {
        const on = shared.includes(sp.id)
        return (
          <button
            key={sp.id}
            onClick={() => onToggle(sp.id, !on)}
            aria-pressed={on}
            title={on ? `Stop sharing with ${sp.name || DEFAULT_SPACE_NAME}` : `Let ${sp.name || DEFAULT_SPACE_NAME} use this spreadsheet`}
            className={`rounded-full border px-2 py-0.5 transition-colors ${
              on ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            {on && <Check size={10} className="mr-0.5 inline" />}
            {sp.name || DEFAULT_SPACE_NAME}
          </button>
        )
      })}
      {shared.length === 0 && <span className="text-slate-300">— this dashboard only</span>}
    </div>
  )
}

/**
 * A connection another dashboard has lent this one.
 *
 * Not editable here: the tab list on a source is the security boundary for
 * every dashboard using it, and changing it from a borrower would change
 * it for the owner without the owner's panel ever showing the edit.
 */
function BorrowedSource({ source, owner, usedBy, onStop }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 px-3 py-2.5">
      <Link2 size={14} className="text-indigo-400" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{source.name || 'Spreadsheet'}</p>
        <p className="text-[11px] text-slate-500">
          Shared from <strong>{owner}</strong> · {(source.tabs || []).length} tab{(source.tabs || []).length === 1 ? '' : 's'}
          {usedBy.length > 0 && ` · used by ${usedBy.length} page${usedBy.length === 1 ? '' : 's'} here`}
          {' · '}edit it in {owner}
        </p>
      </div>
      <Btn onClick={onStop}>Stop using here</Btn>
    </div>
  )
}
