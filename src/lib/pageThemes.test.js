import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  DENSITIES,
  PAGE_THEMES,
  THEME_MOODS,
  applyPageTheme,
  lookOf,
  pageThemeOf,
  styleWithLook,
  themeTweaks,
  withLookPalette,
  lookClass,
  lookVars,
} from './pageThemes.js'
import { resolveStyle } from './widgetStyle.js'

// ---------------------------------------------------------------------
// Ten page themes that turn every widget
// ---------------------------------------------------------------------

// --- each theme is finished, and readable ---------------------------------

const rgb = (hex) => {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
}
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('there are twenty-three, across every mood asked for', () => {
  assert.equal(PAGE_THEMES.length, 23)
  assert.deepEqual(THEME_MOODS, ['Simple', 'Light Colours', 'Professional', 'Luxurious', 'Attractive', 'Aesthetic'])
  for (const mood of THEME_MOODS) {
    assert.ok(PAGE_THEMES.some((t) => t.mood === mood), `no ${mood} theme`)
  }
  assert.equal(new Set(PAGE_THEMES.map((t) => t.value)).size, 23, 'each has its own id')
})

test('every theme sets the whole page, not a part of it', () => {
  for (const t of PAGE_THEMES) {
    assert.ok(t.label && t.hint && t.swatch.length === 3, t.value)
    assert.equal(t.background.mode, 'gradient', `${t.value} ground`)
    assert.ok(['light', 'dark'].includes(t.background.textMode), `${t.value} pins its heading colour`)
    for (const key of ['cardBg', 'cardBorder', 'cardRadius', 'gapX', 'gapY', 'chartVisuals']) {
      assert.ok(t.design[key] !== undefined, `${t.value} design.${key}`)
    }
    for (const key of ['bg', 'borderColor', 'radius', 'accent', 'font', 'text', 'textMuted']) {
      assert.ok(t.style[key] !== undefined, `${t.value} style.${key}`)
    }
    // Its own tinted shadow, and a word on whether it is a dark page.
    assert.ok(typeof t.shadow === 'string' && t.shadow.includes('rgba('), `${t.value} shadow`)
    assert.equal(typeof t.dark, 'boolean', `${t.value} dark`)
    assert.equal(t.palette.length, 8, `${t.value} has a full chart palette`)
    assert.equal(new Set(t.palette.map((c) => c.toLowerCase())).size, 8, `${t.value} palette repeats a colour`)
  }
})

test('a dark ground has light heading text, and a light ground dark', () => {
  for (const t of PAGE_THEMES) {
    const ground = lum(t.background.gradientFrom) + lum(t.background.gradientTo)
    if (t.background.textMode === 'dark') assert.ok(ground / 2 > 0.5, `${t.value}: dark text on a dark ground`)
  }
})

test('a dark card inverts its text; a light one does not', () => {
  for (const t of PAGE_THEMES) {
    const dark = lum(t.style.bg) < 0.2
    assert.equal(t.style.invert === true, dark, `${t.value}: invert must follow the card`)
    assert.equal(t.dark, dark, `${t.value}: the dark flag must follow the card`)
  }
})

// --- lovable, not loud ---------------------------------------------------------

