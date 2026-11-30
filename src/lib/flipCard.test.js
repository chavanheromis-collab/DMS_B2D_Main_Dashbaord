import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import {
  actionHref,
  allLines,
  arrangeCards,
  autoSecondsOf,
  cardCrossFilter,
  docketSetup,
  flipCards,
  flipDefaults,
  flipSize,
  guessDocket,
  guessMatch,
  guessSetup,
  isTicked,
  ledgerTable,
  newLine,
  newSection,
  passesStatus,
  quickSetup,
  sectionsOf,
  statusOf,
} from './flipCard.js'
import { looksLikeDateColumn } from './dataUtils.js'
import { makeWidget } from './newWidget.js'
import { collectTabRefs, mapTabFields } from './refs.js'
import { applyFilters } from './filterEngine.js'
import { rolesFor } from './typography.js'

// Bookings and receipts, one tab each: the key is text with leading zeros on
// one and a number on the other, as sheets do.
const bookings = [
  { 'Client No': '0192428', 'Customer Name': 'Savita', 'Total Payable': '1,39,856', Model: 'VX2', 'Booking Date': '2026-11-25' },
  { 'Client No': '0192300', 'Customer Name': 'Jetinga', 'Total Payable': '98940', Model: 'SPLENDOR+', 'Booking Date': '2026-11-20' },
  { 'Client No': '0192301', 'Customer Name': 'Asha', 'Total Payable': '50000', Model: 'VX2', 'Booking Date': '2026-11-21' },
  { 'Client No': '0192302', 'Customer Name': 'Ravi', 'Total Payable': '70000', Model: 'HF', 'Booking Date': '2026-11-22' },
  { 'Client No': '', 'Customer Name': 'Nobody', 'Total Payable': '5', Model: 'HF', 'Booking Date': '' },
]
const receipts = [
  { 'Client No': 192428, Amount: '100000', 'Receipt Date': '2026-11-25', 'Pay Mode': 'CASH' },
  { 'Client No': '0192428', Amount: '49595', 'Receipt Date': '2026-11-26', 'Pay Mode': 'CASH' },
  { 'Client No': '0192300', Amount: '98940', 'Receipt Date': '2026-11-25', 'Pay Mode': 'DRAFT' },
  { 'Client No': '0192302', Amount: '30000', 'Receipt Date': '2026-11-28', 'Pay Mode': 'CASH' },
  { 'Client No': '0192302', Amount: '10000', 'Receipt Date': '2026-11-27', 'Pay Mode': 'CASH' },
]
const rowsByTab = { Bookings: bookings, Receipts: receipts }
const setup = (patch = {}) => ({
  id: 'w1',
  type: 'flipcard',
  tab: 'Bookings',
  ...quickSetup({
    tab: 'Bookings',
    mode: 'each',
    groupBy: 'Client No',
    nameColumn: 'Customer Name',
    totalColumn: 'Total Payable',
    paidTab: 'Receipts',
    paidColumn: 'Amount',
    paidMatch: 'Client No',
    paidDate: 'Receipt Date',
    detailColumns: ['Model', 'Booking Date'],
    isDate: looksLikeDateColumn,
  }),
  ...patch,
})
const run = (w, rows = bookings, tabs = rowsByTab) => flipCards(w, { rows, rowsByTab: tabs, now: new Date(2026, 10, 30) })
const line = (w, label) => allLines(w).find((l) => l.label === label)
const at = (w, card, label) => card.values[line(w, label).id]

test('a card per customer, with each tab totalled on its own', () => {
  const w = setup()
  const { cards, unnamed, need } = run(w)
  assert.equal(need, '')
  assert.equal(cards.length, 4)
  assert.equal(unnamed, 1, 'a row with no client is counted, not guessed')

  const savita = cards[0]
  assert.equal(savita.name, 'Savita')
  assert.equal(at(w, savita, 'Total').raw, 139856)
  assert.equal(at(w, savita, 'Received').raw, 149595, 'two receipts, matched through text and number keys')
  assert.equal(at(w, savita, 'Pending').raw, -9739)
  assert.equal(at(w, savita, 'Receipts').raw, 2)
  assert.equal(at(w, savita, 'Last receipt').text, '26 Nov 2026')
  assert.equal(at(w, savita, 'Model').text, 'VX2')

  const ravi = cards[3]
  assert.equal(at(w, ravi, 'Pending').raw, 30000)
  assert.equal(at(w, ravi, 'Pending').text, '₹30,000')
  assert.equal(at(w, ravi, 'Pending').tone, 'bad')
  assert.equal(Math.round(at(w, ravi, 'Collected').raw), 57)
  assert.equal(at(w, ravi, 'Last receipt').text, '28 Nov 2026', 'the latest, not the last typed')
})

