import { useEffect, useMemo, useState } from 'react'
import { Check, FolderTree, Plus, RefreshCw, Search, Trash2, UsersRound, X } from 'lucide-react'
import { GROUP_COLORS, groupsOf, inGroupFilter, membersOf } from '../../lib/userGroups'
import { groupPages } from '../../lib/workspace'
import { DEFAULT_SPACE_NAME, pagesBySpace } from '../../lib/spaces'
import { Btn } from './ui.jsx'

const nameOf = (u) => u?.name || u?.email || u?.id || ''

/** A group's colour, as a dot. */
export function GroupDot({ color, size = 8 }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />
}

/**
 * The groups, as a row of filters over the people list -- and the switch
 * that cuts the list into one section per group.
 */
export function GroupStrip({ groups, base, filter, onFilter, sectioned, onSectioned, onManage, error }) {
  if (error) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
        <strong>Groups are not switched on yet.</strong> Deploy the updated <code>firestore.rules</code> (it adds{' '}
        <code>userGroups</code>), then reopen this panel. <span className="text-amber-600">({error})</span>
      </p>
    )
  }
  const none = inGroupFilter(base, groups, 'none').length
  const chip = (on) =>
    `flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
      on ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
    }`
  const count = (n, on) => (
    <span className={`rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${on ? 'bg-white/70' : 'bg-slate-100 text-slate-500'}`}>{n}</span>
  )
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
        <UsersRound size={12} /> Groups
      </span>
      <button onClick={() => onFilter('')} className={chip(!filter)}>
        Everyone {count(base.length, !filter)}
      </button>
      {groups.map((g) => {
        const on = filter === g.id
        return (
          <button key={g.id} onClick={() => onFilter(on ? '' : g.id)} className={chip(on)} title={`${g.name}: ${g.pages.length} pages`}>
            <GroupDot color={g.color} /> {g.name} {count(membersOf(g, base).length, on)}
          </button>
        )
      })}
      {groups.length > 0 && (
        <button onClick={() => onFilter(filter === 'none' ? '' : 'none')} className={chip(filter === 'none')}>
          Not in a group {count(none, filter === 'none')}
        </button>
      )}
      <span className="mx-1 h-4 w-px bg-slate-200" />
      {groups.length > 0 && (
        <button
          onClick={() => onSectioned(!sectioned)}
          aria-pressed={sectioned}
          className={chip(sectioned)}
          title="Show the list in one section per group"
        >
          <FolderTree size={12} /> Group the list
        </button>
      )}
      <Btn onClick={onManage}>
        <Plus size={12} /> {groups.length ? 'Manage groups' : 'Create a group'}
      </Btn>
    </div>
  )
}

