import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore'
import {
  ArrowUpDown,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Filter,
  Inbox,
  LayoutGrid,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { db } from '../../firebase'
import { accessId, groupPages, navLabelFor } from '../../lib/workspace'
import { DEFAULT_SPACE_NAME, pagesBySpace, spaceOf } from '../../lib/spaces'
import {
  PEOPLE_DOC,
  backfillPlan,
  belongsTo,
  grantedSpaces,
  importCandidates,
  isAccountAdmin,
  memberSpaces,
  withSpace,
  withoutSpace,
} from '../../lib/membership'
import { usePeopleSettings } from '../../hooks/useWorkspace'
import { NOTE_REACH } from '../../lib/noteReach'
import { confirmAndPurge, confirmAndPurgeMany } from '../../lib/purgeClient'
import { useSpace } from '../../context/SpaceContext.jsx'
import { DEFAULT_SCOPE, SCOPE_TOKENS, describeScope } from '../../lib/userScope'
import { collectTabRefs } from '../../lib/refs'
import { canReceiveMessages, canSendMessages } from '../../lib/messages'
import { avatarSpec } from '../../lib/avatar'
import { useAuth } from '../../context/AuthContext.jsx'
import ConditionBuilder from './ConditionBuilder.jsx'
import { stripUndefined } from '../../lib/firestoreSafe'
import { Btn, Select, TextInput, Toggle, stableEqual, useWorkspaceCtx } from './ui.jsx'
import { ROW_OP_GRANTS, ROW_OP_SWITCHES } from '../../lib/rowOps'
import {
  copiedLabel,
  copyAccess,
  copiedAccess,
  pasteInto,
  pasteNote,
} from '../../lib/accessClipboard'
import { inGroupFilter, sectionsByGroup } from '../../lib/userGroups'
import { useUserGroups } from '../../hooks/useUserGroups'
import { GroupChips, GroupDot, GroupStrip, GroupsManager } from './UserGroups.jsx'

/**
 * Who can see what, across every page in the workspace.
 *
 * Access is granted per PAGE, then narrowed three ways:
 *   - hiddenWidgets: specific widgets on that page this user shouldn't see
 *   - editable:      { [ref]: [columns] } -- inline-edit rights
 *   - downloadable:  { [ref]: [columns] } -- row download rights
 *   - rowOps:        { [ref]: ['add'|'delete'] } -- WHOLE-row rights
 *
 * All three are keyed by REF ("<sourceId>::MASTER") rather than a bare tab
 * name, because a page can now span several spreadsheets and two of them
 * very often both have a MASTER.
 *
 * Widget visibility is a DENY list, so a widget an admin adds next week is
 * visible to everyone who can see the page rather than invisible until each
 * user is re-granted one by one.
 */
/**
 * A switch the size of an icon.
 *
 * A column of forty rows cannot afford a labelled checkbox each. The state
 * is carried by colour AND by a slash through the icon when it is off, so
 * it does not rely on colour alone -- and the words live in the tooltip and
 * the aria-label, where a screen reader and a hesitating admin both find
 * them.
 */
function IconToggle({ on, onChange, label, title, icon: Icon }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={`${title} — ${on ? 'on' : 'off'}`}
      onClick={() => onChange(!on)}
      className={`relative flex h-6 w-6 items-center justify-center rounded-md border transition-colors ${
        on
          ? 'border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
          : 'border-slate-200 bg-white text-slate-300 hover:bg-slate-50'
      }`}
    >
      <Icon size={12} />
      {!on && <span aria-hidden className="absolute h-4 w-px rotate-45 bg-slate-300" />}
    </button>
  )
}

/** A user with no status yet has not been looked at, which is pending. */
const statusOf = (u) => u?.status || 'pending'

/** Tooltips list one page per line. */
const SCOPE_SEPARATOR = String.fromCharCode(10)

const STATUS_TABS = [
  { value: 'all', label: 'All', on: 'border-slate-300 bg-slate-100 text-slate-700' },
  { value: 'pending', label: 'Pending', on: 'border-amber-300 bg-amber-50 text-amber-700' },
  { value: 'active', label: 'Active', on: 'border-emerald-300 bg-emerald-50 text-emerald-700' },
  { value: 'removed', label: 'Removed', on: 'border-rose-300 bg-rose-50 text-rose-700' },
]