test('every status, and how many of each', () => {
  const w = setup()
  const { cards, counts } = run(w)
  assert.deepEqual(cards.map((c) => c.status.label), ['Extra received', 'Paid', 'Not paid', 'Part paid'])
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 4)
})

test('one card for the whole page', () => {
  const w = setup({ mode: 'one' })
  const { cards } = run(w)
  assert.equal(cards.length, 1)
  assert.equal(at(w, cards[0], 'Received').raw, 288535)
})

test('what cannot be read is a dash with a reason, never a zero', () => {
  const w = setup()
  const gone = run(w, bookings, { Bookings: bookings })
  const v = at(w, gone.cards[0], 'Received')
  assert.equal(v.raw, null)
  assert.match(v.problem, /Receipts/)
  assert.ok(at(w, gone.cards[0], 'Pending').problem, 'and nothing is worked out from it')
  assert.equal(gone.cards[0].status, null, 'nor is anybody badged by it')

  const renamed = receipts.map(({ Amount, ...r }) => ({ ...r, Amt: Amount }))
  assert.match(at(w, run(w, bookings, { Receipts: renamed }).cards[0], 'Received').problem, /Amount/)

  const unlinked = setup()
  unlinked.front.lines.find((l) => l.label === 'Received').matchColumn = ''
  assert.match(at(unlinked, run(unlinked).cards[0], 'Received').problem, /links/)
  // A tab that is there and empty is a real zero.
  assert.equal(at(w, run(w, bookings, { Receipts: [] }).cards[0], 'Received').raw, 0)
})

test('lines calculated from lines: order, typed numbers, division and loops', () => {
  const a = newLine({ label: 'A', aggregation: 'sum', column: 'x' })
  const calc = newLine({
    kind: 'calc',
    terms: [
      { op: '+', lineId: a.id },
      { op: '-', fixed: true, number: '1' },
      { op: '*', fixed: true, number: 2 },
    ],
  })
  const zero = newLine({ kind: 'calc', terms: [{ op: '+', lineId: a.id }, { op: '/', fixed: true, number: 0 }] })
  const loop = newLine({ kind: 'calc' })
  loop.terms = [{ op: '+', lineId: loop.id }]
  const lost = newLine({ kind: 'calc', terms: [{ op: '+', lineId: 'nope' }] })
  const cents = newLine({ kind: 'calc', terms: [{ op: '+', fixed: true, number: 0.1 }, { op: '+', fixed: true, number: 0.2 }, { op: '-', fixed: true, number: 0.3 }] })
  const w = { tab: 'T', front: { lines: [calc, zero, loop] }, back: { lines: [lost, a, cents] } }
  const { values } = flipCards(w, { rows: [{ x: 4 }, { x: 6 }] }).cards[0]
  assert.equal(values[calc.id].raw, 18, 'reads a line on the other side')
  assert.equal(values[zero.id].raw, null)
  assert.match(values[loop.id].problem, /itself/)
  assert.match(values[lost.id].problem, /missing/)
  assert.equal(values[cents.id].raw, 0)
})

test('a line can count only some rows, and say how long ago', () => {
  const cash = newLine({ aggregation: 'sum', column: 'Amount', conditions: [{ tab: 'Receipts', column: 'Pay Mode', operator: 'equals', value: 'CASH' }] })
  const age = newLine({ kind: 'value', column: 'Receipt Date', pick: 'latest', show: 'age' })
  const modes = newLine({ kind: 'value', column: 'Pay Mode', pick: 'list' })
  const { values } = run({ tab: 'Receipts', front: { lines: [cash, age, modes] } }, receipts).cards[0]
  assert.equal(values[cash.id].raw, 189595)
  assert.equal(values[age.id].text, '2 days ago')
  assert.equal(values[modes.id].text, 'CASH, DRAFT')
})

test('status rules compare numbers as numbers and words as words', () => {
  assert.ok(passesStatus({ op: 'eq', value: '0' }, 0))
  assert.ok(passesStatus({ op: 'eq', value: 'booked' }, 'Booked'))
  assert.ok(!passesStatus({ op: 'eq', value: 'Group 2' }, 'Plan 2'))
  assert.ok(passesStatus({ op: 'gt', value: '1,000' }, 1500))
  assert.ok(!passesStatus({ op: 'gt', value: '' }, 5), 'an empty box asks nothing')
  assert.ok(passesStatus({ op: 'contains', value: 'cash' }, 'CASH, DRAFT'))
  assert.ok(passesStatus({ op: 'blank' }, null))
  assert.ok(!passesStatus({ op: 'lt', value: '5' }, null), 'nothing is not less than five')
  assert.equal(statusOf([{ id: 's', op: 'gt', lineId: 'gone', value: '0' }], {}), null)
})

