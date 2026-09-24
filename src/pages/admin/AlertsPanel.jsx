import { useEffect, useMemo, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore'
import { Bell, BellOff, FlaskConical, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { db } from '../../firebase'
import { useAuth } from '../../context/AuthContext.jsx'
import { useSpace } from '../../context/SpaceContext.jsx'
import { usePeople } from '../../hooks/useMessages'
import { stripUndefined } from '../../lib/firestoreSafe'
import { spaceOf } from '../../lib/spaces'
import { TONE_CHOICES } from '../../lib/messages'
import { testAlert } from '../../lib/sheetsApi'
import {
  ALERT_DIRECTIONS,
  ALERT_MEASURES,
  ALERT_OPS,
  ALERT_PERIODS,
  CHECK_EVERY,
  alertProblem,
  describeAlert,
  emptyAlert,
} from '../../lib/alerts'
import { looksLikeDateColumn } from '../../lib/dataUtils'
import ConditionBuilder from './ConditionBuilder.jsx'
import { Btn, Field, Select, TextInput, Toggle, useWorkspaceCtx } from './ui.jsx'

/**
 * Threshold alerts: "tell these people when Pending goes over 50".
 *
 * Each alert is one card -- what it watches, the line, who is told -- with
 * its last result underneath, so an admin can see at a glance which ones
 * are quiet because nothing happened and which because they cannot be
 * checked. See lib/alerts.js for how they fire, and api/alerts.js for who
 * checks them.
 */
export default function AlertsPanel() {
  const { spaceId } = useSpace()
  const { tabHeaders, labelFor } = useWorkspaceCtx()
  const { people } = usePeople()
  const [all, setAll] = useState([])
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'alerts'),
        (snap) => setAll(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        (e) => setError(e?.message || 'Alerts could not be loaded')
      ),
    []
  )

  const alerts = useMemo(
    () =>
      all
        .filter((a) => spaceOf(a) === spaceId)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [all, spaceId]
  )
  const tabs = useMemo(() => Object.keys(tabHeaders || {}).map((ref) => ({ value: ref, label: labelFor(ref) })), [tabHeaders, labelFor])
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people])

  async function save(alert) {
    // The state is the server's. Never written from here, so saving an
    // edit cannot re-arm or silence an alert behind the checker's back.
    const { state: _state, ...rest } = alert
    await setDoc(doc(db, 'alerts', alert.id), stripUndefined({ ...rest, space: spaceId, updatedAt: new Date().toISOString() }), {
      merge: true,
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Bell size={15} className="text-indigo-500" /> Alerts
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
            Tell people when a number crosses a line — “Pending is above 50”, “Sales down 20% vs yesterday”. They get it
            in the message centre, once each time it crosses, and again only after it has come back.
          </p>
        </div>
        <Btn variant="accent" onClick={() => setEditing(emptyAlert(spaceId))} disabled={!!editing}>
          <Plus size={12} /> New alert
        </Btn>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}

      {editing && !alerts.some((a) => a.id === editing.id) && (
        <AlertEditor
          alert={editing}
          tabs={tabs}
          tabHeaders={tabHeaders}
          people={people}
          onCancel={() => setEditing(null)}
          onSave={async (next) => {
            await save(next)
            setEditing(null)
          }}
        />
      )}

      {alerts.length === 0 && !editing && (
        <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
          No alerts yet. Make one for the number somebody keeps checking by hand.
        </p>
      )}

      <div className="space-y-2">
        {alerts.map((alert) =>
          editing?.id === alert.id ? (
            <AlertEditor
              key={alert.id}
              alert={editing}
              tabs={tabs}
              tabHeaders={tabHeaders}
              people={people}
              onCancel={() => setEditing(null)}
              onSave={async (next) => {
                await save(next)
                setEditing(null)
              }}
            />
          ) : (
            <AlertCard
              key={alert.id}
              alert={alert}
              labelFor={labelFor}
              peopleById={peopleById}
              onEdit={() => setEditing(alert)}
              onToggle={(on) => save({ ...alert, enabled: on })}
              onDelete={() => {
                if (window.confirm(`Delete the alert “${alert.name}”? Messages it already sent stay.`)) {
                  deleteDoc(doc(db, 'alerts', alert.id))
                }
              }}
            />
          )
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Alerts are checked while anybody has the dashboard open. To have them checked at night too, add a scheduled run
        — see the note at the bottom of <code>api/alerts.js</code>. Numbers are taken over the whole sheet, so choose
        recipients who may know them.
      </p>
    </div>
  )
}

function when(iso) {
  const t = Date.parse(iso || '')
  if (!Number.isFinite(t)) return ''
  const mins = Math.round((Date.now() - t) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

function AlertCard({ alert, labelFor, peopleById, onEdit, onToggle, onDelete }) {
  const state = alert.state || {}
  const on = alert.enabled !== false
  const recipients =
    alert.audience === 'all'
      ? 'Everyone in this dashboard'
      : (alert.to || []).map((id) => peopleById[id]?.name || peopleById[id]?.email || 'Someone').join(', ')
  return (
    <div className={`rounded-xl border p-3 ${on ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-70'}`}>
      <div className="flex flex-wrap items-start gap-2">
        <button
          onClick={() => onToggle(!on)}
          title={on ? 'On — click to pause' : 'Paused — click to switch on'}
          className={`mt-0.5 rounded-lg p-1.5 ${on ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-400'}`}
        >
          {on ? <Bell size={13} /> : <BellOff size={13} />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-700">{alert.name}</p>
          <p className="text-[11px] text-slate-500">{describeAlert(alert, labelFor)}</p>
          <p className="mt-0.5 truncate text-[10px] text-slate-400">To: {recipients || '—'}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button onClick={onEdit} className="rounded p-1 text-slate-400 hover:text-indigo-600" title="Edit">
            <Pencil size={13} />
          </button>
          <button onClick={onDelete} className="rounded p-1 text-slate-400 hover:text-rose-600" title="Delete">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
        {state.problem ? (
          <span className="rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-600">Cannot check: {state.problem}</span>
        ) : state.checkedAt ? (
          <>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                state.tripped ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {state.tripped ? 'Over the line' : 'Within the line'} · {Number(state.value ?? 0).toLocaleString()}
            </span>
            <span className="text-slate-400">checked {when(state.checkedAt)}</span>
            {state.firedAt && <span className="text-slate-400">· last sent {when(state.firedAt)}</span>}
          </>
        ) : (
          <span className="text-slate-400">Not checked yet — within a few minutes of somebody opening the dashboard</span>
        )}
      </div>
    </div>
  )
}

function AlertEditor({ alert: initial, tabs, tabHeaders, people, onSave, onCancel }) {
  const { getIdToken } = useAuth()
  const [alert, setAlert] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [trial, setTrial] = useState(null)
  const set = (patch) => {
    setAlert((a) => ({ ...a, ...patch }))
    setTrial(null)
  }
  const columns = tabHeaders?.[alert.ref] || []
  const dateColumns = columns.filter(looksLikeDateColumn)
  const measure = ALERT_MEASURES.find((m) => m.value === alert.measure) || ALERT_MEASURES[0]
  const problem = alertProblem(alert)
  const [search, setSearch] = useState('')
  const shownPeople = people.filter((p) =>
    `${p.name || ''} ${p.email || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  )

  async function runTest() {
    setTrial({ busy: true })
    try {
      setTrial(await testAlert(await getIdToken(), alert))
    } catch (e) {
      setTrial({ problem: e.message })
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/30 p-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Name — the first words of the message">
          <TextInput value={alert.name} onChange={(v) => set({ name: v })} placeholder="Pending enquiries" />
        </Field>
        <Field label="Watches the tab">
          <Select
            value={alert.ref}
            onChange={(v) => set({ ref: v, column: '', dateColumn: '', conditions: [] })}
            options={tabs}
            placeholder="Pick a tab…"
          />
        </Field>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Measures">
          <Select value={alert.measure} onChange={(v) => set({ measure: v })} options={ALERT_MEASURES} />
        </Field>
        {measure.needsColumn && (
          <Field label="Of the column">
            <Select value={alert.column} onChange={(v) => set({ column: v })} options={columns} placeholder="Pick…" />
          </Field>
        )}
        <Field label="Over">
          <Select value={alert.period || 'all'} onChange={(v) => set({ period: v, kind: v === 'all' ? 'threshold' : alert.kind })} options={ALERT_PERIODS} />
        </Field>
        {alert.period && alert.period !== 'all' && (
          <Field label="By the date in" hint="Days are read in India time.">
            <Select
              value={alert.dateColumn}
              onChange={(v) => set({ dateColumn: v })}
              options={dateColumns.length ? [...dateColumns, ...columns.filter((c) => !dateColumns.includes(c))] : columns}
              placeholder="Pick the date column…"
            />
          </Field>
        )}
        {alert.period && alert.period !== 'all' && (
          <Field label="Dates are written">
            <Select
              value={alert.dateOrder || 'DMY'}
              onChange={(v) => set({ dateOrder: v })}
              options={[
                { value: 'DMY', label: 'Day first (31/12)' },
                { value: 'MDY', label: 'Month first (12/31)' },
              ]}
            />
          </Field>
        )}
      </div>

      {alert.ref && (
        <div className="rounded-lg border border-slate-100 bg-white p-2">
          <div className="mb-1.5 flex items-center gap-2">
            <p className="text-[11px] font-medium text-slate-500">Only rows where (optional)</p>
            {(alert.conditions || []).length > 1 && (
              <Select
                value={alert.match || 'all'}
                onChange={(v) => set({ match: v })}
                options={[
                  { value: 'all', label: 'all of these' },
                  { value: 'any', label: 'any of these' },
                ]}
                className="!w-32"
              />
            )}
          </div>
          <ConditionBuilder
            conditions={alert.conditions || []}
            match={alert.match || 'all'}
            tabs={[alert.ref]}
            tabHeaders={tabHeaders}
            onChange={(conditions) => set({ conditions })}
            compact
          />
        </div>
      )}

      <div className="rounded-lg border border-slate-100 bg-white p-2">
        <p className="mb-1.5 text-[11px] font-medium text-slate-500">Tell people when</p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <Select
            value={alert.kind}
            onChange={(v) => set({ kind: v, period: v === 'change' && (!alert.period || alert.period === 'all') ? 'today' : alert.period })}
            options={[
              { value: 'threshold', label: 'the number…' },
              { value: 'change', label: 'the number, against the period before,…' },
            ]}
            className="!w-auto"
          />
          {alert.kind === 'change' ? (
            <>
              <Select value={alert.direction} onChange={(v) => set({ direction: v })} options={ALERT_DIRECTIONS} className="!w-auto" />
              <input
                type="number"
                min={1}
                value={alert.pct}
                onChange={(e) => set({ pct: e.target.value === '' ? '' : Number(e.target.value) })}
                className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
              />
              <span>% or more</span>
            </>
          ) : (
            <>
              <Select value={alert.op} onChange={(v) => set({ op: v })} options={ALERT_OPS} className="!w-auto" />
              <input
                type="number"
                value={alert.threshold}
                onChange={(e) => set({ threshold: e.target.value === '' ? '' : Number(e.target.value) })}
                className="w-28 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
              />
            </>
          )}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-100 bg-white p-2">
          <p className="mb-1.5 text-[11px] font-medium text-slate-500">Who is told</p>
          <div className="mb-1.5 flex gap-3">
            <Toggle checked={alert.audience === 'all'} onChange={(on) => set({ audience: on ? 'all' : 'people' })} label="Everyone in this dashboard" />
          </div>
          {alert.audience !== 'all' && (
            <>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find a person…"
                className="mb-1.5 w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
              />
              <div className="max-h-40 space-y-0.5 overflow-y-auto">
                {shownPeople.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-xs text-slate-600 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={(alert.to || []).includes(p.id)}
                      onChange={(e) =>
                        set({ to: e.target.checked ? [...(alert.to || []), p.id] : (alert.to || []).filter((id) => id !== p.id) })
                      }
                    />
                    <span className="truncate">{p.name || p.email}</span>
                    {p.role === 'admin' && <span className="text-[9px] text-slate-400">admin</span>}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="space-y-3">
          <Field label="How it reaches them">
            <Select value={alert.tone || 'seen'} onChange={(v) => set({ tone: v })} options={TONE_CHOICES} />
          </Field>
          <Field label="Checked">
            <Select value={alert.everyMinutes || 15} onChange={(v) => set({ everyMinutes: Number(v) })} options={CHECK_EVERY} />
          </Field>
          <Field label="Add a line to the message (optional)">
            <TextInput value={alert.note || ''} onChange={(v) => set({ note: v })} placeholder="Please call the pending leads first." />
          </Field>
        </div>
      </div>

      {trial && !trial.busy && (
        <div
          className={`rounded-lg px-3 py-2 text-xs ${
            trial.problem ? 'bg-rose-50 text-rose-600' : trial.tripped ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          {trial.problem ? (
            trial.problem
          ) : (
            <>
              <strong>Right now: {Number(trial.value ?? 0).toLocaleString()}</strong>
              {trial.previous !== null && trial.previous !== undefined && ` (before: ${Number(trial.previous).toLocaleString()})`} —{' '}
              {trial.tripped ? 'over the line, so it would be sent:' : 'within the line, nothing would be sent.'}
              {trial.tripped && <span className="mt-1 block whitespace-pre-line font-medium">“{trial.text}”</span>}
              <span className="mt-1 block text-[10px] opacity-70">Over {trial.rows} rows of the sheet.</span>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {problem && <span className="text-[11px] text-amber-700">{problem}</span>}
        <div className="ml-auto flex gap-2">
          <Btn onClick={onCancel}>
            <X size={12} /> Cancel
          </Btn>
          <Btn onClick={runTest} disabled={!!problem || trial?.busy} title="Check it now, without sending anything">
            <FlaskConical size={12} /> {trial?.busy ? 'Checking…' : 'Test now'}
          </Btn>
          <Btn
            variant="primary"
            disabled={!!problem || saving}
            onClick={async () => {
              setSaving(true)
              try {
                await onSave(alert)
              } finally {
                setSaving(false)
              }
            }}
          >
            <Save size={12} /> Save alert
          </Btn>
        </div>
      </div>
    </div>
  )
}
