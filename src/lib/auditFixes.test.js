import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

// ---------------------------------------------------------------------
// What a whole-project audit found, kept found
// ---------------------------------------------------------------------
// Each of these was a bug that compiled, passed every other test and
// showed on screen only as a number that did not move, or a page that
// felt slow. None of them can be seen by running a widget on fixed rows,
// so they are pinned where they were fixed.

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

// --- numbers that did not move ----------------------------------------------

test('a pivot redraws when its date grouping or date order changes', () => {
  const src = read('components/widgets/AnalyticsWidgets.jsx')
  assert.ok(src.includes('widget.maxCols, widget.buckets, dateOrder, ]'), 'the matrix')
  assert.ok(src.includes('widget.maxRows, widget.buckets, dateOrder, measures, measureRows, ]'), 'the totals tree')
})

test('a pivot redraws when its sort-by column or reducer changes', () => {
  const src = read('components/widgets/AnalyticsWidgets.jsx')
  assert.ok(src.includes('widget.sort, widget.sortColumn, widget.sortReducer,'))
})

test('a chart regroups when the page switches date order', () => {
  const src = read('components/widgets/ChartWidget.jsx')
  assert.ok(src.includes('[caps.binned, source, widget, type, dateOrder]'))
  assert.ok(src.includes('[widget, type, caps.binned, source, unfilteredRows, dateOrder]'))
})

test('"Today" shown in a date picker left open overnight moves to the new day', () => {
  const src = read('components/DateRange.jsx')
  assert.ok(src.includes('const range = dateWindow(v, { fyStart })'))
  assert.equal(src.includes('useMemo(() => dateWindow('), false)
})

test('a widget that moved without resizing is remembered where it now is', () => {
  const src = read('pages/Dashboard.jsx')
  assert.ok(src.includes('near(was.left, layout?.left) && near(was.top, layout?.top)'))
})

// --- a page that felt slow --------------------------------------------------

test('the canvas keeps its scale between renders', () => {
  // A new object every render redid every box and re-rendered the page.
  const src = read('components/WidgetCanvas.jsx')
  assert.ok(src.includes('const scale = useMemo(() => (phone ? { x: 1, y: 1 } : scaleFor(width)), [phone, width])'))
})

test('a flow keeps its settings between renders', () => {
  const src = read('components/widgets/FlowWidget.jsx')
  assert.ok(src.includes('const flow = useMemo(() => ({ ...DEFAULT_FLOW, ...(widget.flow || {}) }), [widget.flow])'))
})

test('reset and saved views keep their identity, so the button handler does too', () => {
  const src = read('pages/Dashboard.jsx')
  assert.ok(src.includes('const resetFilters = useCallback(() => {'))
  assert.ok(src.includes('const applyView = useCallback((view) => {'))
})

test('empty lists are one list, not a new one each render', () => {
  assert.ok(read('components/widgets/LeaderboardWidget.jsx').includes('const metrics = widget.metrics || NO_METRICS'))
  assert.ok(read('components/widgets/TableWidget.jsx').includes('widget.downloadColumns || NO_COLUMNS : NO_COLUMNS'))
})