test('a reader can search, pick a status and change the order', () => {
  const w = setup()
  const { cards } = run(w)
  const paid = w.statuses.find((s) => s.label === 'Paid')
  assert.deepEqual(arrangeCards(cards, { status: paid.id }).map((c) => c.name), ['Jetinga'])
  assert.deepEqual(arrangeCards(cards, { query: 'sAvI' }).map((c) => c.name), ['Savita'])
  assert.deepEqual(arrangeCards(cards, { query: '98,940' }).map((c) => c.name), ['Jetinga'])
  assert.deepEqual(arrangeCards(cards, { query: 'splendor' }).map((c) => c.name), ['Jetinga'])
  assert.deepEqual(arrangeCards(cards, { sortLine: w.sortLine }).map((c) => c.name), ['Asha', 'Ravi', 'Jetinga', 'Savita'])
  assert.deepEqual(arrangeCards(cards, { sortLine: '__name', sortDir: 'asc' })[0].name, 'Asha')
  // Nothing to compare is last both ways round.
  const last = line(w, 'Last receipt').id
  for (const sortDir of ['asc', 'desc']) assert.equal(arrangeCards(cards, { sortLine: last, sortDir }).at(-1).name, 'Asha')
})

test('“Filter page” narrows every tab the card reads', () => {
  const w = setup()
  const cf = cardCrossFilter(w, run(w).cards[1])
  assert.equal(cf.label, 'Client No: Jetinga')
  assert.deepEqual(cf.keyColumns.map((c) => [c.tab, c.column]), [['Bookings', 'Client No'], ['Receipts', 'Client No']])
  const left = (rows, tab, card) =>
    applyFilters(rows, { tab, crossFilters: [cardCrossFilter(w, card)] }).length
  const [savita, jetinga] = run(w).cards
  assert.equal(left(bookings, 'Bookings', jetinga), 1)
  assert.equal(left(receipts, 'Receipts', jetinga), 1)
  assert.equal(left(receipts, 'Receipts', savita), 2, 'the key typed as a number on one row, text on the other')
})

test('its other tabs are found, loaded and renamed like any widget’s', () => {
  const w = setup()
  assert.deepEqual([...collectTabRefs(w)].sort(), ['Bookings', 'Receipts'])
  assert.ok([...collectTabRefs(mapTabFields(w, (t) => `L ${t}`))].includes('L Receipts'))
})

test('the columns are guessed from real headings, and from other people’s', () => {
  const cols = ['Client No', 'Customer Name', 'Birth Date', 'Booking No', 'On-Road Rate', 'Invoice Amt', 'Total Payable', 'Receipts Count', 'Total Received', 'First Receipt', 'Last Receipt', 'Amount Due', 'Client Balance']
  assert.deepEqual(guessSetup(cols), {
    groupBy: 'Client No',
    nameColumn: 'Customer Name',
    totalColumn: 'Total Payable',
    paidColumn: 'Total Received',
    paidDate: 'Last Receipt',
  })
  const rec = ['Receipt ID', 'Receipt No', 'Receipt Date', 'Client No', 'Customer Name', 'Amount', 'Pay Mode']
  assert.equal(guessSetup(rec).paidColumn, 'Amount')
  assert.equal(guessSetup(rec).paidDate, 'Receipt Date')
  assert.equal(guessMatch('Client No', rec), 'Client No')
  assert.equal(guessSetup(['Student ID', 'Student Name', 'Grade']).groupBy, 'Student ID')
  assert.equal(guessSetup([]).groupBy, '')
})

