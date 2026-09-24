import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { Lock, Plus, Save, Trash2 } from 'lucide-react'
import { db } from '../../firebase'
import { useSpace } from '../../context/SpaceContext.jsx'
import { usePeople } from '../../hooks/useMessages'
import {
  ALL_VALUES,
  MISSING_CHOICES,
  cleanRules,
  columnFor,
  newRuleId,
  rowAccessDocId,
  rulesProblem,
  userValues,
  valuesFromText,
  withUserValues,
} from '../../lib/rowAccess'
import { Btn, Select, stableEqual, useWorkspaceCtx } from './ui.jsx'

/**
 * Row access by who somebody is -- see lib/rowAccess.js.
 *
 * Two halves on one screen, because neither means anything without the
 * other: the RULES ("Region limits the Region column"), once per dashboard,
 * and a grid of PEOPLE with their value for each rule, once per person.
 * After that every page in the dashboard is narrowed for them, including
 * pages that do not exist yet.
 */
export default function RowAccessPanel() {
  const { spaceId } = useSpace()
  const { tabHeaders, sources, labelFor } = useWorkspaceCtx()
  const { people } = usePeople()
  const docId = rowAccessDocId(spaceId)

  const [saved, setSaved] = useState([])
  const [draft, setDraft] = useState(null)
  const [status, setStatus] = useState('')

  useEffect(
    () =>
      onSnapshot(doc(db, 'settings', docId), (snap) => {
        setSaved(snap.exists() ? snap.data()?.rules || [] : [])
      }),
    [docId]
  )
  useEffect(() => setDraft(null), [docId])

  const rules = draft ?? saved
  const dirty = draft !== null && !stableEqual(draft, saved)
  const problem = rulesProblem(rules)
  const live = useMemo(() => cleanRules(saved), [saved])

  const setRule = (i, patch) => setDraft(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  // Every column name this dashboard's tabs have, for the picker.
  const allColumns = useMemo(() => {
    const set = new Set()
    for (const headers of Object.values(tabHeaders || {})) for (const h of headers || []) set.add(h)
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [tabHeaders])

  // Which tabs a rule reaches, said out loud -- a rule that reaches no tab
  // is almost always a column name typed slightly wrong.
  const reach = (rule) =>
    Object.entries(tabHeaders || {})
      .filter(([, headers]) => columnFor({ columns: valuesFromText(rule.columns) }, headers))
      .map(([ref]) => labelFor(ref))

  // The values the sheets actually hold, so a person's value is picked
  // rather than spelled.
  const sourcesById = useMemo(() => Object.fromEntries((sources || []).map((s) => [s.id, s])), [sources])
  const suggestions = (rule) => {
    const out = new Set()
    for (const [ref, headers] of Object.entries(tabHeaders || {})) {
      const column = columnFor(rule, headers)
      if (!column) continue
      const [sourceId, tab] = ref.split('::')
      for (const v of sourcesById[sourceId]?.tabValues?.[tab]?.[column] || []) {
        const text = typeof v === 'string' ? v : v?.value
        if (text) out.add(String(text))
      }
    }
    return [...out].sort((a, b) => a.localeCompare(b)).slice(0, 300)
  }

  async function saveRules() {
    setStatus('Saving…')
    try {
      const clean = rules
        .filter((r) => String(r.attribute || '').trim() || String(r.columns || '').trim())
        .map((r) => ({
          id: r.id || newRuleId(),
          attribute: String(r.attribute || '').trim(),
          columns: valuesFromText(r.columns),
          missing: r.missing === 'all' ? 'all' : 'none',
        }))
      await setDoc(doc(db, 'settings', docId), { rules: clean, updatedAt: new Date().toISOString() })
      setDraft(null)
      setStatus('Saved — in force from each person’s next refresh')
    } catch (e) {
      setStatus(e?.message || 'Could not save')
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Lock size={15} className="text-indigo-500" /> Row access
        </h2>
        <p className="mt-0.5 max-w-3xl text-xs text-slate-500">
          Set once per person which rows they see — a salesperson sees only their own region — on every page of this
          dashboard at once. A rule names a column; each person gets their value for it. Enforced on the server: rows
          outside a person&apos;s values never reach their browser, and cannot be edited. Admins always see everything.
        </p>
      </div>

      {/* --- the rules ------------------------------------------------ */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Rules for this dashboard</p>
        <datalist id="ra-columns">
          {allColumns.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div className="space-y-2">
          {rules.length === 0 && (
            <p className="text-xs text-slate-400">No rules — everybody sees every row of the pages they can open.</p>
          )}
          {rules.map((rule, i) => {
            const tabs = reach(rule)
            const columns = Array.isArray(rule.columns) ? rule.columns.join(', ') : rule.columns || ''
            return (
              <div key={rule.id || i} className="rounded-lg border border-slate-100 bg-slate-50/60 p-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>The</span>
                  <input
                    value={rule.attribute || ''}
                    onChange={(e) => setRule(i, { attribute: e.target.value })}
                    placeholder="Region"
                    className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                    aria-label="Attribute name"
                  />
                  <span>of each person limits the column</span>
                  <input
                    value={columns}
                    list="ra-columns"
                    onChange={(e) => setRule(i, { columns: e.target.value })}
                    placeholder="Region  (or several: Region, Zone)"
                    className="w-56 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                    aria-label="Column name"
                  />
                  <span>· no value sees</span>
                  <Select
                    value={rule.missing === 'all' ? 'all' : 'none'}
                    onChange={(v) => setRule(i, { missing: v })}
                    options={MISSING_CHOICES}
                    className="!w-40"
                  />
                  <button
                    onClick={() => setDraft(rules.filter((_, j) => j !== i))}
                    className="ml-auto rounded p-1 text-slate-400 hover:text-rose-600"
                    title="Remove this rule"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <p className={`mt-1 text-[10px] ${tabs.length ? 'text-slate-400' : 'text-amber-700'}`}>
                  {String(columns).trim()
                    ? tabs.length
                      ? `Narrows ${tabs.length} tab${tabs.length === 1 ? '' : 's'}: ${tabs.slice(0, 6).join(', ')}${tabs.length > 6 ? '…' : ''}`
                      : 'No tab in this dashboard has that column yet — check the spelling.'
                    : ''}
                </p>
              </div>
            )
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Btn onClick={() => setDraft([...rules, { id: newRuleId(), attribute: '', columns: '', missing: 'none' }])}>
            <Plus size={12} /> Add a rule
          </Btn>
          {problem && <span className="text-[11px] text-amber-700">{problem}</span>}
          {status && !dirty && <span className="text-[11px] text-emerald-700">{status}</span>}
          <div className="ml-auto flex gap-2">
            <Btn onClick={() => setDraft(null)} disabled={!dirty}>
              Discard
            </Btn>
            <Btn variant="primary" onClick={saveRules} disabled={!dirty || !!problem}>
              <Save size={12} /> Save rules
            </Btn>
          </div>
        </div>
      </div>

      {/* --- the people ----------------------------------------------- */}
      {live.length > 0 && <PeopleGrid people={people} rules={live} suggestions={suggestions} />}
    </div>
  )
}

function PeopleGrid({ people, rules, suggestions }) {
  const [search, setSearch] = useState('')
  const lists = useMemo(() => Object.fromEntries(rules.map((r) => [r.id, suggestions(r)])), [rules, suggestions])
  const shown = people.filter((p) =>
    `${p.name || ''} ${p.email || ''} ${p.jobRole || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  )

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Each person&apos;s values</p>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a person…"
          className="ml-auto w-48 rounded-lg border border-slate-200 px-2 py-1 text-xs"
        />
      </div>
      {rules.map((r) => (
        <datalist key={r.id} id={`ra-values-${r.id}`}>
          <option value={ALL_VALUES}>Every value</option>
          {(lists[r.id] || []).map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ))}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-xs">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-1.5 font-semibold">Person</th>
              {rules.map((r) => (
                <th key={r.id} className="px-2 py-1.5 font-semibold">
                  {r.attribute}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="px-3 py-1.5">
                  <p className="truncate font-medium text-slate-700">{p.name || p.email}</p>
                  {p.name && <p className="truncate text-[10px] text-slate-400">{p.email}</p>}
                </td>
                {rules.map((r) =>
                  p.role === 'admin' ? (
                    <td key={r.id} className="px-2 py-1.5 text-[10px] text-slate-400">
                      admin — sees all
                    </td>
                  ) : (
                    <td key={r.id} className="px-2 py-1.5">
                      <ValueCell person={p} rule={r} />
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-3 py-2 text-[10px] text-slate-400">
        Several values: separate with commas. <code>*</code> means every value. Saved when you leave the box.
      </p>
    </div>
  )
}

function ValueCell({ person, rule }) {
  const current = userValues(person, rule.attribute).join(', ')
  const [text, setText] = useState(current)
  const [state, setState] = useState('')
  useEffect(() => setText(current), [current])

  async function commit() {
    if (valuesFromText(text).join('\u0000') === valuesFromText(current).join('\u0000')) return
    setState('saving')
    try {
      // The whole map, replaced: a merge could add a value but never take
      // one away.
      await updateDoc(doc(db, 'users', person.id), { rowAccess: withUserValues(person.rowAccess, rule.attribute, text) })
      setState('')
    } catch (e) {
      setState(e?.message || 'failed')
    }
  }

  const empty = valuesFromText(text).length === 0
  return (
    <div>
      <input
        value={text}
        list={`ra-values-${rule.id}`}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder={rule.missing === 'all' ? 'not limited' : 'none — sees nothing'}
        className={`w-full min-w-[9rem] rounded-lg border px-2 py-1 text-xs ${
          empty && rule.missing !== 'all' ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200'
        }`}
        aria-label={`${rule.attribute} for ${person.name || person.email}`}
      />
      {state && state !== 'saving' && <p className="text-[10px] text-rose-600">{state}</p>}
    </div>
  )
}