/** A person's groups, under their name -- with a way into one more. */
export function GroupChips({ uid, groups, onAdd, onRemove, onFilter }) {
  const mine = groupsOf(uid, groups)
  const others = groups.filter((g) => !g.members.includes(uid))
  if (!groups.length) return null
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-1 px-1">
      {mine.map((g) => (
        <span
          key={g.id}
          className="group/chip inline-flex items-center gap-1 rounded-full py-px pl-1.5 pr-1 text-[9px] font-medium"
          style={{ background: `${g.color}1a`, color: g.color }}
        >
          <button onClick={() => onFilter(g.id)} title={`Show only ${g.name}`}>
            {g.name}
          </button>
          <button onClick={() => onRemove(g.id, [uid])} aria-label={`Take out of ${g.name}`} title={`Take out of ${g.name}`} className="opacity-40 hover:opacity-100">
            <X size={9} />
          </button>
        </span>
      ))}
      {others.length > 0 && (
        <select
          value=""
          onChange={(e) => e.target.value && onAdd(e.target.value, [uid])}
          aria-label="Add to a group"
          className="h-4 cursor-pointer rounded-full border border-dashed border-slate-300 bg-transparent px-1 text-[9px] text-slate-400 hover:border-slate-400"
        >
          <option value="">+ group</option>
          {others.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/**
 * Making and keeping groups: who is in each, and which pages it opens.
 *
 * Changes save as they are made, the way every other setting in this panel
 * does -- there is no Save button to forget.
 */
export function GroupsManager({ api, users, spaces, pages, startWith = null, seedMembers = [], onClose }) {
  const { groups } = api
  const [openId, setOpenId] = useState(startWith || groups[0]?.id || null)
  const [draftName, setDraftName] = useState('')
  const [busy, setBusy] = useState(false)
  const [who, setWho] = useState('')
  // People picked in the list before "+ New group with these": put in the
  // FIRST group made here, not in every one made after it.
  const [seed, setSeed] = useState(seedMembers)
  const group = groups.find((g) => g.id === openId) || null

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // A group deleted (here or elsewhere) is not left open.
  useEffect(() => {
    if (openId && !groups.some((g) => g.id === openId)) setOpenId(groups[0]?.id || null)
  }, [groups, openId])

  async function create() {
    const name = draftName.trim()
    if (!name || busy) return
    setBusy(true)
    try {
      const color = GROUP_COLORS[groups.length % GROUP_COLORS.length]
      const id = await api.createGroup({ name, color, members: seed })
      setSeed([])
      setDraftName('')
      setOpenId(id)
    } finally {
      setBusy(false)
    }
  }

  const people = useMemo(() => (group ? membersOf(group, users) : []), [group, users])
  const candidates = useMemo(() => {
    if (!group) return []
    const q = who.trim().toLowerCase()
    return users
      .filter((u) => !group.members.includes(u.id))
      .filter((u) => !q || `${u.name || ''} ${u.email || ''} ${u.jobRole || ''}`.toLowerCase().includes(q))
      .slice(0, 8)
  }, [group, users, who])
  const missing = group ? api.missingFor(group) : 0
  const bySpace = useMemo(() => pagesBySpace(spaces, pages), [spaces, pages])

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Groups of people"
        className="pop-in flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex-1">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <UsersRound size={15} /> Groups of people
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Put people in a group, then tick the pages the group opens — every member gets them, and anybody added later
              gets them too. Each person’s own settings on a page are kept. Changes save as you make them.
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[14rem_1fr]">
          {/* The groups */}
          <div className="flex min-h-0 flex-col border-b border-slate-100 md:border-b-0 md:border-r">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                create()
              }}
              className="flex gap-1 border-b border-slate-100 p-2"
            >
              <input
                autoFocus={!groups.length}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={seed.length ? `New group of ${seed.length}…` : 'New group name…'}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                aria-label="New group name"
              />
              <button type="submit" disabled={!draftName.trim() || busy} className="rounded-lg bg-indigo-600 px-2 text-white disabled:opacity-40" aria-label="Create group">
                <Plus size={13} />
              </button>
            </form>
            <ul className="min-h-0 flex-1 overflow-y-auto p-1">
              {groups.length === 0 && <li className="px-2 py-6 text-center text-[11px] text-slate-400">No groups yet — name one above.</li>}
              {groups.map((g) => (
                <li key={g.id}>
                  <button
                    onClick={() => setOpenId(g.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${
                      g.id === openId ? 'bg-indigo-50 font-semibold text-indigo-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <GroupDot color={g.color} />
                    <span className="flex-1 truncate">{g.name}</span>
                    <span className="text-[10px] tabular-nums text-slate-400">
                      {membersOf(g, users).length} · {g.pages.length}p
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* The open one */}
          <div className="min-h-0 overflow-y-auto p-4">
            {!group ? (
              <p className="py-12 text-center text-xs text-slate-400">Create a group, or pick one on the left.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    key={group.id}
                    defaultValue={group.name}
                    onBlur={(e) => {
                      const name = e.target.value.trim()
                      if (name && name !== group.name) api.renameGroup(group.id, { name })
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    className="min-w-0 flex-1 rounded-lg border border-transparent px-1 py-0.5 text-base font-semibold text-ink hover:border-slate-200 focus:border-slate-300"
                    aria-label="Group name"
                  />
                  <div className="flex gap-1" role="radiogroup" aria-label="Group colour">
                    {GROUP_COLORS.map((c) => (
                      <button
                        key={c}
                        role="radio"
                        aria-checked={group.color === c}
                        aria-label={`Colour ${c}`}
                        onClick={() => api.renameGroup(group.id, { color: c })}
                        className="flex h-5 w-5 items-center justify-center rounded-full"
                        style={{ background: c }}
                      >
                        {group.color === c && <Check size={11} className="text-white" />}
                      </button>
                    ))}
                  </div>
                  <Btn variant="danger" onClick={() => api.deleteGroup(group.id)}>
                    <Trash2 size={12} /> Delete group
                  </Btn>
                </div>

                {/* Members */}
                <section>
                  <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Members <span className="tabular-nums">({people.length})</span>
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {people.length === 0 && <span className="text-[11px] text-slate-400">Nobody yet.</span>}
                    {people.map((u) => (
                      <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2 pr-1 text-[11px] text-slate-700">
                        {nameOf(u)}
                        {u.role === 'admin' && <span className="text-[9px] text-indigo-500">admin</span>}
                        <button onClick={() => api.removeMembers(group.id, [u.id])} aria-label={`Take ${nameOf(u)} out`} className="rounded-full p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600">
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="relative mt-2 max-w-sm">
                    <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-300" />
                    <input
                      value={who}
                      onChange={(e) => setWho(e.target.value)}
                      placeholder="Add people — find by name, email or role…"
                      className="w-full rounded-lg border border-slate-200 py-1.5 pl-6 pr-2 text-xs placeholder:text-slate-300"
                    />
                  </div>
                  {who.trim() && (
                    <ul className="mt-1 max-w-sm divide-y divide-slate-50 rounded-lg border border-slate-100">
                      {candidates.length === 0 && <li className="px-2 py-1.5 text-[11px] text-slate-400">Nobody else matches.</li>}
                      {candidates.map((u) => (
                        <li key={u.id}>
                          <button
                            onClick={() => api.addMembers(group.id, [u.id])}
                            className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs hover:bg-indigo-50"
                          >
                            <span className="truncate">
                              {nameOf(u)} <span className="text-[10px] text-slate-400">{u.email !== nameOf(u) ? u.email : ''}</span>
                            </span>
                            <Plus size={12} className="shrink-0 text-indigo-500" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Pages */}
                <section>
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Pages it opens <span className="tabular-nums">({group.pages.length})</span>
                    </h4>
                    {missing > 0 && (
                      <button
                        onClick={() => api.syncGroup(group.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100"
                        title="Some members cannot open a page this group opens — usually it was taken away by hand"
                      >
                        <RefreshCw size={10} /> {missing} missing — give them
                      </button>
                    )}
                  </div>
                  {pages.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No pages exist yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {bySpace.map((space) => {
                        const ids = space.pages.map((p) => p.id)
                        const all = ids.every((id) => group.pages.includes(id))
                        return (
                          <div key={space.id} className="rounded-xl border border-slate-200">
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1.5">
                              <span className="text-xs font-semibold text-slate-700">{space.name || DEFAULT_SPACE_NAME}</span>
                              <button onClick={() => api.setGroupPage(group.id, ids, !all)} className="text-[10px] text-indigo-600 underline">
                                {all ? 'None' : 'All'}
                              </button>
                            </div>
                            <div className="grid gap-x-4 gap-y-0.5 p-2 sm:grid-cols-2">
                              {groupPages(space.pages).map(({ group: section, pages: inSection }) => (
                                <div key={section || '_'} className="sm:col-span-2">
                                  {section && <p className="mt-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{section}</p>}
                                  <div className="grid sm:grid-cols-2">
                                    {inSection.map((p) => {
                                      const on = group.pages.includes(p.id)
                                      return (
                                        <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-xs text-slate-700 hover:bg-slate-50">
                                          <input type="checkbox" checked={on} onChange={() => api.setGroupPage(group.id, p.id, !on)} />
                                          <span className="truncate">{p.name || p.id}</span>
                                        </label>
                                      )
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