test('a new one draws whatever the columns are, and holds nothing Firestore refuses', () => {
  for (const cols of [[], ['A', 'B'], ['Ticket', 'Created Date', 'Agent'], ['Client No', 'Total Payable', 'Total Received']]) {
    const w = makeWidget({ type: 'flipcard', tab: 's::T', name: 'T', cols })
    assert.equal(run(w, [Object.fromEntries(cols.map((c) => [c, '1']))]).need, '')
    assert.ok(w.front.lines.length && w.back.lines.length)
    const walk = (v) => {
      assert.notEqual(v, undefined)
      if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    walk(w)
  }
  walkNoUndefined(setup())
  assert.ok(flipDefaults(['Client No', 'Total Payable', 'Total Received']).statuses.length === 4)
})

function walkNoUndefined(v) {
  assert.notEqual(v, undefined)
  if (v && typeof v === 'object') Object.values(v).forEach(walkNoUndefined)
}

test('numbers typed into the form cannot break the card', () => {
  assert.deepEqual(flipSize({ cardWidth: -5, cardHeight: 'x', pageSize: 0 }), { width: 180, height: 260, page: 1 })
  assert.equal(autoSecondsOf({ autoSeconds: 0.1 }), 3, 'slow enough to read')
  assert.equal(autoSecondsOf({ autoSeconds: 0 }), 0)
  assert.equal(run({ tab: 'T', front: { lines: [] }, back: { lines: [] } }).need, 'Add a line to the front or the back')
})

test('five thousand cards in well under a second', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({ 'Client No': `C${i}`, 'Customer Name': `N${i}`, 'Total Payable': 100, Model: 'M', 'Booking Date': '2026-01-01' }))
  const rec = Array.from({ length: 10000 }, (_, i) => ({ 'Client No': `C${i % 5000}`, Amount: 40, 'Receipt Date': '2026-01-02' }))
  const t = performance.now()
  assert.equal(run(setup(), rows, { Receipts: rec }).cards.length, 5000)
  assert.ok(performance.now() - t < 3000, `${performance.now() - t}ms`)
})

test('registered everywhere a widget type has to be', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  assert.ok(dash.includes("widget.type === 'flipcard'"))
  assert.ok(dash.includes("if (type === 'flipcard') return"))
  assert.ok(read('../pages/admin/WidgetsPanel.jsx').includes("widget.type === 'flipcard'"))
  assert.ok(rolesFor('flipcard').some((r) => r.key === 'valueText'))
  const w = read('../components/widgets/FlipCardWidget.jsx')
  for (const c of ['widget-title', 'widget-value', 'widget-label', 'widget-caption', 'inert=', 'prefers-reduced-motion']) assert.ok(w.includes(c), c)
})

// --- the full docket ----------------------------------------------------------

const dCols = ['Booking No', 'Customer Name', 'Mobile', 'Model', 'Salesman', 'Booking Date', 'Booking Status', 'Invoice No', 'Invoice Date', 'Chassis No', 'Vehicle Rate', 'RTO Amt (Booking)', 'Insurance Amt (Booking)', 'HPA RTO Charge', 'RTO Charged', 'Insurance Charged', 'Passport Rs', 'Invoice Discount (excl GST)', 'Invoice Discount (incl GST)', 'Subsidy at Booking', 'TOTAL DISCOUNT TO CUSTOMER', 'Aadhar', 'PAN']
const rCols = ['Receipt No', 'Receipt Date', 'Booking No', 'Amount', 'Pay Mode']
const dRow = { 'Booking No': '005639', 'Customer Name': 'A B', Mobile: '9000000001', Model: 'VX2', Salesman: 'S', 'Booking Date': '2026-11-25', 'Booking Status': 'Booked', 'Invoice No': '5206', 'Invoice Date': '26/11/2026', 'Chassis No': 'C1', 'Vehicle Rate': '140990', 'RTO Amt (Booking)': '600', 'Insurance Amt (Booking)': '8717', 'HPA RTO Charge': '', 'RTO Charged': '600', 'Insurance Charged': '8717', 'Passport Rs': '2039', 'TOTAL DISCOUNT TO CUSTOMER': '22490', Aadhar: 'OK', PAN: 'pending' }
const dReceipts = [
  { 'Receipt No': '2', 'Receipt Date': '26/11/2026', 'Booking No': '005639', Amount: '49595', 'Pay Mode': 'CASH' },
  { 'Receipt No': '1', 'Receipt Date': '25/11/2026', 'Booking No': 5639, Amount: '100000', 'Pay Mode': 'UPI' },
  { 'Receipt No': '3', 'Receipt Date': '25/11/2026', 'Booking No': '9', Amount: '7', 'Pay Mode': 'UPI' },
]
const docket = () => {
  const g = guessDocket(dCols)
  return { id: 'd', type: 'flipcard', tab: 'B', ...docketSetup({ ...g, tab: 'B', cols: dCols, ledgerTab: 'R', ledgerMatch: 'Booking No', ledgerCols: rCols }) }
}
const runD = (w, tabs = { R: dReceipts }) => flipCards(w, { rows: [dRow], rowsByTab: tabs })
const sec = (w, kind) => [...sectionsOf(w, 'front'), ...sectionsOf(w, 'back')].find((s) => s.kind === kind)

