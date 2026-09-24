import { useState } from 'react'
import { deleteField, doc, setDoc } from 'firebase/firestore'
import { Check, Filter, Link2, Plus, Trash2 } from 'lucide-react'
import { db } from '../../firebase'
import { stripUndefined } from '../../lib/firestoreSafe'
import { useSpace } from '../../context/SpaceContext.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { confirmAndPurge } from '../../lib/purgeClient'
import { DEFAULT_SPACE, DEFAULT_SPACE_NAME, emptySpace, shareLink, spaceContents } from '../../lib/spaces'
import { sharesAllFilters, withSpace, withoutSpace } from '../../lib/membership'
import SpaceIcon from '../../components/SpaceIcon.jsx'
import DraftInput from '../../components/DraftInput.jsx'
import { HOME_DOC } from '../../lib/homeEntrance'
import EntrancePanel from './EntrancePanel.jsx'

/**
 * The account's dashboards.
 *
 * A dashboard is not a folder of pages -- it is a whole one: its own pages,
 * its own sheet connections, its own entrance, its own look. See
 * lib/spaces.js.
 *
 * The first dashboard is not a stored document until somebody renames it,
 * which is what lets every account that predates this feature carry on
 * working without anything being migrated. Naming it writes the document
 * for the first time; everything already in it stays exactly where it is.
 */
