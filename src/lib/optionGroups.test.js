// Grouping a joined dropdown by one of its columns -- see lib/optionGroups.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  effectiveControl,
  effectiveControls,
  groupingOf,
  headedGroups,
  optionGroups,
  shortOption,
  withEffectiveControls,
} from './optionGroups.js'
import { controlOptions } from './pageControls.js'
import { optionLabeller } from './optionStats.js'
import { applyFilters } from './filterEngine.js'

const TAB = 's1::STOCK'
const rows = [
  { Variant: 'Disc', Color: 'Red' },
  { Variant: 'Disc', Color: 'Red' },
  { Variant: 'Drum', Color: 'Red' },
  { Variant: 'Disc', Color: 'Blue' },
  { Variant: 'Drum', Color: 'Black' },
]
// The shape of the real "SKU" control: Variant joined with Color by "-".
const sku = (groupBy, extra = {}) => ({
  id: 'sku',
  kind: 'select',
  tab: TAB,
  label: 'SKU',
  column: 'Variant',
  columns: ['Variant', 'Color'],
  join: '-',
  optionStat: { kind: 'count' },
  groupBy,
  ...extra,
})

test('ungrouped, every combination is its own value', () => {
  assert.deepEqual(controlOptions(sku(null), rows), ['Disc-Blue', 'Disc-Red', 'Drum-Black', 'Drum-Red'])
})

test('merged: one colour, counted across every variant', () => {
  const c = effectiveControl(sku({ mode: 'merge', column: 'Color' }))
  assert.equal(c.column, 'Color')
  assert.deepEqual(c.columns, [])
  const options = controlOptions(c, rows)
  assert.deepEqual(options, ['Black', 'Blue', 'Red'])
  assert.equal(optionLabeller(c, rows)('Red'), 'Red (3)', 'two Disc and one Drum')
  // And picking it filters every red row, whatever the variant.
  const out = applyFilters(rows, { tab: TAB, filters: [c], values: { sku: 'Red' } })
  assert.equal(out.length, 3)
})

test('headings: every combination kept, under its variant, with the variant’s total', () => {
  const c = sku({ mode: 'heading', column: 'Variant' })
  assert.equal(effectiveControl(c), c, 'headings change nothing about what is filtered')
  const options = controlOptions(c, rows)
  const groups = headedGroups(c, options, rows)
  assert.deepEqual(
    groups.map((g) => [g.heading, g.options.map(g.labelOf)]),
    [
      ['Disc (3)', ['Blue (1)', 'Red (2)']],
      ['Drum (2)', ['Black (1)', 'Red (1)']],
    ]
  )
  // Grouped by colour instead: the colours become the headings.
  const byColour = optionGroups(sku({ mode: 'heading', column: 'Color' }), options, rows)
  assert.deepEqual(byColour.map((g) => g.group), ['Black', 'Blue', 'Red'])
})

test('only a joined control, by one of its own columns, can be grouped', () => {
  assert.equal(groupingOf(sku({ mode: 'merge', column: 'Model' })), null)
  assert.equal(groupingOf({ ...sku({ mode: 'merge', column: 'Color' }), columns: [] }), null)
  assert.equal(groupingOf(sku({ mode: 'sideways', column: 'Color' })), null)
  assert.equal(optionGroups(sku(null), ['x'], rows), null)
})

test('a short label takes the heading’s part out, and leaves anything odd alone', () => {
  const c = sku(null)
  assert.equal(shortOption('Disc-Red', 'Disc', c), 'Red')
  assert.equal(shortOption('Disc-Red', 'Nope', c), 'Disc-Red')
})

test('the same objects back when nothing is grouped', () => {
  const list = [sku(null), { id: 'x', kind: 'select', column: 'A' }]
  assert.equal(effectiveControls(list), list)
  const w = { id: 'w', controls: list }
  assert.equal(withEffectiveControls(w), w)
  const merged = withEffectiveControls({ id: 'w', controls: [sku({ mode: 'merge', column: 'Color' })] })
  assert.equal(merged.controls[0].column, 'Color')
})

test('the page uses the effective controls, the stored ones are untouched, and every list draws headings', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const dash = read('../pages/Dashboard.jsx')
  assert.ok(dash.includes('const pageControls = useMemo(() => effectiveControls(normalizeControls(page)), [page])'))
  assert.ok(dash.includes('withEffectiveControls(withOwnAccent(w))'))
  // In-place edits save from the page as stored, never from the merged copy.
  assert.ok(dash.includes('const controls = (page.controls || []).map((c) => (c.id === controlId ? { ...c, ...clean } : c))'))
  assert.ok(read('../components/ControlBar.jsx').includes('<optgroup key={g.group} label={g.heading}>'))
  assert.ok(read('../components/ControlBar.jsx').includes('groupsOf={(opts) => headedGroups(control, opts, listRows, dateOrder)}'))
  assert.ok(read('../components/WidgetControls.jsx').includes('headedGroups(control, options, rows, dateOrder)'))
  assert.ok(read('../components/widgets/FilterPanelWidget.jsx').includes('headedGroups(control, options, rows, dateOrder)'))
  assert.ok(read('../pages/admin/ControlsPanel.jsx').includes('label="Group the values"'))
})