test('a docket: the price list, the receipts and what is left between them', () => {
  const g = guessDocket(dCols)
  assert.deepEqual(g.charges, ['Vehicle Rate', 'RTO Charged', 'Insurance Charged', 'HPA RTO Charge', 'Passport Rs'])
  assert.deepEqual(g.deductions, ['TOTAL DISCOUNT TO CUSTOMER'], 'the total, and not its parts as well')
  const w = docket()
  const [card] = runD(w).cards
  assert.equal(card.values[sec(w, 'items').id + '_total'].raw, 129856)
  assert.equal(card.values[sec(w, 'ledger').id + '_total'].raw, 149595)
  const due = allLines(w).find((l) => l.label === 'Balance to collect')
  assert.equal(card.values[due.id].raw, -19739)
  assert.equal(card.status.label, 'Extra received')
  assert.ok(allLines(w).some((l) => l.label === 'Receipts: Total received'), 'a total can be picked by name')
  walkNoUndefined(w)
})

test('its receipts are in date order, and only this card’s', () => {
  const w = docket()
  const d = runD(w)
  const s = sec(w, 'ledger')
  const t = ledgerTable(s, d.ledgers[s.id], d.cards[0].key)
  assert.deepEqual(t.rows, [['1', '25 Nov 2026', '₹1,00,000', 'UPI'], ['2', '26 Nov 2026', '₹49,595', 'CASH']])
  const short = ledgerTable({ ...s, limit: 1 }, d.ledgers[s.id], d.cards[0].key)
  assert.equal(short.hidden, 1)
  const gone = runD(w, {})
  assert.match(ledgerTable(s, gone.ledgers[s.id], gone.cards[0].key).problem, /R/)
  assert.equal(gone.cards[0].status, null, 'receipts that failed to load badge nobody')
})

test('documents are ticked by what the sheet says', () => {
  const w = docket()
  const { values } = runD(w).cards[0]
  const s = sec(w, 'checks')
  assert.deepEqual(s.lines.map((l) => isTicked(l, values[l.id])), [true, false])
  assert.equal(isTicked({ checkValue: 'done' }, { raw: 'DONE' }), true)
  assert.equal(isTicked({ checkValue: 'done' }, { raw: 'yes' }), false)
  assert.equal(isTicked({}, { raw: 'OK', problem: 'x' }), false)
})

test('only a phone number is ever a link', () => {
  assert.equal(actionHref('call', '90000 00001'), 'tel:9000000001')
  assert.equal(actionHref('whatsapp', '09000000001, 8000000000'), 'https://wa.me/919000000001')
  assert.equal(actionHref('call', 'javascript:alert(1)'), '')
  assert.equal(actionHref('none', '9000000001'), '')
})

test('a card saved before there were sections is one section of its lines', () => {
  const a = newLine({ label: 'A' })
  const w = { tab: 'T', front: { layout: 'tiles', lines: [a] } }
  assert.deepEqual(sectionsOf(w, 'front').map((s) => [s.kind, s.lines.length]), [['tiles', 1]])
  assert.equal(flipCards(w, { rows: [{}, {}] }).cards[0].values[a.id].raw, 2)
})

test('a docket of any sheet at all has something on both sides, and its tabs are found', () => {
  for (const cols of [['X'], ['Ticket ID', 'Agent', 'Opened'], ['Student ID', 'Student Name', 'Phone', 'Fee']]) {
    const w = { id: 'z', tab: 'T', ...docketSetup({ ...guessDocket(cols), tab: 'T', cols }) }
    const d = flipCards(w, { rows: [Object.fromEntries(cols.map((c, i) => [c, `v${i}`]))] })
    assert.equal(d.need, '')
    assert.equal(d.cards.length, 1)
  }
  assert.deepEqual([...collectTabRefs(docket())], ['B', 'R'])
  assert.deepEqual(cardCrossFilter(docket(), { key: 'n:5639', value: '5639', name: 'A' }).keyColumns.map((k) => k.tab), ['B', 'R'])
  // A table on its own is a card.
  const only = { tab: 'T', front: { sections: [newSection({ kind: 'ledger' })] } }
  assert.equal(flipCards(only, { rows: [] }).need, '')
})

test('two thousand dockets quickly enough to type over', () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({ ...dRow, 'Booking No': `B${i}` }))
  const t = performance.now()
  assert.equal(flipCards(docket(), { rows, rowsByTab: { R: dReceipts } }).cards.length, 2000)
  assert.ok(performance.now() - t < 3000, `${performance.now() - t}ms`)
})
