// The Look tab, widget by widget: every setting it offers has to reach
// something the widget actually draws.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { needsLightText, resolveStyle, styleClass, surfaceLuminance } from './widgetStyle.js'
import { isStarterColor, ownAccent, withOwnAccent } from './pageThemes.js'
import { rolesFor } from './typography.js'

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
const css = read('../index.css')

// --- light or dark text -----------------------------------------------------

test('a background the admin picked decides light or dark text', () => {
  // The real case: a dark theme with a pale pink typed over it.
  assert.equal(resolveStyle({ theme: 'graphite', bg: '#b6a5a5' }).invert, false)
  assert.equal(styleClass({ theme: 'graphite', bg: '#b6a5a5' }).includes('card-invert'), false)
  // And the other way round: no theme, a dark colour, nobody ticked a box.
  assert.equal(resolveStyle({ bg: '#101014' }).invert, true)
  assert.ok(styleClass({ bg: '#101014' }).includes('card-invert'))
})

test('a choice made by hand still wins over the background', () => {
  assert.equal(resolveStyle({ bg: '#FFFFFF', invert: true }).invert, true)
  assert.equal(resolveStyle({ bg: '#000000', invert: false }).invert, false)
})

test('a surface that cannot be judged changes nothing', () => {
  // Transparent and translucent take their darkness from behind them.
  assert.equal(resolveStyle({ theme: 'dark', bg: 'transparent' }).invert, true)
  assert.equal(resolveStyle({ theme: 'graphite', bg: 'rgba(255,255,255,0.4)' }).invert, true)
  assert.equal(surfaceLuminance('rgba(0,0,0,0.5)'), null)
  // A theme on its own keeps exactly what it had.
  assert.equal(resolveStyle({ theme: 'midnight' }).invert, true)
  assert.equal(resolveStyle({ theme: 'linen' }).invert, undefined)
})

test('the threshold sits where white starts to out-read near-black', () => {
  assert.equal(needsLightText('#ffffff'), false)
  assert.equal(needsLightText('#ee5858'), false)
  assert.equal(needsLightText('#1C1F26'), true)
  assert.equal(needsLightText('#7c3aed'), true)
  assert.equal(needsLightText('#fff'), false)
  assert.equal(needsLightText('rgb(15, 23, 42)'), true)
  assert.equal(needsLightText('not a colour'), null)
})

// --- the accent ---------------------------------------------------------------

test('the accent paints a widget nobody gave a colour', () => {
  const w = { type: 'kpi', color: '#4F46E5', style: { accent: '#E11D48' } }
  assert.equal(withOwnAccent(w).color, '#E11D48')
  assert.equal(withOwnAccent({ type: 'gauge', style: { accent: '#0F766E' } }).color, '#0F766E')
  // A theme's own accent counts as the widget's.
  assert.equal(withOwnAccent({ type: 'pivot', style: { theme: 'mint' } }).color, '#0F766E')
})

test('a colour picked in Setup keeps winning', () => {
  const w = { type: 'kpi', color: '#ffffff', style: { accent: '#000000' } }
  assert.equal(withOwnAccent(w), w)
  assert.equal(isStarterColor('#ffffff'), false)
  assert.equal(isStarterColor('#4F46E5'), true)
  assert.equal(isStarterColor(''), true)
})

test('"none" is not a colour, and nothing set changes nothing', () => {
  const none = { type: 'kpi', color: '#4F46E5', style: { accent: 'transparent' } }
  assert.equal(withOwnAccent(none), none)
  assert.equal(ownAccent(none), null)
  const plain = { type: 'kpi', color: '#4F46E5' }
  assert.equal(withOwnAccent(plain), plain)
})

test('the page draws widgets in their accent', () => {
  const dash = read('../pages/Dashboard.jsx')
  // The accent first, so the page's palette leaves it alone.
  assert.ok(dash.includes('const own = withEffectiveControls(withOwnAccent(w))'))
  assert.ok(dash.includes('withLookPalette(own, look, lookState.themeForce)'))
})

// --- each kind of text --------------------------------------------------------

test('a role setting beats the broader rules that used to swallow it', () => {
  for (const rule of [
    '.wtitle-ink :where(.widget-title, .widget-heading) { color: var(--wtitle-text) !important; }',
    '.wvalue-ink :where(.widget-value, tbody td) { color: var(--wvalue-text) !important; }',
    '.wlabel-weight :where(.widget-label, thead th) { font-weight: var(--wlabel-weight) !important; }',
    '.wcaption-size :where(.widget-caption) { font-size: var(--wcaption-size) !important; }',
  ]) {
    assert.ok(css.includes(rule), rule)
  }
  // SVG figures are painted with fill.
  assert.ok(css.includes('.wvalue-ink :where(.widget-svg.widget-value) { fill: var(--wvalue-text) !important; }'))
})

test('hiding the title reaches the widgets that draw it differently', () => {
  assert.match(css, /\.chrome-no-title \.widget-heading,/)
  assert.match(css, /\.chrome-no-title \.kpi-card \.widget-label \{/)
})

test('every widget offered Values and Names marks them', () => {
  const files = {
    gauge: read('../components/widgets/AnalyticsWidgets.jsx'),
    bullet: read('../components/widgets/MetricWidgets.jsx'),
    stat: read('../components/widgets/MetricWidgets.jsx'),
    movers: read('../components/widgets/MetricWidgets.jsx'),
    scorecard: read('../components/widgets/MoreWidgets.jsx'),
    countdown: read('../components/widgets/CanvasWidgets.jsx'),
    kpi: read('../components/widgets/KpiWidget.jsx'),
  }
  for (const [type, src] of Object.entries(files)) {
    const keys = rolesFor(type).map((r) => r.key)
    assert.ok(keys.includes('valueText') && keys.includes('labelText'), type)
    assert.ok(src.includes('widget-value'), `${type} marks its figures`)
    assert.ok(src.includes('widget-label'), `${type} marks its names`)
  }
  // And the gauge's heading, caption and the KPI's small print.
  assert.ok(files.gauge.includes('className="widget-heading text-[14px]'))
  assert.ok(files.gauge.includes('className="widget-caption mt-0.5'))
  assert.ok((files.kpi.match(/widget-caption/g) || []).length >= 4)
})

test('a note that is not a card still takes the Look', () => {
  const canvas = read('../components/widgets/CanvasWidgets.jsx')
  // Callout and banner read the card's properties, with their own look
  // as the fallback for each.
  assert.ok(canvas.includes('backgroundColor: `var(--card-bg, ${tone.bg})`'))
  assert.ok(canvas.includes("borderRadius: 'var(--card-radius, 1rem)'"))
  assert.ok(canvas.includes('widget-heading text-sm font-semibold uppercase'))
})

test('the editor offers only what the widget draws', () => {
  const editor = read('../pages/admin/StyleEditor.jsx')
  assert.ok(editor.includes('{chrome.map((t) => ('))
  assert.ok(editor.includes('{roles.length > 0 && ('))
  assert.ok(editor.includes('Use the accent instead'))
  assert.ok(editor.includes('checked={Boolean(resolved?.invert)}'))
})