test('a column listed twice is joined once -- "Disc-Red", not "Disc-Disc-Red"', async () => {
  const { shownValue } = await import('./dataUtils.js')
  const real = sku(null, { columns: ['Variant', 'Variant', 'Color'] })
  assert.equal(shownValue(rows[0], real), 'Disc-Red')
  assert.deepEqual(controlOptions(real, rows), ['Disc-Blue', 'Disc-Red', 'Drum-Black', 'Drum-Red'])
  const heads = headedGroups({ ...real, groupBy: { mode: 'heading', column: 'Variant' } }, controlOptions(real, rows), rows)
  assert.deepEqual(heads[0].options.map(heads[0].labelOf), ['Blue (1)', 'Red (2)'])
})

test('joining switched off: the list and the filter both read the one column', async () => {
  const { shownValue } = await import('./dataUtils.js')
  const off = sku(null, { concat: false })
  assert.equal(shownValue(rows[0], off), 'Disc')
  assert.deepEqual(controlOptions(off, rows), ['Disc', 'Drum'])
  assert.equal(applyFilters(rows, { tab: TAB, filters: [off], values: { sku: 'Disc' } }).length, 3)
})

// --- clicking a heading ------------------------------------------------------------

test('a dropdown holding a heading filters everything under it, on the page and in a widget', async () => {
  const { groupToken } = await import('./groupToken.js')
  const { applyWidgetControls } = await import('./widgetControls.js')
  const c = sku({ mode: 'heading', column: 'Variant' })
  const page = applyFilters(rows, { tab: TAB, filters: [c], values: { sku: groupToken('Disc') } })
  assert.deepEqual(page.map((r) => r.Color), ['Red', 'Red', 'Blue'], 'every Disc, whatever its colour')
  const widget = applyWidgetControls(rows, [c], { sku: groupToken('Drum') })
  assert.deepEqual(widget.map((r) => r.Color), ['Red', 'Black'])
  // A multi-choice control can hold one too, beside ordinary values.
  const mixed = applyFilters(rows, { tab: TAB, filters: [{ ...c, kind: 'multi' }], values: { sku: [groupToken('Drum'), 'Disc-Blue'] } })
  assert.equal(mixed.length, 3)
})

test('clicking a heading: ticks all of it, or clears it; one value holds the heading', async () => {
  const { toggleHeading, headingOn } = await import('./optionGroups.js')
  const multi = sku({ mode: 'heading', column: 'Variant' }, { kind: 'multi' })
  const groups = headedGroups(multi, controlOptions(multi, rows), rows)
  const disc = groups[0]
  let value = toggleHeading(multi, ['Drum-Red'], disc)
  assert.deepEqual(value, ['Drum-Red', 'Disc-Blue', 'Disc-Red'])
  assert.equal(headingOn(value, disc), true)
  value = toggleHeading(multi, value, disc)
  assert.deepEqual(value, ['Drum-Red'], 'clicked again: that heading cleared, the rest kept')
  const single = sku({ mode: 'heading', column: 'Variant' })
  const token = toggleHeading(single, '', disc)
  assert.equal(token, disc.token)
  assert.equal(headingOn(token, disc), true)
  assert.equal(toggleHeading(single, token, disc), '', 'clicked again: cleared')
})

test('a picked heading is never listed as a stray value, and reads as words', async () => {
  const { groupToken } = await import('./groupToken.js')
  const { valueText } = await import('./printView.js')
  const c = sku({ mode: 'heading', column: 'Variant' })
  assert.equal(controlOptions(c, rows, 'DMY', groupToken('Disc')).some((o) => o.startsWith('@@')), false)
  assert.equal(valueText(groupToken('Disc')), 'all Disc')
  assert.equal(valueText([groupToken('Disc'), 'Drum-Red']), 'all Disc, Drum-Red')
})

test('every grouped list lets the heading be picked', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.ok(read('../components/ControlBar.jsx').includes('<option value={g.token}>All {g.heading}</option>'))
  assert.ok(read('../components/ControlBar.jsx').includes('onChange(toggleHeading(control, value, headingAt.get(opt)))'))
  assert.ok(read('../components/WidgetControls.jsx').includes('<option value={g.token}>All {g.heading}</option>'))
  assert.ok(read('../components/widgets/FilterPanelWidget.jsx').includes('onChange(toggleHeading(control, value, headingAt.get(option)))'))
})
