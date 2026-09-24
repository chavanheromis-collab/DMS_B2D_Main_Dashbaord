import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  ALL_VALUES,
  accessFor,
  applyRowAccess,
  cleanRules,
  columnFor,
  describeUserAccess,
  rowAccessDocId,
  rulesProblem,
  userValues,
  valuesFromText,
  withUserValues,
} from './rowAccess.js'

const rows = [
  { _row: 2, Region: 'West', Branch: 'Pune', Amount: '10' },
  { _row: 3, Region: 'north ', Branch: 'Delhi', Amount: '20' },
  { _row: 4, Region: 'South', Branch: 'Chennai', Amount: '30' },
  { _row: 5, Region: 'West', Branch: 'Nashik', Amount: '40' },
]
const headers = ['Region', 'Branch', 'Amount']
const region = [{ id: 'r1', attribute: 'Region', columns: ['Region'], missing: 'none' }]

test('a person sees only rows carrying their own value', () => {
  const ravi = { rowAccess: { Region: ['West'] } }
  assert.deepEqual(applyRowAccess(rows, headers, region, ravi).map((r) => r._row), [2, 5])
})

test('several values, matched without regard to case or spaces', () => {
  const asha = { rowAccess: { region: 'WEST, North' } }
  assert.deepEqual(applyRowAccess(rows, headers, region, asha).map((r) => r._row), [2, 3, 5])
})

test('`*` means every value', () => {
  const boss = { rowAccess: { Region: [ALL_VALUES] } }
  assert.equal(applyRowAccess(rows, headers, region, boss), rows)
})

test('no value fails closed -- unless the rule says to leave unset people alone', () => {
  assert.deepEqual(applyRowAccess(rows, headers, region, { rowAccess: {} }), [])
  assert.deepEqual(applyRowAccess(rows, headers, region, null), [])
  const lenient = [{ ...region[0], missing: 'all' }]
  assert.equal(applyRowAccess(rows, headers, lenient, {}), rows)
})

test('a tab without the column is not touched', () => {
  const other = [{ _row: 2, Model: 'X' }]
  assert.equal(applyRowAccess(other, ['Model'], region, { rowAccess: {} }), other)
})

test('rules stack: Region AND Branch', () => {
  const rules = [...region, { id: 'r2', attribute: 'Branch', columns: 'Branch, Location' }]
  const sunil = { rowAccess: { Region: ['West'], Branch: ['Nashik'] } }
  assert.deepEqual(applyRowAccess(rows, headers, rules, sunil).map((r) => r._row), [5])
})

test('a rule can name several column spellings; the first present wins', () => {
  assert.equal(columnFor({ columns: ['Zone', 'region'] }, headers), 'Region')
  assert.equal(columnFor({ columns: ['Zone'] }, headers), null)
})

test('half-typed rules are never enforced', () => {
  assert.deepEqual(cleanRules([{ attribute: 'Region' }, { columns: ['Region'] }, null]), [])
  assert.equal(accessFor([{ attribute: '', columns: ['Region'] }], {}, headers).limited, false)
})

test('the editor refuses duplicate or incomplete rules', () => {
  assert.equal(rulesProblem(region), '')
  assert.match(rulesProblem([{ attribute: 'Region', columns: '' }]), /column/)
  assert.match(rulesProblem([...region, { attribute: 'region', columns: 'X' }]), /twice/)
  assert.equal(rulesProblem([{ attribute: '', columns: '' }]), '', 'an empty row is ignored')
})

test('values are stored as a clean list, and clearing removes the key', () => {
  assert.deepEqual(valuesFromText(' West ; north\nWest, '), ['West', 'north'])
  assert.deepEqual(withUserValues({ region: ['X'] }, 'Region', 'West, East'), { Region: ['West', 'East'] })
  assert.deepEqual(withUserValues({ Region: ['X'], Branch: ['Y'] }, 'Region', ''), { Branch: ['Y'] })
  assert.deepEqual(userValues({ rowAccess: { REGION: 'a,b' } }, 'region'), ['a', 'b'])
})

test('described in words for the admin list', () => {
  const rules = [...region, { attribute: 'Branch', columns: 'Branch', missing: 'all' }]
  assert.equal(describeUserAccess({ rowAccess: { Region: ['West', 'North'] } }, rules), 'Region: West, North · Branch: not limited')
  assert.equal(describeUserAccess({ rowAccess: { Region: ['*'] } }, region), 'Region: all')
})

test('each dashboard has its own rules document', () => {
  assert.equal(rowAccessDocId('main'), 'rowAccess')
  assert.equal(rowAccessDocId(''), 'rowAccess')
  assert.equal(rowAccessDocId('sp_1'), 'rowAccess_sp_1')
})

// --- enforced where the data leaves, not on the screen -----------------------

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

test('the sheet API drops rows before they leave, and guards writes', () => {
  const api = read('api/sheets.js')
  assert.ok(api.includes("from '../src/lib/rowAccess.js'"))
  assert.ok(api.includes('withRowAccess('), 'reads are narrowed')
  assert.ok(api.includes('guardRows('), 'writes are checked')
})

test('nobody can give themselves a row-access value', () => {
  const rules = read('firestore.rules')
  assert.ok(rules.includes("request.resource.data.get('rowAccess', null) ==\n            resource.data.get('rowAccess', null)"))
  assert.ok(rules.includes("!('rowAccess' in request.resource.data)"))
})