const hsl = (hex) => {
  const [r, g, b] = rgb(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  return { s, l }
}

test('a light page stands on a pale, quiet ground', () => {
  // The loud versions -- a saturated violet sky, an orange sunset behind
  // every chart -- were the ones asked to go. A light theme's ground is a
  // tint, not a colour.
  for (const t of PAGE_THEMES.filter((th) => !th.dark)) {
    for (const c of [t.background.gradientFrom, t.background.gradientTo]) {
      assert.ok(hsl(c).l >= 0.9, `${t.value}: ${c} is too strong for a ground`)
    }
  }
})

test('no chart colour is neon', () => {
  for (const t of PAGE_THEMES) {
    for (const c of t.palette) {
      const { s, l } = hsl(c)
      assert.ok(!(s > 0.85 && l > 0.35 && l < 0.65), `${t.value}: ${c} is a shout, not a colour`)
    }
  }
})

test('text a theme sets is readable on its own cards', () => {
  // WCAG AA for body text. A luxurious page that cannot be read is not one.
  for (const t of PAGE_THEMES) {
    if (!t.style.text || !t.style.bg.startsWith('#')) continue
    assert.ok(contrast(t.style.text, t.style.bg) >= 4.5, `${t.value}: text ${contrast(t.style.text, t.style.bg).toFixed(2)}:1`)
    if (t.style.textMuted) {
      assert.ok(contrast(t.style.textMuted, t.style.bg) >= 3, `${t.value}: muted text too faint`)
    }
  }
})

test('the accent stands out from the card it sits on', () => {
  for (const t of PAGE_THEMES) {
    if (!t.style.bg.startsWith('#')) continue
    assert.ok(contrast(t.style.accent, t.style.bg) >= 2.5, `${t.value}: accent ${contrast(t.style.accent, t.style.bg).toFixed(2)}:1`)
  }
})

// --- no theme is the page as it was ------------------------------------------

test('a page with no theme is drawn exactly as before', () => {
  assert.equal(lookOf({}), null)
  assert.equal(lookOf({ pageTheme: 'nonsense' }), null)
  const style = { bg: '#fff' }
  assert.equal(styleWithLook(style, null), style)
  const w = { id: 'w' }
  assert.equal(withLookPalette(w, null), w)
})

// --- a theme turns the widgets -----------------------------------------------

const aurum = lookOf({ pageTheme: 'aurum' })

test('an unstyled widget wears the theme whole', () => {
  const s = resolveStyle(styleWithLook({}, aurum))
  assert.equal(s.accent, aurum.accent)
  assert.equal(s.font, 'serif')
  assert.equal(s.invert, true)
})

test('a widget styled by hand keeps what it set, and wears the theme for the rest', () => {
  const s = styleWithLook({ accent: '#FF0000' }, aurum)
  assert.equal(s.accent, '#FF0000')
  assert.equal(s.bg, aurum.style.bg)
})

test('a widget that chose its own card look keeps that look whole', () => {
  const own = { theme: 'midnight' }
  assert.equal(styleWithLook(own, aurum), own)
})

test('"apply to every widget" makes the whole page the theme, no exceptions', () => {
  assert.deepEqual(styleWithLook({ theme: 'midnight', accent: '#FF0000' }, aurum, true), aurum.style)
})

test('charts take the theme colours unless they chose their own', () => {
  const plain = { id: 'a', palette: 'default' }
  assert.deepEqual(withLookPalette(plain, aurum).palette, aurum.palette)
  assert.deepEqual(withLookPalette({ id: 'b' }, aurum).palette, aurum.palette)
  const own = { id: 'c', palette: 'earth', color: '#123456' }
  assert.equal(withLookPalette(own, aurum), own, 'the same object: nothing to recompute')
  assert.deepEqual(withLookPalette(own, aurum, true).palette, aurum.palette, 'unless every widget')
})

test('a widget left on the stock colour takes the theme accent; a chosen one keeps its own', () => {
  assert.equal(withLookPalette({ id: 'k', type: 'kpi' }, aurum).color, aurum.accent, 'unset')
  assert.equal(withLookPalette({ id: 'k', type: 'kpi', color: '#4F46E5' }, aurum).color, aurum.accent, 'the stock indigo')
  assert.equal(withLookPalette({ id: 'k', type: 'kpi', color: '#123456', palette: 'earth' }, aurum).color, '#123456', 'chosen')
  assert.equal(withLookPalette({ id: 'k', type: 'kpi', color: '#123456' }, aurum, true).color, aurum.accent)
})

test('starter colours are the Nth default, and become the theme Nth colour', () => {
  // A second KPI is made sky blue, a third green -- nobody chose those, so
  // they follow the theme while keeping their variety.
  assert.equal(withLookPalette({ id: 'k2', type: 'kpi', color: '#0EA5E9' }, aurum).color, aurum.palette[1])
  assert.equal(withLookPalette({ id: 'k3', type: 'kpi', color: '#22C55E' }, aurum).color, aurum.palette[2])
})

test('colours saved inside a widget follow the theme by their place in the list', () => {
  const pipe = {
    id: 'p',
    type: 'pipeline',
    stages: [{ id: 'a', color: '#3B82F6' }, { id: 'b', color: '#14B8A6', stages: [{ id: 'c', color: '#0EA5E9' }] }, { id: 'd', color: '#123456' }],
  }
  const out = withLookPalette(pipe, aurum).stages
  assert.equal(out[0].color, aurum.palette[0])
  assert.equal(out[1].color, aurum.palette[1])
  assert.equal(out[1].stages[0].color, aurum.palette[0], 'nested stages too')
  assert.equal(out[3 - 1].color, '#123456', 'a colour somebody chose stays')
})

test('a colour that MEANS something is never repainted', () => {
  // Green for the best and red for the worst are meanings, not decoration.
  const w = { id: 'l', type: 'chart', bestColor: '#059669', worstColor: '#DC2626' }
  const out = withLookPalette(w, aurum, true)
  assert.equal(out.bestColor, '#059669')
  assert.equal(out.worstColor, '#DC2626')
})

test('"every widget" lays a KPI coloured tile flat so the page shows through', () => {
  const loud = { id: 'k', type: 'kpi', kpiTheme: 'filled', color: '#0EA5E9' }
  assert.equal(withLookPalette(loud, aurum).kpiTheme, 'filled', 'not without the switch')
  assert.equal(withLookPalette(loud, aurum, true).kpiTheme, 'plain')
})

// --- fine-tuning ---------------------------------------------------------------

test('the accent, typeface and corners can be changed without leaving the theme', () => {
  const look = lookOf({ pageTheme: 'clean', themeTweaks: { accent: '#0F766E', font: 'serif', radius: 4 } })
  assert.equal(look.style.accent, '#0F766E')
  assert.equal(look.style.font, 'serif')
  assert.equal(look.style.radius, 4)
  assert.equal(look.style.bg, pageThemeOf('clean').style.bg, 'the rest is still the theme')
  // The new accent leads the charts too, once.
  assert.equal(look.palette[0], '#0F766E')
  assert.equal(look.palette.length, 8)
})

test('a tweak nobody can use is ignored rather than breaking the page', () => {
  assert.deepEqual(themeTweaks({ accent: 'gold', font: 'comic', radius: 400 }), { accent: null, font: null, radius: 32 })
  assert.deepEqual(themeTweaks(null), { accent: null, font: null, radius: null })
})

test('picking a theme brings its ground and its surface, keeping the rest of the design', () => {
  const out = applyPageTheme(pageThemeOf('sage'), { design: { maxWidth: 1600, gapX: 2 } })
  assert.equal(out.background.gradientFrom, pageThemeOf('sage').background.gradientFrom)
  assert.equal(out.design.maxWidth, 1600, 'what the theme does not set is kept')
  assert.equal(out.design.gapX, pageThemeOf('sage').design.gapX)
  assert.equal(applyPageTheme(null), null)
  assert.deepEqual(DENSITIES.map((d) => d.value), ['compact', 'comfortable', 'spacious'])
})

// --- the wiring -------------------------------------------------------------

const SRC = path.resolve(import.meta.dirname, '..')
const read = (p) =>
  fs
    .readFileSync(path.join(SRC, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the page draws every widget in its theme, and the chart colours on the drawn copy only', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('? styleWithLook(widget.style, look, lookState.themeForce)'))
  // After the widget's own accent, so that counts as the widget's colour.
  // ...with its own controls made effective too (see lib/optionGroups.js).
  assert.ok(dash.includes('const own = withEffectiveControls(withOwnAccent(w))'))
  assert.ok(dash.includes('return look ? withLookPalette(own, look, lookState.themeForce) : own'))
})

test('a theme is tried live and saved with the design, as values', () => {
  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes("pageTheme: lookDraft.pageTheme || '',"))
  assert.ok(dash.includes('themeForce: lookDraft.themeForce === true,'))
  assert.ok(dash.includes('const bgLayers = backgroundLayers(pageBackground)'))
})