export default function SpacesPanel({ pages, sources }) {
  const { spaces, spaceId, chooseSpace } = useSpace()
  const { getIdToken } = useAuth()
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState('')

  const copy = async (space) => {
    const link = shareLink(window.location.origin, space.id)
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      // A browser that refuses the clipboard (no permission, or not a
      // secure origin) still has to hand the link over somehow.
      window.prompt('Copy this link', link)
      return
    }
    setCopied(space.id)
    setTimeout(() => setCopied(''), 1600)
  }

  const save = async (space) => {
    setBusy(space.id)
    try {
      await setDoc(doc(db, 'spaces', space.id), stripUndefined(space), { merge: true })
    } finally {
      setBusy('')
    }
  }

  // Back to sharing named filters with every dashboard -- the field
  // DELETED, because absent is what "everything" means (see
  // `filterPagesFor`) and a merge that merely leaves it out keeps the list.
  const shareAllFilters = async (space) => {
    setBusy(space.id)
    try {
      await setDoc(doc(db, 'spaces', space.id), { ...stripUndefined(space), filtersFrom: deleteField() }, { merge: true })
    } finally {
      setBusy('')
    }
  }

  const add = async () => {
    const space = emptySpace('New dashboard', spaces.length)
    await save(space)
    chooseSpace(space.id)
  }

  // Completely -- the same flow as the tiles page, so the two ask the same
  // question in the same words. See lib/purge.js.
  const remove = async (space) => {
    setBusy(space.id)
    try {
      const gone = await confirmAndPurge({
        getIdToken,
        kind: 'space',
        id: space.id,
        name: space.name || DEFAULT_SPACE_NAME,
      })
      if (gone && spaceId === space.id) chooseSpace(DEFAULT_SPACE)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-ink">Dashboards</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Each one is a dashboard of its own — its own pages, spreadsheets, entrance, named filters and people.
          Nothing is shared between them unless you choose to: spreadsheets under Data Sources, named filters
          below, people by importing them in Users &amp; access.
        </p>
      </div>

      <ul className="space-y-1.5">
        {spaces.map((space) => {
          const held = spaceContents(space.id, pages, sources)
          const open = space.id === spaceId
          return (
            <li
              key={space.id}
              className={`rounded-lg border p-2 ${
                open ? 'border-indigo-300 bg-indigo-50/60' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center gap-2">
              {/* What the tile on the way in wears. An image beats the
                  emoji and the emoji beats the app's own mark -- see
                  `spaceMark`. Shown here as it will be drawn there, because
                  a URL box with no picture beside it is a field nobody can
                  tell they have got wrong. */}
              <SpaceIcon space={space} className="h-9 w-9 rounded-lg border border-slate-200" size={18} request={96} />
              <DraftInput
                value={space.icon || ''}
                format={(v) => v.slice(0, 2)}
                onCommit={(v) => save({ ...space, icon: v })}
                placeholder="🏠"
                className="w-10 shrink-0 rounded border border-slate-200 px-1 py-1 text-center text-sm"
                title="An emoji, so it can be picked out of the list at a glance. An icon image below wins over it."
              />
              <DraftInput
                value={space.name || ''}
                onCommit={(v) => save({ ...space, name: v })}
                placeholder="Dashboard name"
                className="min-w-0 flex-1 rounded border border-slate-200 px-2 py-1 text-sm"
              />
              <DraftInput
                value={space.iconUrl || ''}
                format={(v) => v.trim()}
                onCommit={(v) => save({ ...space, iconUrl: v })}
                placeholder="App icon image link — optional"
                className="min-w-0 flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                title="A square image, drawn as this dashboard's app icon on the way in. Blank uses the emoji."
              />
              <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                {held.pages} page{held.pages === 1 ? '' : 's'} · {held.sources} sheet
                {held.sources === 1 ? '' : 's'}
              </span>
              {busy === space.id && <span className="text-[10px] text-indigo-500">saving…</span>}

              {/* The dashboard's own link. A page link would land in the
                  right dashboard too -- see `spaceForPage` -- but it dies
                  when that page is renamed away or deleted. This one names
                  the dashboard and lands on whatever its first page is. */}
              <button
                onClick={() => copy(space)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  copied === space.id
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
                title={`Copy the link to ${space.name || 'this dashboard'} — it opens this dashboard and only its pages`}
              >
                <Link2 size={11} /> {copied === space.id ? 'Copied' : 'Link'}
              </button>

              {open ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white">
                  <Check size={11} /> Open
                </span>
              ) : (
                <button
                  onClick={() => chooseSpace(space.id)}
                  className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                >
                  Open
                </button>
              )}

              {/* The first one cannot be deleted: it is where everything
                  that predates dashboards lives, and there is no second
                  place for it to go. */}
              {space.id !== DEFAULT_SPACE && (
                <button
                  onClick={() => remove(space)}
                  className="shrink-0 rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                  title="Delete this dashboard"
                >
                  <Trash2 size={13} />
                </button>
              )}
              </div>

              <FilterSharing
                space={space}
                others={spaces.filter((sp) => sp.id !== space.id)}
                onPick={(id, on) =>
                  save({
                    ...space,
                    filtersFrom: on ? withSpace(space.filtersFrom, id) : withoutSpace(space.filtersFrom, id),
                  })
                }
                onKeepOwn={() => save({ ...space, filtersFrom: [] })}
                onShareAll={() => shareAllFilters(space)}
              />
            </li>
          )
        })}
      </ul>

      <button
        onClick={add}
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
      >
        <Plus size={13} /> Add dashboard
      </button>

      <p className="text-[11px] text-slate-400">
        <strong>Link</strong> copies a share link for that dashboard — anyone who opens it lands there and sees
        only its pages, even if they have access to several. It is not a way in on its own: they still see only
        the pages they have been granted.
      </p>

      <p className="text-[11px] text-slate-400">
        A new dashboard starts empty. Connect its spreadsheets under Data Sources, add its pages, and give it
        its own entrance — all of them apply to whichever dashboard is open here.
      </p>

      {/* The account's own way in, edited by the SAME form a dashboard's
          entrance is -- see EntrancePanel. It is not any dashboard's, so
          it sits under the list of them rather than inside one. */}
      <div className="mt-4 border-t border-slate-200 pt-4">
        <EntrancePanel docId={HOME_DOC} variant="home" />
      </div>
    </div>
  )
}

/**
 * Whose named filters this dashboard can use.
 *
 * A named filter is a condition set somebody gave a name on a widget, and
 * every picker lists them. Shared across dashboards, one team's
 * "Active West Region" turns up in another team's pickers, pointing at
 * tabs that dashboard may not even read.
 *
 * A dashboard made before this shares with all of them, because widgets
 * there may already rely on a filter defined elsewhere -- and a filter
 * that goes missing matches NOTHING, emptying the widget with no warning.
 * So the switch to "its own" is offered, never made for anybody.
 */
function FilterSharing({ space, others, onPick, onKeepOwn, onShareAll }) {
  const all = sharesAllFilters(space)
  const from = Array.isArray(space.filtersFrom) ? space.filtersFrom : []
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-11 text-[11px] text-slate-500">
      <Filter size={11} className="text-slate-400" />
      <span>Named filters:</span>
      {all ? (
        <>
          <span className="text-slate-400">shared with every dashboard</span>
          {others.length > 0 && (
            <button
              onClick={onKeepOwn}
              className="rounded-full border border-slate-200 bg-white px-2 py-0.5 hover:bg-slate-50"
              title="Only this dashboard's own named filters -- then pick any others to borrow"
            >
              Keep to this dashboard
            </button>
          )}
        </>
      ) : (
        <>
          <span className="text-slate-400">its own{others.length > 0 ? ', and borrowed from' : ''}</span>
          {others.map((sp) => {
            const on = from.includes(sp.id)
            return (
              <button
                key={sp.id}
                onClick={() => onPick(sp.id, !on)}
                aria-pressed={on}
                className={`rounded-full border px-2 py-0.5 transition-colors ${
                  on ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                {on && <Check size={10} className="mr-0.5 inline" />}
                {sp.name || DEFAULT_SPACE_NAME}
              </button>
            )
          })}
          {others.length > 0 && (
            <button onClick={onShareAll} className="ml-1 text-slate-400 underline hover:text-slate-600">
              share with all
            </button>
          )}
        </>
      )}
    </div>
  )
}
