// ---------------------------------------------------------------------
// Row access by who somebody is -- set once per person, not per page
// ---------------------------------------------------------------------
// A per-page scope (lib/userScope.js) answers "Ravi sees the Sales page,
// but only the west". It has to be written again on every page Ravi can
// open, and kept in step on all of them for ever.
//
// This answers the commoner question the other way round: "Ravi IS the
// west". Two halves, each set once:
//
//   A RULE, per dashboard: "the Region attribute limits the Region
//   column". Every tab of every page in that dashboard that has a column of
//   that name is narrowed by it; a tab without the column is left alone.
//
//   A VALUE, per person: Ravi's Region is West (or West and North, or `*`
//   for all of them).
//
// ENFORCED ON THE SERVER. api/sheets.js drops the rows before they leave
// for the browser, and refuses a write aimed at a row outside them. A rule
// that only hid rows on screen would be a rule anybody could read round in
// the network tab.
//
// It fails CLOSED by default: a person with no value for a rule sees
// nothing on the tabs it covers, not everything. A rule can be told to
// leave unset people alone instead, which is the right answer for a rule
// that only some people are meant to be limited by -- but that is a choice
// made on purpose, never the result of a missing field.
//
// Admins are never limited: somebody has to be able to see the whole sheet
// to know whether a rule is doing what they meant.
//
// Pure: rules, a person and rows in; rows out. No Firestore, no React.

import { DEFAULT_SPACE } from './spaces.js'

/** Where a dashboard's rules live: settings/{rowAccessDocId(space)}. */
export function rowAccessDocId(spaceId) {
  const id = String(spaceId || '').trim()
  return !id || id === DEFAULT_SPACE ? 'rowAccess' : `rowAccess_${id}`
}

/** The value that stands for "every value" -- a regional manager. */
export const ALL_VALUES = '*'

/** What a person with no value for a rule sees on the tabs it covers. */
export const MISSING_CHOICES = [
  { value: 'none', label: 'Nothing (safest)' },
  { value: 'all', label: 'Everything' },
]

const norm = (v) => String(v ?? '').trim().toLowerCase()

export function newRuleId() {
  return `ra_${Math.random().toString(36).slice(2, 9)}`
}

/** "West, North" -> ['West', 'North']. Arrays pass through, cleaned. */
export function valuesFromText(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[,;\n]/)
  const out = []
  const seen = new Set()
  for (const raw of list) {
    const text = String(raw ?? '').trim()
    if (!text || seen.has(norm(text))) continue
    seen.add(norm(text))
    out.push(text)
  }
  return out
}

/**
 * The rules worth enforcing: an attribute, at least one column, and a
 * known answer for people without a value. Anything else is a half-typed
 * row in the editor, and enforcing half a rule is how data goes missing
 * for no reason anybody can see.
 */
export function cleanRules(rules) {
  const out = []
  for (const rule of Array.isArray(rules) ? rules : []) {
    const attribute = String(rule?.attribute ?? '').trim()
    const columns = valuesFromText(rule?.columns ?? rule?.column)
    if (!attribute || columns.length === 0) continue
    out.push({
      id: String(rule?.id || newRuleId()),
      attribute,
      columns,
      missing: rule?.missing === 'all' ? 'all' : 'none',
    })
  }
  return out
}

/** One person's values for one attribute, as a clean list. */
export function userValues(user, attribute) {
  const bag = user?.rowAccess
  if (!bag || typeof bag !== 'object') return []
  // Matched without regard to case, so renaming "region" to "Region" in
  // the rule does not quietly empty everybody's page.
  const key = Object.keys(bag).find((k) => norm(k) === norm(attribute))
  return key === undefined ? [] : valuesFromText(bag[key])
}

/** The column this tab has for a rule, or null. Case and spaces ignored. */
export function columnFor(rule, headers) {
  const byNorm = new Map((headers || []).map((h) => [norm(h), h]))
  for (const column of rule?.columns || []) {
    const hit = byNorm.get(norm(column))
    if (hit !== undefined) return hit
  }
  return null
}

/**
 * What this person may see of a tab with these headers.
 *
 *   { limited: false }                  -- the whole tab
 *   { limited: true, blocked: true }    -- none of it
 *   { limited: true, tests: [...] }     -- rows passing every test
 *
 * Several rules stack: Region AND Branch, never either.
 */
export function accessFor(rules, user, headers) {
  const tests = []
  for (const rule of cleanRules(rules)) {
    const column = columnFor(rule, headers)
    if (!column) continue
    const values = userValues(user, rule.attribute)
    if (values.some((v) => v === ALL_VALUES)) continue
    if (values.length === 0) {
      if (rule.missing === 'all') continue
      return { limited: true, blocked: true, tests: [] }
    }
    tests.push({ column, values: new Set(values.map(norm)), attribute: rule.attribute })
  }
  return tests.length ? { limited: true, blocked: false, tests } : { limited: false, blocked: false, tests: [] }
}

/** Does one row pass? */
export function rowPasses(row, access) {
  if (!access?.limited) return true
  if (access.blocked) return false
  return access.tests.every((t) => t.values.has(norm(row?.[t.column])))
}

/**
 * The rows of one tab this person may see. The same array back when
 * nothing limits them, so an unlimited read costs nothing.
 */
export function applyRowAccess(rows, headers, rules, user) {
  const list = Array.isArray(rows) ? rows : []
  const access = accessFor(rules, user, headers)
  if (!access.limited) return list
  if (access.blocked) return []
  return list.filter((row) => rowPasses(row, access))
}

/** Every value a person holds, in words: "Region: West, North · Branch: all". */
export function describeUserAccess(user, rules) {
  const parts = []
  for (const rule of cleanRules(rules)) {
    const values = userValues(user, rule.attribute)
    if (values.length === 0) {
      parts.push(`${rule.attribute}: ${rule.missing === 'all' ? 'not limited' : 'none — sees nothing'}`)
    } else if (values.includes(ALL_VALUES)) {
      parts.push(`${rule.attribute}: all`)
    } else {
      parts.push(`${rule.attribute}: ${values.join(', ')}`)
    }
  }
  return parts.join(' · ')
}

/**
 * A person's values with one attribute changed, ready to store. Empty
 * removes the attribute rather than storing '', so "not set" has one shape.
 */
export function withUserValues(current, attribute, text) {
  const next = { ...(current && typeof current === 'object' ? current : {}) }
  for (const key of Object.keys(next)) if (norm(key) === norm(attribute)) delete next[key]
  const values = valuesFromText(text)
  if (values.length) next[attribute] = values
  return next
}

/** What is wrong with a set of rules, or ''. Checked before saving. */
export function rulesProblem(rules) {
  const seen = new Set()
  for (const rule of Array.isArray(rules) ? rules : []) {
    const attribute = String(rule?.attribute ?? '').trim()
    const columns = valuesFromText(rule?.columns ?? rule?.column)
    if (!attribute && columns.length === 0) continue
    if (!attribute) return 'Every rule needs an attribute name'
    if (columns.length === 0) return `Say which column “${attribute}” limits`
    if (seen.has(norm(attribute))) return `“${attribute}” is listed twice`
    seen.add(norm(attribute))
  }
  return ''
}