test('the theme reaches the whole page, not only the cards', () => {
  const look = lookOf({ pageTheme: 'champagne' })
  assert.deepEqual(Object.keys(lookVars(look)).sort(), ['--card-shadow', '--tp-accent', '--tp-ink', '--tp-muted', '--tp-surface'])
  assert.equal(lookClass(look), 'theme-page')
  assert.equal(lookClass(lookOf({ pageTheme: 'aurum' })), 'theme-page theme-dark')
  assert.equal(lookVars(null), undefined)
  assert.equal(lookClass(null), '')

  // The app's own whites, greys and indigos -- inside widgets and in the
  // chrome -- are mapped onto the theme, and the editing panels opt out.
  const css = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8')
  for (const rule of [
    '.theme-page.theme-page :where(.bg-white,',
    '.theme-page.theme-page :where(.bg-slate-50,',
    '.theme-page.theme-page :where(.border-slate-100,',
    '.theme-page.theme-page :where(.text-ink,',
    '.theme-page.theme-page :where(.bg-indigo-600,',
  ]) {
    assert.ok(css.includes(rule), rule)
  }
  assert.ok(css.includes(':not(:where(.theme-exempt, .theme-exempt *))'))
  // Red, green and amber are never remapped: a theme must not hide what a
  // colour is for.
  const themed = css.slice(css.indexOf('Page themes: the whole page'))
  assert.equal(/\.(bg|text)-(rose|emerald|amber|red|green)-/.test(themed), false)

  const dash = read('pages/Dashboard.jsx')
  assert.ok(dash.includes('${designClass(design)} ${lookClass(look)}'))
  assert.ok(dash.includes('...lookVars(look),'))
  assert.ok(read('components/PageDesignPanel.jsx').includes('theme-exempt page-chrome'))
})

test('the design panel opens on the themes', () => {
  const panel = read('components/PageDesignPanel.jsx')
  assert.ok(panel.includes("useState(onTryTheme ? 'theme' : 'layout')"))
  assert.ok(panel.includes('<ThemeTab look={look} onTry={onTryTheme} onTweak={onTweakLook} design={d} setDesign={set} />'))
})

test('the light colour themes are light, one per colour family', () => {
  const light = PAGE_THEMES.filter((t) => t.mood === 'Light Colours')
  assert.ok(light.length >= 12, 'a full spread of colours')
  for (const t of light) {
    assert.equal(t.dark, false, `${t.value} is light`)
    assert.equal(t.style.bg, '#FFFFFF', `${t.value} keeps white cards`)
    // Accents a real step apart, so each theme is its own colour.
    assert.ok(contrast(t.style.accent, '#FFFFFF') >= 3, `${t.value}: accent too pale for a marker`)
  }
  assert.equal(new Set(light.map((t) => t.style.accent.toLowerCase())).size, light.length, 'no two share an accent')
})