export default function UsersPanel({ pages: spacePages = [], allPages = spacePages, tabHeaders, labelFor = (t) => t }) {
  const { user: me, getIdToken } = useAuth()
  // Every dashboard on the account, and the one being administered.
  const { spaces, spaceId } = useSpace()
  // --- two views of the same people ---------------------------------------
  // THIS DASHBOARD: its members, and only its pages. The ordinary job --
  // "who is in Sales, and what can they open" -- without scrolling past
  // every other team.
  //
  // ALL PEOPLE: the account's one directory. Approving sign-ups, making
  // somebody an account admin, and a person's rights across every
  // dashboard at once. Exactly what this panel showed before.
  //
  // Everything below that works over `pages` -- grant all, copy
  // permissions, the counts, the page cards -- follows the view, so in a
  // dashboard it can only ever touch that dashboard's pages.
  const [view, setView] = useState('space')
  const pages = view === 'space' ? spacePages : allPages
  const spaceName = spaces.find((sp) => sp.id === spaceId)?.name || DEFAULT_SPACE_NAME
  const { perDashboard, loaded: peopleLoaded } = usePeopleSettings()
  const [importing, setImporting] = useState(false)
  const [accessLoaded, setAccessLoaded] = useState(false)
  const [users, setUsers] = useState([])
  // Who a bulk action applies to. Twelve people joining in the same week is
  // the normal shape of this job, and doing them one at a time is how the
  // twelfth gets a different answer from the first.
  const [picked, setPicked] = useState([])
  const [accessMap, setAccessMap] = useState({})
  const [accessError, setAccessError] = useState(null)
  // The permission clipboard lives in a module, so that a copy survives
  // collapsing one page's card and opening another's -- which is the
  // whole job. React does not watch module state, though, so the label
  // is mirrored here: without it, pressing Copy on one card would leave
  // every OTHER card's Paste greyed out until something unrelated
  // re-rendered it. Seeded from the clipboard so a copy also survives
  // leaving this panel and coming back.
  const [clipLabel, setClipLabel] = useState(copiedLabel)
  const [expanded, setExpanded] = useState(null)
  // Which page's detail is open, inside the open user. Twelve pages drawn
  // as twelve full cards is a wall nobody reads; one line each, and the one
  // being worked on opened.
  const [openPage, setOpenPage] = useState(null)
  // Which sidebar sections are folded away, keyed by user AND group: two
  // people's lists would otherwise share one set of folds, and opening a
  // section on one row would open it on every other.
  //
  // CLOSED is what is remembered, not open. A section nobody has touched is
  // therefore open, so a page can never be hidden by a default -- and the
  // one thing this panel must never do is make an access setting invisible
  // to the person looking for it.
  const [shutGroups, setShutGroups] = useState([])
  // Which page cards are holding unsaved work, so a folded section can say
  // so on its heading. Reported UP by the cards rather than worked out
  // here, because "unsaved" is the difference between what a card is
  // showing and what is stored, and only the card knows what it is showing.
  const [unsavedCards, setUnsavedCards] = useState([])
  const markUnsaved = (uid, pageId, isDirty) =>
    setUnsavedCards((all) => {
      const key = `${uid}:${pageId}`
      const had = all.includes(key)
      if (isDirty === had) return all
      return isDirty ? [...all, key] : all.filter((k) => k !== key)
    })
  const groupKey = (uid, group) => `${uid}:${group}`
  const toggleGroup = (uid, group) =>
    setShutGroups((all) =>
      all.includes(groupKey(uid, group))
        ? all.filter((k) => k !== groupKey(uid, group))
        : [...all, groupKey(uid, group)]
    )
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  // Groups: which one the list is narrowed to ('' everyone, 'none' the
  // ungrouped), whether it is cut into a section per group, and the
  // manager dialog -- open on a group, or seeded with people to put in one.
  const [groupFilter, setGroupFilter] = useState('')
  const [sectioned, setSectioned] = useState(false)
  const [managing, setManaging] = useState(null)

  useEffect(
    () => onSnapshot(collection(db, 'users'), (snap) => setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))),
    []
  )

  // ONE listener over the whole `access` collection.
  //
  // This used to subscribe per (user, page), which is a listener for every
  // cell of the grid: forty people and fifteen pages is six hundred live
  // subscriptions, six hundred separate `setAccessMap` calls on open, and
  // the whole lot torn down and rebuilt every time anybody's user document
  // changed -- because `users` is a new array on each snapshot.
  //
  // The dashboard still reads these one document at a time, and must: a
  // non-admin has no right to list them (see firestore.rules). An admin
  // does, explicitly, and this panel is admin-only.
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'access'),
        (snap) => {
          const next = {}
          snap.docs.forEach((d) => {
            next[d.id] = d.data()
          })
          // Replaced wholesale rather than merged, so a grant deleted
          // somewhere else stops showing here instead of lingering as a row
          // nothing will ever clear.
          setAccessMap(next)
          setAccessError(null)
          setAccessLoaded(true)
        },
        // Said out loud. Failing quietly here draws every person on the
        // page as having no access to anything -- which is a screen an
        // admin would act on, and act on wrongly.
        (e) => setAccessError(e?.message || 'Could not read who has access')
      ),
    []
  )

  // Which dashboards each person can already open, from their grants.
  // Holding a page in a dashboard IS being able to open it, so it counts
  // as membership whatever any list says -- see `belongsTo`.
  const grantedByUser = useMemo(() => {
    const out = {}
    for (const u of users) out[u.id] = grantedSpaces(u.id, allPages, accessMap, accessId)
    return out
  }, [users, allPages, accessMap])
  const members = useMemo(
    () => users.filter((u) => belongsTo(u, spaceId, grantedByUser[u.id])),
    [users, spaceId, grantedByUser]
  )
  const base = view === 'space' ? members : users
  const grantedOf = useCallback((uid) => grantedByUser[uid], [grantedByUser])
  const closeImport = useCallback(() => setImporting(false), [])
  const waiting = users.filter((u) => statusOf(u) === 'pending').length

  const ordered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...base]
      .filter((u) => status === 'all' || statusOf(u) === status)
      .filter((u) => !q || `${u.email || ''} ${u.name || ''} ${u.jobRole || ''}`.toLowerCase().includes(q))
      // Pending first: they are the ones waiting on somebody.
      .sort((a, b) => {
        const rank = (u) => (statusOf(u) === 'pending' ? 0 : 1)
        return rank(a) - rank(b) || (a.email || '').localeCompare(b.email || '')
      })
  }, [base, query, status])

  const saveUser = (id, patch) => setDoc(doc(db, 'users', id), stripUndefined(patch), { merge: true })

  // --- acting on several at once ----------------------------------------
  /**
   * Never yourself.
   *
   * A sweep that sets everybody to "User", or to "Removed", is one click
   * away from an admin taking their own rights off -- and the panel that
   * would put them back is the one they just locked. Individual rows still
   * allow it, where the choice is unmistakably about one person.
   */
  const targets = useMemo(() => picked.filter((id) => id !== me?.uid), [picked, me?.uid])
  const droppedSelf = picked.length !== targets.length

  const bulkUser = (patch) => targets.forEach((id) => saveUser(id, patch))
  const bulkPages = (canView) => targets.forEach((id) => setAllPages(id, canView))
  const bulkCopy = (sourceUid) => targets.forEach((id) => id !== sourceUid && copyFrom(id, sourceUid))

  const togglePick = (id) =>
    setPicked((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]))
  const saveAccess = (uid, pageId, next) => {
    // Being given a page in a dashboard puts you in that dashboard. Only
    // for somebody who already has a list -- an unplaced person's
    // membership is still worked out from their grants -- and by
    // `arrayUnion`, because "grant all" fires one of these per page and
    // read-modify-write would let them overwrite each other.
    if (next?.canView) {
      const person = users.find((x) => x.id === uid)
      const page = allPages.find((pg) => pg.id === pageId)
      const listed = memberSpaces(person)
      if (person && page && listed && !isAccountAdmin(person) && !listed.includes(spaceOf(page))) {
        setDoc(doc(db, 'users', uid), { spaces: arrayUnion(spaceOf(page)) }, { merge: true })
      }
    }
    // Taking a page away takes its remarks away NOW, not at the person's
    // next page load: the record of which notes they may read is dropped
    // whole, and the server writes back only what they can still open.
    // See lib/noteReach.js.
    if (next?.canView === false) deleteDoc(doc(db, NOTE_REACH, uid)).catch(() => {})
    return setDoc(doc(db, 'access', accessId(uid, pageId)), stripUndefined(next), { merge: true })
  }

  // --- groups of people ------------------------------------------------
  // Granting through a group is granting through `saveAccess`, one person
  // and one page at a time -- see lib/userGroups.js for why.
  const groupApi = useUserGroups({ users, accessMap, accessIdOf: accessId, saveAccess, pages: allPages })
  const { groups, loaded: groupsLoaded, error: groupsError, addMembers, removeMembers } = groupApi
  const sorted = useMemo(() => inGroupFilter(ordered, groups, groupFilter), [ordered, groups, groupFilter])
  // A filter on a group that has just been deleted would hide everybody.
  useEffect(() => {
    if (groupFilter && groupFilter !== 'none' && !groups.some((g) => g.id === groupFilter)) setGroupFilter('')
  }, [groups, groupFilter])
  const sections = useMemo(
    () => (sectioned && groups.length ? sectionsByGroup(sorted, groups) : [{ group: undefined, users: sorted }]),
    [sectioned, groups, sorted]
  )
  const allPicked = sorted.length > 0 && sorted.every((u) => picked.includes(u.id))

  // --- bringing people in and taking them out -----------------------------

  /**
   * Put these people in the dashboard being administered.
   *
   * Somebody never placed anywhere starts from the dashboards they can
   * already open, not from nothing: writing a list of one would take them
   * out of every other dashboard they are working in.
   */
  async function importPeople(ids, { grantPages = false } = {}) {
    await Promise.all(
      ids.map((uid) => {
        const person = users.find((x) => x.id === uid)
        const listed = memberSpaces(person)
        const patch = listed
          ? { spaces: arrayUnion(spaceId) }
          : { spaces: withSpace([...(grantedByUser[uid] || [])], spaceId) }
        return setDoc(doc(db, 'users', uid), patch, { merge: true })
      })
    )
    if (grantPages) ids.forEach((uid) => spacePages.forEach((page) => saveAccess(uid, page.id, { canView: true })))
  }

  /**
   * Take somebody out of this dashboard -- and out of its pages.
   *
   * Both, or it is not a removal: a person still holding a page here can
   * still open the dashboard, and would reappear in this list the moment
   * it was drawn. Their other dashboards are not touched. Every other
   * setting on each page is kept, so bringing them back and granting the
   * page again restores what they had.
   */
  async function removeFromDashboard(ids) {
    await Promise.all(
      ids.map((uid) => {
        const person = users.find((x) => x.id === uid)
        if (!person || isAccountAdmin(person)) return null
        spacePages.forEach((page) => {
          if (accessMap[accessId(uid, page.id)]?.canView) saveAccess(uid, page.id, { canView: false })
        })
        const listed = memberSpaces(person)
        const patch = listed
          ? { spaces: arrayRemove(spaceId) }
          : { spaces: withoutSpace([...(grantedByUser[uid] || [])], spaceId) }
        return setDoc(doc(db, 'users', uid), patch, { merge: true })
      })
    )
  }

  /**
   * Turn on a separate set of people for each dashboard.
   *
   * Everybody never placed is placed in the dashboards they can already
   * open -- nobody loses anything they have today. Refused until every
   * grant has been read: worked out from a half-loaded list, it would
   * place people in nothing and empty every dashboard's chat.
   */
  async function turnOnPerDashboard() {
    const plan = backfillPlan(users, allPages, accessMap, accessId)
    const ok = window.confirm(
      `Give each dashboard its own people?\n\n` +
        `${plan.length} ${plan.length === 1 ? 'person' : 'people'} will be placed in the dashboards they can already open. ` +
        `Nobody loses access to anything. After this, the chat and “message everyone” in each dashboard reach only its own people, ` +
        `and you bring people into a dashboard with Import.`
    )
    if (!ok) return
    await Promise.all(plan.map(({ uid, spaces: list }) => setDoc(doc(db, 'users', uid), { spaces: list }, { merge: true })))
    await setDoc(doc(db, 'settings', PEOPLE_DOC), { perDashboard: true }, { merge: true })
  }

  async function turnOffPerDashboard() {
    if (!window.confirm('Share one chat roster and one “message everyone” across every dashboard again? Nobody’s dashboards are changed.')) return
    await setDoc(doc(db, 'settings', PEOPLE_DOC), { perDashboard: false }, { merge: true })
  }

  /** Grant or revoke every page at once -- the common case for a new hire. */
  function setAllPages(uid, canView) {
    pages.forEach((page) => saveAccess(uid, page.id, { canView }))
  }

  /**
   * The same, for one section of the sidebar.
   *
   * "Give them the DMS B2D Report" is the sentence people actually say --
   * they are handing over a part of the business, not two pages that happen
   * to sit together. Doing it page by page is how the second one gets
   * missed on the day a third is added.
   */
  function setGroupPages(uid, inGroup, canView) {
    inGroup.forEach((page) => saveAccess(uid, page.id, { canView }))
  }

  /**
   * Copies another user's whole permission set. Onboarding someone into an
   * existing role is otherwise a dozen identical checkbox passes.
   */
  function copyFrom(targetUid, sourceUid) {
    pages.forEach((page) => {
      const from = accessMap[accessId(sourceUid, page.id)]
      saveAccess(targetUid, page.id, {
        canView: !!from?.canView,
        hiddenWidgets: from?.hiddenWidgets || [],
        editable: from?.editable || {},
        downloadable: from?.downloadable || {},
        rowOps: from?.rowOps || {},
        widgetOrder: from?.widgetOrder || {},
      })
    })
  }

  /**
   * Copies only the widget ORDER, leaving every permission alone.
   *
   * Ordering is the one thing an ordinary reader cannot set for themselves
   * any more -- the arrange tool on the canvas belongs to admins -- so the
   * way somebody gets a layout that suits their job is for an admin to give
   * them one, usually the one that already suits somebody doing the same
   * job. Copying the whole permission set to achieve that would hand over
   * page access nobody asked to change.
   */
  function copyLayoutFrom(targetUid, sourceUid) {
    pages.forEach((page) => {
      const from = accessMap[accessId(sourceUid, page.id)]
      const to = accessMap[accessId(targetUid, page.id)]
      if (!from?.widgetOrder || Object.keys(from.widgetOrder).length === 0) return
      saveAccess(targetUid, page.id, { ...(to || { canView: false }), widgetOrder: from.widgetOrder })
    })
  }

  /**
   * The same row restriction on every page this user can open.
   *
   * "Ravi only ever sees the west" is a statement about Ravi, not about one
   * page, and setting it eleven times is how the twelfth page gets missed.
   * Only pages they can already view are touched -- this narrows access, it
   * never grants it -- and only where the condition's tab actually appears
   * on that page, since a rule naming a tab the page never reads would sit
   * there doing nothing.
   */
  function applyScopeEverywhere(uid, scope) {
    const named = new Set((scope?.conditions || []).map((c) => c?.tab).filter(Boolean))
    pages.forEach((page) => {
      const current = accessMap[accessId(uid, page.id)]
      if (!current?.canView) return
      const refs = collectTabRefs(page.widgets || [])
      const conditions = (scope?.conditions || []).filter((c) => refs.has(c.tab))
      if (named.size > 0 && conditions.length === 0) return
      saveAccess(uid, page.id, { ...current, scope: { match: scope?.match || 'all', conditions } })
    })
  }

  return (
    <div className="space-y-3">
      {accessError && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700">
          Who has access to what could not be read, so every row below will look as though it has none:{' '}
          {accessError}
        </p>
      )}

      {importing && (
        <ImportPeople
          users={users}
          spaces={spaces}
          spaceId={spaceId}
          spaceName={spaceName}
          grantedOf={grantedOf}
          onImport={importPeople}
          onClose={closeImport}
        />
      )}

      {/* Which people. The dashboard's own is the default: it is the job
          done most, and the one that cannot touch another team by mistake. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {[
            { value: 'space', label: `People in ${spaceName}`, n: members.length },
            { value: 'all', label: 'All people', n: users.length },
          ].map((tab) => (
            <button
              key={tab.value}
              onClick={() => {
                setView(tab.value)
                setPicked([])
                setExpanded(null)
              }}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                view === tab.value ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab.value === 'all' && <Users size={12} />}
              {tab.label}
              <span className="rounded-full bg-slate-100 px-1.5 text-[10px] tabular-nums text-slate-500">{tab.n}</span>
            </button>
          ))}
        </div>

        {view === 'space' && (
          <Btn variant="accent" onClick={() => setImporting(true)} disabled={!accessLoaded}>
            <UserPlus size={12} /> Import people
          </Btn>
        )}

        {view === 'space' && waiting > 0 && (
          <button onClick={() => setView('all')} className="text-[11px] text-amber-700 underline">
            {waiting} waiting for approval in All people
          </button>
        )}
      </div>

      {/* The switch. Off, the directory is shared as it always was; on,
          each dashboard's chat and "message everyone" reach only its own
          people. Said in words, because it changes who hears what. */}
      {peopleLoaded && view === 'all' && (
        <div
          className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${
            perDashboard ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800' : 'border-indigo-200 bg-indigo-50/60 text-indigo-800'
          }`}
        >
          {perDashboard ? (
            <>
              <span className="flex-1">
                <strong>Each dashboard has its own people.</strong> Its chat and “message everyone” reach only them.
                Page access is still set per page, below.
              </span>
              <button onClick={turnOffPerDashboard} className="underline">
                Share one roster again
              </button>
            </>
          ) : (
            <>
              <span className="flex-1">
                <strong>Every dashboard shares one roster.</strong> Anybody can message anybody, and “message everyone”
                reaches the whole account. Give each dashboard its own people to keep teams apart.
              </span>
              <Btn variant="accent" onClick={turnOnPerDashboard} disabled={!accessLoaded || !!accessError}>
                <Users size={12} /> Give each dashboard its own people
              </Btn>
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
        <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-300" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find by name, email or role…"
            className="w-full rounded-lg border border-slate-200 py-1.5 pl-7 pr-2 text-xs placeholder:text-slate-300"
          />
        </div>

        {/* Pending is the one that needs acting on, so it is countable at a
            glance rather than something you find by scrolling. */}
        <div className="flex flex-wrap gap-1">
          {STATUS_TABS.map((tab) => {
            const n = tab.value === 'all' ? base.length : base.filter((u) => statusOf(u) === tab.value).length
            const on = status === tab.value
            return (
              <button
                key={tab.value}
                onClick={() => setStatus(tab.value)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  on ? tab.on : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${
                    on ? 'bg-white/70' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {n}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {groupsLoaded && (
        <GroupStrip
          groups={groups}
          base={ordered}
          filter={groupFilter}
          onFilter={(id) => {
            setGroupFilter(id)
            setExpanded(null)
          }}
          sectioned={sectioned}
          onSectioned={setSectioned}
          onManage={() => setManaging({ startWith: groupFilter && groupFilter !== 'none' ? groupFilter : null })}
          error={groupsError}
        />
      )}

      {managing && (
        <GroupsManager
          api={groupApi}
          users={users}
          spaces={spaces}
          pages={allPages}
          startWith={managing.startWith}
          seedMembers={managing.seed || []}
          onClose={() => setManaging(null)}
        />
      )}

      {/* Only when something is selected, so it costs no room the rest of
          the time -- and sticky, because the people it acts on are the ones
          you scrolled past to pick them. */}
      {picked.length > 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/95 px-3 py-2 shadow-sm backdrop-blur">
          <span className="text-xs font-semibold text-indigo-800">
            {picked.length} selected
          </span>

          <span className="h-4 w-px bg-indigo-200" />

          <Select
            value=""
            onChange={(v) => v && bulkUser({ status: v })}
            options={[
              { value: '', label: 'Set status…' },
              { value: 'active', label: 'Active' },
              { value: 'pending', label: 'Pending' },
              { value: 'removed', label: 'Removed' },
            ]}
            className="w-32"
          />
          <Select
            value=""
            onChange={(v) => v && bulkUser({ role: v })}
            options={[
              { value: '', label: 'Set access…' },
              { value: 'user', label: 'User' },
              { value: 'admin', label: 'Admin' },
            ]}
            className="w-32"
          />
          <Select
            value=""
            onChange={(v) => {
              if (v === 'send-on') bulkUser({ canSendMessages: true })
              if (v === 'send-off') bulkUser({ canSendMessages: false })
              if (v === 'recv-on') bulkUser({ canReceiveMessages: true })
              if (v === 'recv-off') bulkUser({ canReceiveMessages: false })
            }}
            options={[
              { value: '', label: 'Messaging…' },
              { value: 'send-on', label: 'Can send' },
              { value: 'send-off', label: 'Cannot send' },
              { value: 'recv-on', label: 'Can receive' },
              { value: 'recv-off', label: 'Cannot receive' },
            ]}
            className="w-36"
          />

          <span className="h-4 w-px bg-indigo-200" />

          <Btn onClick={() => bulkPages(true)}>
            <Eye size={12} /> Grant all pages
          </Btn>
          <Btn onClick={() => bulkPages(false)}>
            <EyeOff size={12} /> Revoke all
          </Btn>
          <div className="flex items-center gap-1.5">
            <Copy size={12} className="text-indigo-400" />
            <Select
              value=""
              onChange={(v) => v && bulkCopy(v)}
              options={[
                { value: '', label: 'Copy permissions from…' },
                ...base
                  .filter((other) => other.role !== 'admin')
                  .map((other) => ({ value: other.id, label: other.email || other.id })),
              ]}
              className="w-52"
            />
          </div>

          {/* Groups. Adding gives the group's pages straight away; taking
              out asks before taking any pages back. */}
          {!groupsError && groupsLoaded && (
            <>
              <span className="h-4 w-px bg-indigo-200" />
              <Select
                value=""
                onChange={(v) => {
                  if (v === '__new') setManaging({ seed: picked })
                  else if (v) addMembers(v, picked)
                }}
                options={[
                  { value: '', label: 'Add to group…' },
                  ...groups.map((g) => ({ value: g.id, label: g.name })),
                  { value: '__new', label: '+ New group with these…' },
                ]}
                className="w-40"
              />
              {groups.some((g) => picked.some((id) => g.members.includes(id))) && (
                <Select
                  value=""
                  onChange={(v) => v && removeMembers(v, picked)}
                  options={[
                    { value: '', label: 'Take out of group…' },
                    ...groups
                      .filter((g) => picked.some((id) => g.members.includes(id)))
                      .map((g) => ({ value: g.id, label: g.name })),
                  ]}
                  className="w-40"
                />
              )}
            </>
          )}

          {view === 'space' && (
            <Btn
              variant="danger"
              onClick={() => {
                const out = targets.filter((id) => !isAccountAdmin(users.find((x) => x.id === id)))
                if (out.length === 0) return
                if (!window.confirm(`Take ${out.length} ${out.length === 1 ? 'person' : 'people'} out of ${spaceName}? They lose its pages; their other dashboards are untouched.`)) return
                removeFromDashboard(out).then(() => setPicked([]))
              }}
            >
              <UserMinus size={12} /> Remove from {spaceName}
            </Btn>
          )}

          {/* Gone for good, from the directory only: in a dashboard's own
              view the red button means "out of this dashboard", and one list
              offering both would be one mis-click from the wrong one. */}
          {view === 'all' && (
            <Btn
              variant="danger"
              onClick={() =>
                confirmAndPurgeMany({
                  getIdToken,
                  people: targets
                    .map((id) => users.find((x) => x.id === id))
                    .filter(Boolean)
                    .map((x) => ({ id: x.id, name: x.name || x.email || x.id })),
                }).then((n) => n > 0 && setPicked([]))
              }
            >
              <Trash2 size={12} /> Delete permanently
            </Btn>
          )}

          <button
            onClick={() => setPicked([])}
            className="ml-auto flex items-center gap-1 text-[11px] text-indigo-700 underline"
          >
            <X size={11} /> Clear
          </button>

          {/* Said where the action is, not discovered afterwards. */}
          {droppedSelf && (
            <p className="w-full text-[10px] leading-snug text-indigo-700/80">
              Your own account is in the selection and will be left alone — a sweep that
              sets everybody to “User” is one click from locking yourself out of this
              panel. Change your own row directly if you mean to.
            </p>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
              <th className="w-8 py-1.5">
                <input
                  type="checkbox"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? [] : sorted.map((u) => u.id))}
                  aria-label="Select every user shown"
                  className="cursor-pointer"
                />
              </th>
              <th className="py-1.5 font-medium">Person</th>
              <th className="py-1.5 font-medium">Status</th>
              <th className="py-1.5 font-medium">Access</th>
              <th className="py-1.5 text-center font-medium" title="Send / receive messages">
                Msgs
              </th>
              <th className="py-1.5 font-medium">Pages</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                  {view === 'space' && members.length === 0 ? (
                    <>
                      Nobody is in {spaceName} yet.{' '}
                      <button onClick={() => setImporting(true)} className="text-indigo-600 underline">
                        Import people from the directory
                      </button>
                    </>
                  ) : (
                    'Nobody matches.'
                  )}
                </td>
              </tr>
            )}
            {sections.map((section) => (
              <Fragment key={section.group === undefined ? 'everyone' : section.group?.id || 'ungrouped'}>
                {/* A section's heading, when the list is cut by group: who
                    it is, how many, and one click to pick them all for the
                    bulk bar above. */}
                {section.group !== undefined && (
                  <tr className="border-b border-slate-100 bg-slate-50/80">
                    <td colSpan={7} className="px-1 py-1.5">
                      <div className="flex items-center gap-2 text-[11px]">
                        {section.group ? <GroupDot color={section.group.color} size={9} /> : null}
                        <span className="font-semibold text-slate-700">{section.group ? section.group.name : 'Not in a group'}</span>
                        <span className="tabular-nums text-slate-400">{section.users.length}</span>
                        {section.group && <span className="text-slate-400">· opens {section.group.pages.length} pages</span>}
                        <button
                          onClick={() => setPicked((all) => [...new Set([...all, ...section.users.map((x) => x.id)])])}
                          className="ml-auto text-indigo-600 underline"
                        >
                          Select these
                        </button>
                        {section.group && (
                          <button onClick={() => setManaging({ startWith: section.group.id })} className="text-indigo-600 underline">
                            Edit group
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
            {section.users.map((u) => {
              const granted = pages.filter((p) => accessMap[accessId(u.id, p.id)]?.canView)
              // Somebody in two groups is drawn twice when the list is cut
              // by group; opening one copy should not open the other.
              const rowKey = `${section.group?.id || ''}:${u.id}`
              const open = expanded === rowKey
              const chosen = picked.includes(u.id)
              const face = avatarSpec(u.name || u.email, u.id)

              return (
                <Fragment key={u.id}>
                  <tr
                    className={`border-b border-slate-50 transition-colors ${
                      chosen ? 'bg-indigo-50/50' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <td className="py-1.5 align-middle">
                      <input
                        type="checkbox"
                        checked={chosen}
                        onChange={() => togglePick(u.id)}
                        aria-label={`Select ${u.name || u.email}`}
                        className="cursor-pointer"
                      />
                    </td>

                    {/* Name, email and what they do in one cell. Three
                        columns for one person was three columns of mostly
                        white space, and the job title is the thing an admin
                        recognises somebody by. */}
                    <td className="py-1.5 pr-2">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                          style={{ backgroundColor: face.bg, color: face.fg }}
                        >
                          {face.initials}
                        </span>
                        <div className="min-w-0">
                          <input
                            defaultValue={u.name || ''}
                            onBlur={(e) => {
                              const next = e.target.value.trim()
                              if (next !== (u.name || '')) saveUser(u.id, { name: next })
                            }}
                            placeholder="— no name yet —"
                            className="w-44 rounded border border-transparent px-1 py-0.5 text-[13px] font-medium text-ink hover:border-slate-200 focus:border-slate-300 focus:bg-white"
                            aria-label={`Name of ${u.email}`}
                          />
                          <div className="flex items-baseline gap-1.5 px-1">
                            <span className="truncate text-[10px] text-slate-400">{u.email}</span>
                            <input
                              defaultValue={u.jobRole || ''}
                              onBlur={(e) => {
                                const next = e.target.value.trim()
                                if (next !== (u.jobRole || '')) saveUser(u.id, { jobRole: next })
                              }}
                              placeholder="+ role"
                              className="w-24 rounded border border-transparent px-1 text-[10px] text-slate-500 hover:border-slate-200 focus:border-slate-300 focus:bg-white"
                              aria-label={`Work role of ${u.name || u.email}`}
                            />
                          </div>
                          {/* Their groups -- click one to see only it. */}
                          <GroupChips
                            uid={u.id}
                            groups={groups}
                            onAdd={addMembers}
                            onRemove={removeMembers}
                            onFilter={setGroupFilter}
                          />
                          {/* Which dashboards this person is in -- the
                              directory's one question about them that no
                              other column answers. */}
                          {view === 'all' && (
                            <div className="mt-0.5 flex flex-wrap gap-1 px-1">
                              {isAccountAdmin(u) ? (
                                <span className="rounded-full bg-indigo-50 px-1.5 text-[9px] text-indigo-600">every dashboard</span>
                              ) : (
                                (() => {
                                  const inThem = spaces.filter((sp) => belongsTo(u, sp.id, grantedByUser[u.id]))
                                  if (inThem.length === 0) {
                                    return <span className="rounded-full bg-amber-50 px-1.5 text-[9px] text-amber-700">in no dashboard</span>
                                  }
                                  return inThem.map((sp) => (
                                    <span key={sp.id} className="rounded-full bg-slate-100 px-1.5 text-[9px] text-slate-500">
                                      {sp.name || DEFAULT_SPACE_NAME}
                                    </span>
                                  ))
                                })()
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-1.5 pr-2">
                      <Select
                        value={u.status || 'pending'}
                        onChange={(v) => saveUser(u.id, { status: v })}
                        options={[
                          { value: 'pending', label: 'Pending' },
                          { value: 'active', label: 'Active' },
                          { value: 'removed', label: 'Removed' },
                        ]}
                        className="w-24"
                      />
                    </td>

                    <td className="py-1.5 pr-2">
                      <Select
                        value={u.role || 'user'}
                        onChange={(v) => saveUser(u.id, { role: v })}
                        options={[
                          { value: 'user', label: 'User' },
                          { value: 'admin', label: 'Admin' },
                        ]}
                        className="w-20"
                      />
                    </td>

                    {/* Two switches, as switches rather than two labelled
                        rows. Which one is which is in the tooltip and the
                        aria-label; the pair reads as one thing at a glance,
                        which is what a column of forty of them needs. */}
                    <td className="py-1.5 pr-2">
                      <div className="flex items-center justify-center gap-1">
                        <IconToggle
                          on={canSendMessages(u)}
                          onChange={(v) => saveUser(u.id, { canSendMessages: v })}
                          label={`${u.name || u.email} can send messages`}
                          title="Can send messages"
                          icon={Send}
                        />
                        <IconToggle
                          on={canReceiveMessages(u)}
                          onChange={(v) => saveUser(u.id, { canReceiveMessages: v })}
                          label={`${u.name || u.email} can receive messages`}
                          title="Can receive messages"
                          icon={Inbox}
                        />
                      </div>
                    </td>

                    <td className="py-1.5 pr-2 text-xs text-slate-500">
                      {u.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 text-indigo-600">
                          <ShieldCheck size={12} /> all
                        </span>
                      ) : granted.length === 0 ? (
                        <span className="text-slate-300">none</span>
                      ) : (
                        <span className="tabular-nums">
                          {granted.length}/{pages.length}
                        </span>
                      )}
                      {(() => {
                        // A row restriction is the kind of thing somebody
                        // forgets they set, so it is visible without opening
                        // anything.
                        const scoped = pages.filter((p) =>
                          (accessMap[accessId(u.id, p.id)]?.scope?.conditions || []).some((c) => c?.column)
                        )
                        if (u.role === 'admin' || scoped.length === 0) return null
                        return (
                          <span
                            className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700"
                            title={scoped
                              .map((p) => `${p.name}: ${describeScope(accessMap[accessId(u.id, p.id)]?.scope, labelFor)}`)
                              .join(SCOPE_SEPARATOR)}
                          >
                            <Filter size={9} /> {scoped.length}
                          </span>
                        )
                      })()}
                    </td>

                    <td className="py-1.5 text-right">
                      <div className="inline-flex items-center gap-1">
                      {view === 'space' && !isAccountAdmin(u) && (
                        <button
                          onClick={() => {
                            if (window.confirm(`Take ${u.name || u.email} out of ${spaceName}? They lose its pages; their other dashboards are untouched.`)) {
                              removeFromDashboard([u.id])
                            }
                          }}
                          title={`Remove from ${spaceName}`}
                          aria-label={`Remove ${u.name || u.email} from ${spaceName}`}
                          className="rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                        >
                          <UserMinus size={13} />
                        </button>
                      )}
                      {view === 'all' && u.id !== me?.uid && (
                        <button
                          onClick={() =>
                            confirmAndPurge({ getIdToken, kind: 'user', id: u.id, name: u.name || u.email || u.id })
                          }
                          title="Delete permanently — account, sign-in, permissions and messages"
                          aria-label={`Delete ${u.name || u.email} permanently`}
                          className="rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                      <Btn onClick={() => setExpanded(open ? null : rowKey)}>
                        <ChevronDown size={12} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
                        {open ? 'Hide' : 'Pages'}
                      </Btn>
                      </div>
                    </td>
                  </tr>

                  {open && (
                    <tr className="bg-slate-50/60">
                      <td colSpan={7} className="p-3">
                        {u.role === 'admin' ? (
                          <p className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-4 text-center text-xs text-indigo-700">
                            Admins can see and edit every page. Change their role to “User” to grant pages individually.
                          </p>
                        ) : (
                          <>
                            <div className="mb-2 flex flex-wrap items-center gap-1.5">
                              <Btn onClick={() => setAllPages(u.id, true)}>
                                <Eye size={12} /> Grant all
                              </Btn>
                              <Btn onClick={() => setAllPages(u.id, false)}>
                                <EyeOff size={12} /> Revoke all
                              </Btn>
                              <div className="flex items-center gap-1">
                                <Copy size={12} className="text-slate-400" />
                                <Select
                                  value=""
                                  onChange={(v) => v && copyFrom(u.id, v)}
                                  options={[
                                    { value: '', label: 'Copy permissions from…' },
                                    ...base
                                      .filter((other) => other.id !== u.id && other.role !== 'admin')
                                      .map((other) => ({ value: other.id, label: other.email || other.id })),
                                  ]}
                                  className="w-48"
                                />
                              </div>
                              <div className="flex items-center gap-1">
                                <ArrowUpDown size={12} className="text-slate-400" />
                                <Select
                                  value=""
                                  onChange={(v) => v && copyLayoutFrom(u.id, v)}
                                  options={[
                                    { value: '', label: 'Copy layout from…' },
                                    ...base
                                      .filter((other) => other.id !== u.id)
                                      .map((other) => ({ value: other.id, label: other.email || other.id })),
                                  ]}
                                  className="w-44"
                                />
                              </div>
                            </div>

                            {pages.length === 0 ? (
                              <p className="py-4 text-center text-xs text-slate-400">
                                No pages exist yet — create one under “Pages”.
                              </p>
                            ) : (
                              /* The sidebar's own shape, laid out end to
                                 end: the dashboard, the sections inside it,
                                 the pages inside those, and then each
                                 page's settings.

                                 The sidebar shows ONE dashboard at a time
                                 because navigating means being in one.
                                 This is the opposite job -- a person's
                                 rights run across all of them at once -- so
                                 the same structure is unrolled rather than
                                 switched between. */
                              <div className="space-y-2">
                                {pagesBySpace(spaces, pages).map((space) => (
                                  <div
                                    key={space.id}
                                    className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                                  >
                                    <SpaceHeading
                                      space={space}
                                      granted={
                                        space.pages.filter((p) => accessMap[accessId(u.id, p.id)]?.canView)
                                          .length
                                      }
                                      open={!shutGroups.includes(groupKey(u.id, space.id))}
                                      onToggle={() => toggleGroup(u.id, space.id)}
                                      onAll={(v) => setGroupPages(u.id, space.pages, v)}
                                      unsaved={space.pages.some((p) =>
                                        unsavedCards.includes(`${u.id}:${p.id}`)
                                      )}
                                    />

                                    <div
                                      className={
                                        shutGroups.includes(groupKey(u.id, space.id)) ? 'hidden' : ''
                                      }
                                    >
                                {groupPages(space.pages).map(({ group, pages: inGroup }) => {
                                  const grantedHere = inGroup.filter(
                                    (p) => accessMap[accessId(u.id, p.id)]?.canView
                                  ).length
                                  // Ungrouped pages have no section to fold,
                                  // so they are always shown -- there would
                                  // be no heading left to unfold them from.
                                  // Keyed by SPACE as well: two dashboards
                                  // may both have a "Reports" section, and
                                  // folding one must not fold the other.
                                  const sectionKey = `${space.id}/${group}`
                                  const shown = !group || !shutGroups.includes(groupKey(u.id, sectionKey))
                                  const unsavedHere = inGroup.some((p) =>
                                    unsavedCards.includes(`${u.id}:${p.id}`)
                                  )
                                  return (
                                    <div key={group || '__ungrouped__'}>
                                      {group && (
                                        <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                          <button
                                            type="button"
                                            onClick={() => toggleGroup(u.id, sectionKey)}
                                            aria-expanded={shown}
                                            className="flex min-w-0 flex-1 items-center gap-1 text-left hover:text-slate-600"
                                          >
                                            <ChevronDown
                                              size={12}
                                              className={`shrink-0 transition-transform ${shown ? '' : '-rotate-90'}`}
                                            />
                                            <span className="truncate">{group}</span>
                                            {/* How much of this group they
                                                have, which is the question
                                                this panel is open to
                                                answer -- and the reason the
                                                count sits on the heading
                                                rather than inside it, where
                                                folding it away would take
                                                the answer with it. */}
                                            <span
                                              className={`font-normal normal-case ${
                                                grantedHere === 0 ? 'text-slate-300' : 'text-indigo-500'
                                              }`}
                                            >
                                              {grantedHere}/{inGroup.length}
                                            </span>
                                          </button>

                                          {/* Folded or not, the section says
                                              that something inside it is
                                              waiting to be saved. */}
                                          {unsavedHere && (
                                            <span className="shrink-0 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] font-semibold normal-case text-white">
                                              unsaved
                                            </span>
                                          )}

                                          {/* "Give them the DMS B2D Report"
                                              is the sentence people say.
                                              Doing it page by page is how
                                              the second one gets missed the
                                              day a third is added. */}
                                          <button
                                            type="button"
                                            onClick={() => setGroupPages(u.id, inGroup, true)}
                                            disabled={grantedHere === inGroup.length}
                                            className="shrink-0 rounded px-1.5 py-0.5 font-normal normal-case text-indigo-500 hover:bg-white disabled:text-slate-300 disabled:hover:bg-transparent"
                                            title={`Grant every page in ${group}`}
                                          >
                                            all
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setGroupPages(u.id, inGroup, false)}
                                            disabled={grantedHere === 0}
                                            className="shrink-0 rounded px-1.5 py-0.5 font-normal normal-case text-slate-400 hover:bg-white hover:text-rose-500 disabled:text-slate-300 disabled:hover:bg-transparent"
                                            title={`Take every page in ${group} away`}
                                          >
                                            none
                                          </button>
                                        </div>
                                      )}
                                      <div className={`divide-y divide-slate-100 ${shown ? '' : 'hidden'}`}>
                                        {inGroup.map((page) => (
                                          <AccessCard
                                            key={page.id}
                                            open={openPage === `${u.id}:${page.id}`}
                                            onToggleOpen={() =>
                                              setOpenPage((cur) =>
                                                cur === `${u.id}:${page.id}` ? null : `${u.id}:${page.id}`
                                              )
                                            }
                                            page={page}
                                            value={accessMap[accessId(u.id, page.id)]}
                                            userName={u.name || u.email || ''}
                                            clipLabel={clipLabel}
                                            onCopied={setClipLabel}
                                            onSave={(next) => saveAccess(u.id, page.id, next)}
                                            onApplyScopeToAll={(scope) => applyScopeEverywhere(u.id, scope)}
                                            // Whose order could be copied onto
                                            // this one. Admins included:
                                            // theirs is usually the
                                            // arrangement worth spreading.
                                            tabs={Array.from(collectTabRefs(page.widgets || []))}
                                            tabHeaders={tabHeaders}
                                            labelFor={labelFor}
                                            onDirty={(d) => markUnsaved(u.id, page.id, d)}
                                            others={users
                                              .filter((other) => other.id !== u.id)
                                              .map((other) => ({
                                                id: other.id,
                                                label: `${other.name || other.email || other.id}${
                                                  other.role === 'admin' ? ' (admin)' : ''
                                                }`,
                                                order:
                                                  accessMap[accessId(other.id, page.id)]?.widgetOrder || {},
                                              }))
                                              .filter((other) => Object.keys(other.order).length > 0)}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )
                                })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
              </Fragment>
            ))}

            {sorted.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-300">
                  {users.length === 0 ? 'No users have signed in yet' : 'No user matches that search'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/**
 * The rows one person may see on one page.
 *
 * Deliberately one line to start with -- a column, and a value -- because
 * "Ravi sees the west" is the whole request nine times in ten, and a full
 * condition builder is a lot of screen for it. More conditions, other
 * operators and ANY/ALL are one click away for the tenth.
 */
function ScopeEditor({ tabs, tabHeaders, scope, onChange, labelFor, onApplyAll }) {
  const conditions = scope?.conditions || []
  const first = conditions[0] || {}
  const [advanced, setAdvanced] = useState(
    conditions.length > 1 || (!!first.operator && first.operator !== 'equals')
  )

  const setFirst = (patch) => {
    const next = [{ tab: tabs[0] || '', operator: 'equals', value: '', ...first, ...patch }]
    onChange({ match: scope?.match || 'all', conditions: next })
  }
  const setAll = (next) => onChange({ match: scope?.match || 'all', conditions: next })

  const columns = tabHeaders?.[first.tab || tabs[0]] || []

  return (
    <div className="mt-2 rounded-lg border border-amber-100 bg-amber-50/40 p-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
          <Filter size={11} /> Only these rows <span className="font-normal text-amber-700/70">(optional)</span>
        </p>
        <div className="flex items-center gap-2">
          {onApplyAll && conditions.some((c) => c?.column) && (
            <button onClick={onApplyAll} className="text-[10px] text-amber-700 underline" title="Save this rule on every page this user can open">
              apply to every page
            </button>
          )}
          <button onClick={() => setAdvanced((a) => !a)} className="text-[10px] text-amber-700 underline">
            {advanced ? 'simple' : 'more conditions'}
          </button>
        </div>
      </div>

      {advanced ? (
        <ConditionBuilder
          compact
          conditions={conditions}
          match={scope?.match || 'all'}
          tabs={tabs}
          tabHeaders={tabHeaders}
          onChange={setAll}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.length > 1 && (
            <Select
              value={first.tab || tabs[0] || ''}
              onChange={(v) => setFirst({ tab: v, column: '' })}
              options={tabs.map((t) => ({ value: t, label: labelFor(t) }))}
              className="w-40"
            />
          )}
          <Select
            value={first.column || ''}
            onChange={(v) => setFirst({ tab: first.tab || tabs[0] || '', column: v })}
            options={columns}
            placeholder="— column —"
            className="w-44"
          />
          <span className="text-[10px] text-amber-800">is</span>
          <TextInput
            value={first.value ?? ''}
            onChange={(v) => setFirst({ value: v })}
            placeholder="the value"
            className="w-40"
          />
          {conditions.length > 0 && (
            <button onClick={() => setAll([])} className="text-amber-500 hover:text-rose-500" title="Remove this restriction">
              <X size={13} />
            </button>
          )}
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-amber-700/80">Or match them:</span>
        {SCOPE_TOKENS.map((t) => (
          <button
            key={t.token}
            onClick={() => setFirst({ value: t.token })}
            className="rounded-full border border-amber-200 bg-white px-1.5 py-0.5 text-[10px] text-amber-800 hover:bg-amber-100"
            title={`Matches ${t.label}, so one rule serves everybody`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <p className="mt-1 text-[10px] leading-relaxed text-amber-700/80">
        Runs before anything on the page. They cannot clear it, a saved view cannot restore past it, and Reset does
        not touch it. A rule whose value cannot be worked out shows them <strong>nothing</strong> rather than
        everything.
      </p>
    </div>
  )
}

/**
 * A dashboard, as a heading over the pages inside it.
 *
 * The sidebar's top level. It is a HEADING and not a switcher: the point
 * here is to see somebody's rights across every dashboard at once, which
 * is exactly what switching between them prevents.
 */
function SpaceHeading({ space, granted, open, onToggle, onAll, unsaved }) {
  const total = space.pages.length
  return (
    <div className="flex items-center gap-1.5 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white px-2.5 py-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        <ChevronDown size={13} className={`shrink-0 text-slate-400 transition-transform ${open ? '' : '-rotate-90'}`} />
        <LayoutGrid size={13} className="shrink-0 text-slate-400" />
        <span className="truncate text-[12px] font-semibold text-ink">{space.name}</span>
        {/* A page stamped with a dashboard whose document has gone. It is
            still grantable, so it is shown -- and said to be odd, rather
            than left looking like a dashboard nobody can find. */}
        {space.missing && (
          <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] text-amber-700">
            deleted dashboard
          </span>
        )}
        <span
          className={`shrink-0 text-[10px] tabular-nums ${
            granted === 0 ? 'text-slate-300' : 'text-indigo-500'
          }`}
        >
          {granted}/{total}
        </span>
      </button>

      {/* Folded or not, the dashboard says something inside it is waiting
          to be saved -- the same rule the page card follows on its own
          summary line. */}
      {unsaved && (
        <span className="shrink-0 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
          unsaved
        </span>
      )}

      <button
        type="button"
        onClick={() => onAll(true)}
        disabled={granted === total}
        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-indigo-600 hover:bg-indigo-50 disabled:text-slate-300 disabled:hover:bg-transparent"
        title={`Grant every page in ${space.name}`}
      >
        all
      </button>
      <button
        type="button"
        onClick={() => onAll(false)}
        disabled={granted === 0}
        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:text-slate-300 disabled:hover:bg-transparent"
        title={`Take every page in ${space.name} away`}
      >
        none
      </button>
    </div>
  )
}

/**
 * Whether anything is on the permission clipboard, as REACT state.
 *
 * The clipboard itself is module state -- that is the right lifetime for
 * it, and it is what lets a copy survive collapsing one card and opening
 * another's. But module state is not something React watches: pressing
 * Copy changes no component's state, so without this every OTHER card's
 * Paste button would stay disabled until something unrelated happened to
 * re-render it.
 *
 * So the panel keeps a label alongside, purely so the cards re-render.
 * One source of truth for the CONTENT, one for the fact that there is
 * some.
 */
function AccessCard({
  page,
  // Whose permissions these are. Only so the paste button can say where
  // what is on the clipboard came from -- "Paste from Ravi · Sales" is a
  // deliberate action, "Paste" is a guess.
  userName = '',
  // What is on the clipboard, from the panel above -- see the note there.
  clipLabel = '',
  onCopied,
  value,
  onSave,
  onApplyScopeToAll,
  others = [],
  tabs = [],
  open = true,
  onToggleOpen,
  onDirty,
}) {
  const { tabHeaders, labelFor } = useWorkspaceCtx()
  const [canView, setCanView] = useState(false)
  const [hidden, setHidden] = useState([])
  const [editable, setEditable] = useState({})
  const [downloadable, setDownloadable] = useState({})
  // Whole-row rights, kept apart from the column maps above because they
  // are not columns: "may write Status" and "may throw the record away" are
  // different questions and there is no column-shaped way to ask the second.
  const [rowOps, setRowOps] = useState({})
  const [widgetOrder, setWidgetOrder] = useState({})
  const [scope, setScope] = useState(DEFAULT_SCOPE)
  const [openRef, setOpenRef] = useState('')
  const [mode, setMode] = useState('editable')
  // What the last paste left behind. Held until the next one, because a
  // paste that quietly dropped half of itself is a permission set
  // somebody believes they have applied.
  const [pasted, setPasted] = useState('')
  const [ordering, setOrdering] = useState(false)

  useEffect(() => {
    setCanView(!!value?.canView)
    setHidden(value?.hiddenWidgets || [])
    setEditable(value?.editable || {})
    setDownloadable(value?.downloadable || {})
    setRowOps(value?.rowOps || {})
    setWidgetOrder(value?.widgetOrder || {})
    setScope(value?.scope || DEFAULT_SCOPE)
  }, [value])

  const widgets = page.widgets || []

  // Only refs backing a table that the admin actually marked editable /
  // downloadable can grant those rights -- offering every ref would imply
  // permissions that the widget would never honour anyway.
  const editableRefs = useMemo(
    () => Array.from(new Set(widgets.filter((w) => w.type === 'table' && w.editable).map((w) => w.tab))),
    [widgets]
  )
  const downloadRefs = useMemo(
    () => Array.from(new Set(widgets.filter((w) => w.type === 'table' && w.downloadButtons).map((w) => w.tab))),
    [widgets]
  )

  // A table only offers row operations where an admin switched one on, so
  // only those refs are worth granting -- offering every ref would imply a
  // right no widget would ever honour.
  const rowOpRefs = useMemo(
    () =>
      Array.from(
        new Set(
          widgets
            .filter((w) => w.type === 'table' && ROW_OP_SWITCHES.some((a) => w[a.key]))
            .map((w) => w.tab)
        )
      ),
    [widgets]
  )

  const activeRefs = mode === 'editable' ? editableRefs : mode === 'rowOps' ? rowOpRefs : downloadRefs
  const activeMap = mode === 'editable' ? editable : mode === 'rowOps' ? rowOps : downloadable
  const setActiveMap = mode === 'editable' ? setEditable : mode === 'rowOps' ? setRowOps : setDownloadable

  function toggleColumn(ref, col) {
    setActiveMap((m) => {
      const current = m[ref] || []
      return { ...m, [ref]: current.includes(col) ? current.filter((c) => c !== col) : [...current, col] }
    })
  }

  const dirty =
    canView !== !!value?.canView ||
    !stableEqual(hidden, value?.hiddenWidgets || []) ||
    !stableEqual(editable, value?.editable || {}) ||
    !stableEqual(downloadable, value?.downloadable || {}) ||
    !stableEqual(rowOps, value?.rowOps || {}) ||
    !stableEqual(widgetOrder, value?.widgetOrder || {}) ||
    !stableEqual(scope, value?.scope || DEFAULT_SCOPE)

  // What this page grants, in one line. An admin scanning twelve pages
  // wants to know which ones are open and which of those are narrowed --
  // opening each card to find out is the thing that made this a wall.
  const shownWidgets = widgets.length - hidden.length
  const editCount = Object.values(editable).reduce((n, cols) => n + (cols?.length || 0), 0)
  const downloadCount = Object.values(downloadable).reduce((n, cols) => n + (cols?.length || 0), 0)
  const limited = (scope?.conditions || []).some((c) => c?.column)

  // ...and outside the card, because the section it sits in folds too. A
  // marker on a line that has itself been folded away is the same bug one
  // level up, and this panel already decided that one.
  useEffect(() => {
    onDirty?.(dirty)
    return () => onDirty?.(false)
    // `onDirty` is a fresh closure every render; depending on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty])

  return (
    <div className={open ? 'bg-slate-50/40' : ''}>
      {/* The summary line. The view switch lives here, so granting a page
          takes one click and no expanding at all. */}
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        <Toggle
          checked={canView}
          onChange={setCanView}
          label=""
          ariaLabel={`Can view ${navLabelFor(page)}`}
        />

        <button
          type="button"
          onClick={onToggleOpen}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="shrink-0">{page.icon || '📊'}</span>
          {/* The name as it appears in the SIDEBAR, because that is the name
              this person will be looking for. Where the two differ the real
              one is kept alongside, so an admin can still match the row to
              the Pages panel. */}
          <span className={`truncate text-[13px] font-medium ${canView ? 'text-ink' : 'text-slate-400'}`}>
            {navLabelFor(page)}
          </span>
          {navLabelFor(page) !== page.name && (
            <span className="shrink-0 truncate text-[10px] text-slate-300" title={page.name}>
              {page.name}
            </span>
          )}

          {canView && (
            <span className="ml-auto flex shrink-0 items-center gap-1 text-[10px] text-slate-400">
              {hidden.length > 0 && (
                <span title={`${hidden.length} widgets hidden from this user`}>
                  {shownWidgets}/{widgets.length} widgets
                </span>
              )}
              {editCount > 0 && (
                <span
                  className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-emerald-700"
                  title={`${editCount} editable columns`}
                >
                  edit {editCount}
                </span>
              )}
              {downloadCount > 0 && (
                <span
                  className="rounded-full bg-sky-50 px-1.5 py-0.5 text-sky-700"
                  title={`${downloadCount} downloadable columns`}
                >
                  files {downloadCount}
                </span>
              )}
              {limited && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-amber-700"
                  title={describeScope(scope, labelFor)}
                >
                  <Filter size={9} /> rows
                </span>
              )}
            </span>
          )}

          {/* Unsaved work must be visible on the line, or collapsing the
              card hides the fact that there is something to save. */}
          {dirty && (
            <span className="ml-1 shrink-0 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
              unsaved
            </span>
          )}

          <ChevronDown
            size={13}
            className={`shrink-0 text-slate-300 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {/* Copy this page's whole permission set, and put it on another
            page -- or on the same page for the next six people. Outside
            the expander button, because a button inside a button is not a
            button; and on the summary LINE, because the job is "make
            these four match" and opening each card to do it is the work
            this removes. */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              copyAccess(
                { canView, hiddenWidgets: hidden, editable, downloadable, rowOps, widgetOrder, scope },
                { pageId: page.id, pageName: navLabelFor(page), userName }
              )
              onCopied?.(copiedLabel())
            }}
            className="rounded p-1 text-slate-300 hover:bg-white hover:text-indigo-600"
            title="Copy these permissions"
            aria-label={`Copy the permissions for ${navLabelFor(page)}`}
          >
            <Copy size={12} />
          </button>
          <button
            type="button"
            disabled={!clipLabel}
            onClick={() => {
              const { access, dropped } = pasteInto(copiedAccess(), page)
              setCanView(access.canView)
              setHidden(access.hiddenWidgets)
              setEditable(access.editable)
              setDownloadable(access.downloadable)
              setRowOps(access.rowOps)
              setWidgetOrder(access.widgetOrder)
              setScope(access.scope)
              setPasted(pasteNote(dropped, labelFor))
              // A paste stages; it does not write. Save is inside the
              // fold, so pasting onto a collapsed card would otherwise
              // leave a change nobody can see or apply -- and rights are
              // not something to write to the server on one click from a
              // line that shows four words about the page.
              if (!open) onToggleOpen?.()
            }}
            className="rounded p-1 text-slate-300 hover:bg-white hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
            title={clipLabel ? `Paste the permissions from ${clipLabel}` : 'Nothing copied yet'}
            aria-label="Paste permissions"
          >
            <ClipboardPaste size={12} />
          </button>
        </div>
      </div>

      {/* Said once, and only where something did not travel. Pasting onto
          a different page cannot carry what is keyed by widget id, and a
          grant for a tab this page does not read would be a tick against
          something it cannot show. */}
      {pasted && (
        <p className="mx-2.5 mb-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[10px] leading-snug text-amber-700">
          {pasted}
        </p>
      )}

      {open && (
      <div className="border-t border-slate-100 px-3 pb-3 pt-2">

      <div className="mb-1 flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-medium text-slate-500">Widgets visible ({widgets.length - hidden.length}/{widgets.length})</p>
        <button className="text-[10px] text-indigo-600 underline" onClick={() => setHidden([])} disabled={!canView}>
          All
        </button>
        <button
          className="text-[10px] text-slate-400 underline"
          onClick={() => setHidden(widgets.map((w) => w.id))}
          disabled={!canView}
        >
          None
        </button>
        {widgets.length > 1 && (
          <button
            className={`ml-auto inline-flex items-center gap-1 text-[10px] underline ${
              ordering ? 'text-indigo-600' : 'text-slate-400'
            }`}
            onClick={() => setOrdering((o) => !o)}
            disabled={!canView}
          >
            <ArrowUpDown size={10} /> {ordering ? 'done ordering' : 'set order for this user'}
          </button>
        )}
      </div>

      {ordering && (
        <div className="mb-1 space-y-1 rounded bg-indigo-50/70 px-2 py-1.5">
          <p className="text-[10px] text-indigo-800">
            Lower numbers first. Blank uses the page default.
          </p>
          {others.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[10px] text-indigo-800">Same order as</span>
              <Select
                value=""
                onChange={(v) => {
                  const from = others.find((o) => o.id === v)
                  if (from) setWidgetOrder({ ...from.order })
                }}
                options={[
                  { value: '', label: '— pick a user —' },
                  ...others.map((o) => ({ value: o.id, label: o.label })),
                ]}
                className="w-56"
              />
            </div>
          )}
        </div>
      )}

      <div className="mb-3 grid max-h-36 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
        {widgets.map((w) => (
          <label key={w.id} className={`flex items-center gap-1.5 text-[11px] ${canView ? '' : 'opacity-40'}`}>
            <input
              type="checkbox"
              checked={!hidden.includes(w.id)}
              disabled={!canView}
              onChange={() =>
                setHidden((h) => (h.includes(w.id) ? h.filter((x) => x !== w.id) : [...h, w.id]))
              }
            />
            {ordering && (
              <input
                type="number"
                value={widgetOrder[w.id] ?? ''}
                disabled={!canView}
                placeholder="—"
                onChange={(e) =>
                  setWidgetOrder((m) => {
                    const next = { ...m }
                    // Clearing the box must REMOVE the override, not store a
                    // zero, or blanking it would pin the widget to the front.
                    if (e.target.value === '') delete next[w.id]
                    else next[w.id] = Number(e.target.value)
                    return next
                  })
                }
                className="w-11 shrink-0 rounded border border-slate-200 px-1 py-0.5 text-center text-[10px] tabular-nums"
                aria-label={`Position of ${w.title}`}
              />
            )}
            <span className="min-w-0 flex-1 truncate">
              {w.title} <span className="text-slate-400">· {labelFor(w.tab)}</span>
            </span>
          </label>
        ))}
        {widgets.length === 0 && (
          <p className="py-2 text-center text-[11px] text-slate-300">No widgets on this page yet</p>
        )}
      </div>

      {(editableRefs.length > 0 || downloadRefs.length > 0 || rowOpRefs.length > 0) && (
        <>
          <div className="mb-1.5 flex rounded-lg border border-slate-200 p-0.5 text-[11px]">
            {editableRefs.length > 0 && (
              <button
                onClick={() => {
                  setMode('editable')
                  setOpenRef('')
                }}
                className={`flex-1 rounded px-2 py-1 ${mode === 'editable' ? 'bg-slate-100 font-medium text-ink' : 'text-slate-500'}`}
              >
                Columns they may edit
              </button>
            )}
            {downloadRefs.length > 0 && (
              <button
                onClick={() => {
                  setMode('downloadable')
                  setOpenRef('')
                }}
                className={`flex-1 rounded px-2 py-1 ${mode === 'downloadable' ? 'bg-slate-100 font-medium text-ink' : 'text-slate-500'}`}
              >
                Downloads they may use
              </button>
            )}
            {rowOpRefs.length > 0 && (
              <button
                onClick={() => {
                  setMode('rowOps')
                  setOpenRef('')
                }}
                className={`flex-1 rounded px-2 py-1 ${mode === 'rowOps' ? 'bg-slate-100 font-medium text-ink' : 'text-slate-500'}`}
              >
                Whole rows
              </button>
            )}
          </div>

          <div className="mb-2 flex flex-wrap gap-1">
            {activeRefs.map((ref) => (
              <button
                key={ref}
                onClick={() => setOpenRef(openRef === ref ? '' : ref)}
                className={`rounded-full border px-2 py-1 text-[11px] ${
                  openRef === ref ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500'
                }`}
              >
                {labelFor(ref)}
                {activeMap[ref]?.length ? ` (${activeMap[ref].length})` : ''}
              </button>
            ))}
            {activeRefs.length === 0 && (
              <p className="py-1 text-[11px] text-slate-400">
                No table on this page has that turned on yet.
              </p>
            )}
          </div>

          {/* Two rights rather than a column list, because that is what
              they are. Adding is governed by the COLUMN grants for what may
              go in the new row (see lib/rowOps.js), so the only questions
              here are whether this person may create records at all and
              whether they may destroy them. */}
          {openRef && mode === 'rowOps' && (
            <div className="mb-2 space-y-1.5 rounded-lg border border-slate-100 p-2">
              {ROW_OP_GRANTS.map((grant) => (
                <label
                  key={grant.value}
                  className={`flex items-start gap-1.5 text-[11px] ${canView ? '' : 'opacity-40'}`}
                >
                  <input
                    type="checkbox"
                    disabled={!canView}
                    className="mt-0.5"
                    checked={(rowOps[openRef] || []).includes(grant.value)}
                    onChange={() => toggleColumn(openRef, grant.value)}
                  />
                  <span>
                    <span className={grant.value === 'delete' ? 'font-medium text-rose-600' : 'font-medium'}>
                      {grant.label}
                    </span>
                    <span className="block text-[10px] leading-snug text-slate-400">{grant.hint}</span>
                  </span>
                </label>
              ))}
              <p className="text-[10px] leading-snug text-slate-400">
                A new row can only carry the columns this person may <em>edit</em> — the rest arrive blank — so
                granting Add without any editable column creates empty records.
              </p>
            </div>
          )}

          {openRef && mode !== 'rowOps' && (
            <div className="mb-2 grid max-h-40 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-2 md:grid-cols-2">
              {(tabHeaders[openRef] || []).map((col) => (
                <label key={col} className={`flex items-center gap-1.5 text-[11px] ${canView ? '' : 'opacity-40'}`}>
                  <input
                    type="checkbox"
                    disabled={!canView}
                    checked={(activeMap[openRef] || []).includes(col)}
                    onChange={() => toggleColumn(openRef, col)}
                  />
                  <span className="truncate" title={col}>
                    {col}
                  </span>
                </label>
              ))}
              {(tabHeaders[openRef] || []).length === 0 && (
                <p className="col-span-2 py-2 text-center text-[11px] text-slate-300">
                  No columns known for this tab yet
                </p>
              )}
            </div>
          )}
        </>
      )}

      {canView && (
        <ScopeEditor
          tabs={tabs}
          tabHeaders={tabHeaders}
          scope={scope}
          onChange={setScope}
          labelFor={labelFor}
          onApplyAll={onApplyScopeToAll ? () => onApplyScopeToAll(scope) : undefined}
        />
      )}

      <div className="mt-2 flex items-center gap-2">
        <Btn
          variant="primary"
          disabled={!dirty}
          onClick={() => {
            onSave({ canView, hiddenWidgets: hidden, editable, downloadable, rowOps, widgetOrder, scope })
            setPasted('')
          }}
        >
          Save access
        </Btn>
        {dirty && <span className="text-[11px] text-amber-600">Unsaved</span>}
      </div>
      </div>
      )}
    </div>
  )
}

/**
 * Bring people from the directory into one dashboard, by ticking them.
 *
 * The directory is the account's; a dashboard's people are a selection
 * from it. Offered: everybody not already here, not an account admin (who
 * is in every dashboard already) and not removed from the account.
 *
 * "From" narrows to another dashboard's people, because "bring the Sales
 * team across" is how the request usually arrives. Pending people are
 * offered and flagged -- importing does not approve anybody.
 *
 * Page access is a separate question and is left unanswered unless the
 * admin ticks "give them every page": being in a dashboard grants nothing
 * on its own.
 */
function ImportPeople({ users, spaces, spaceId, spaceName, grantedOf, onImport, onClose }) {
  const [query, setQuery] = useState('')
  const [fromSpace, setFromSpace] = useState('')
  const [picked, setPicked] = useState([])
  const [grantPages, setGrantPages] = useState(false)
  const [busy, setBusy] = useState(false)

  const shown = useMemo(
    () => importCandidates(users, spaceId, { granted: grantedOf, fromSpace, query }),
    [users, spaceId, grantedOf, fromSpace, query]
  )
  const allShown = shown.length > 0 && shown.every((u) => picked.includes(u.id))
  const toggle = (id) => setPicked((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]))

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !busy && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function run() {
    if (picked.length === 0) return
    setBusy(true)
    try {
      await onImport(picked, { grantPages })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Import people into ${spaceName}`}
        className="pop-in flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-ink">Import people into {spaceName}</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Tick who belongs here. Being in a dashboard does not open any page. Grant pages afterwards, or tick
              the box below.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2">
          <div className="relative min-w-[10rem] flex-1">
            <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-300" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find by name, email or role…"
              className="w-full rounded-lg border border-slate-200 py-1.5 pl-6 pr-2 text-xs placeholder:text-slate-300"
            />
          </div>
          <Select
            value={fromSpace}
            onChange={setFromSpace}
            options={[
              { value: '', label: 'From the whole directory' },
              ...spaces
                .filter((sp) => sp.id !== spaceId)
                .map((sp) => ({ value: sp.id, label: `From ${sp.name || DEFAULT_SPACE_NAME}` })),
            ]}
            className="w-48"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
          {shown.length === 0 ? (
            <p className="px-2 py-8 text-center text-xs text-slate-400">
              {query || fromSpace
                ? 'Nobody matches who is not already here.'
                : `Everybody in the directory is already in ${spaceName}.`}
            </p>
          ) : (
            <>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={allShown}
                  onChange={() =>
                    setPicked((all) =>
                      allShown
                        ? all.filter((id) => !shown.some((u) => u.id === id))
                        : [...new Set([...all, ...shown.map((u) => u.id)])]
                    )
                  }
                />
                Select all {shown.length} shown
              </label>
              {shown.map((u) => {
                const face = avatarSpec(u.name || u.email, u.id)
                const where = spaces.filter((sp) => belongsTo(u, sp.id, grantedOf(u.id)))
                return (
                  <label
                    key={u.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 transition-colors ${
                      picked.includes(u.id) ? 'bg-indigo-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input type="checkbox" checked={picked.includes(u.id)} onChange={() => toggle(u.id)} />
                    <span
                      aria-hidden
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
                      style={{ backgroundColor: face.bg, color: face.fg }}
                    >
                      {face.initials}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-ink">{u.name || u.email}</span>
                      <span className="block truncate text-[10px] text-slate-400">
                        {u.name ? u.email : ''}
                        {where.length > 0 && ` · in ${where.map((sp) => sp.name || DEFAULT_SPACE_NAME).join(', ')}`}
                      </span>
                    </span>
                    {statusOf(u) === 'pending' && (
                      <span
                        className="shrink-0 rounded-full bg-amber-50 px-1.5 text-[9px] text-amber-700"
                        title="Still waiting for approval. Importing does not approve them."
                      >
                        pending
                      </span>
                    )}
                  </label>
                )
              })}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3">
          <label className="flex flex-1 cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
            <input type="checkbox" checked={grantPages} onChange={(e) => setGrantPages(e.target.checked)} />
            Also give them every page of {spaceName}
          </label>
          <Btn onClick={onClose} disabled={busy}>
            Cancel
          </Btn>
          <Btn variant="accent" onClick={run} disabled={busy || picked.length === 0}>
            <UserPlus size={12} /> {busy ? 'Importing…' : picked.length ? `Import ${picked.length}` : 'Import'}
          </Btn>
        </div>
      </div>
    </div>
  )
}
