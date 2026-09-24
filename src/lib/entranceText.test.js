import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  ENTRANCE_FONTS,
  ROLES_FOR,
  TEXT_ROLES,
  hasTextStyle,
  textSettings,
  textStyleFor,
  webFontHref,
  webFontsIn,
} from './entranceText.js'

// ---------------------------------------------------------------------
// Styling any text on an entrance
// ---------------------------------------------------------------------
// What is worth defending: nothing styled means the entrance exactly as it
// was, nothing typed can produce a broken style, and a display face is
// only ever fetched for an entrance that asked for it.

test('an entrance nobody styled draws its text exactly as designed', () => {
  for (const role of Object.keys(TEXT_ROLES)) {
    assert.deepEqual(textStyleFor({}, role), {}, role)
    assert.equal(hasTextStyle(undefined, role), false)
  }
})

test('the dashboard entrance styles five pieces of text, the way in two', () => {
  assert.deepEqual(ROLES_FOR.dashboard, ['brand', 'tagline', 'itemTitle', 'itemSub', 'hint'])
  assert.deepEqual(ROLES_FOR.home, ['brand', 'tagline'])
})

test('each setting becomes the style it names', () => {
  const doc = {
    text: {
      brand: { color: '#D4AF37', font: 'playfair', size: 72, weight: '800', tracking: 0.12, case: 'uppercase', italic: true, shadow: true },
    },
  }
  const style = textStyleFor(doc, 'brand')
  assert.equal(style.color, '#D4AF37')
  assert.match(style.fontFamily, /^'Playfair Display', /)
  assert.equal(style.fontSize, 'min(72px, 11vw)', 'capped on a narrow screen')
  assert.equal(style.fontWeight, 800)
  assert.equal(style.letterSpacing, '0.12em')
  assert.equal(style.textTransform, 'uppercase')
  assert.equal(style.fontStyle, 'italic')
  assert.ok(style.textShadow)
})

test('only what was set is written, so the rest keeps the design', () => {
  const style = textStyleFor({ text: { tagline: { color: '#fff' } } }, 'tagline')
  assert.deepEqual(Object.keys(style), ['color'])
})

test('nothing typed can make a broken style', () => {
  const t = textSettings(
    { text: { brand: { color: 'gold!!', font: 'comic', size: 9999, weight: '450', tracking: 5, case: 'shout' } } },
    'brand'
  )
  assert.equal(t.color, null, 'not a colour')
  assert.equal(t.font, null, 'not an offered face')
  assert.equal(t.size, TEXT_ROLES.brand.px[1], 'clamped to what fits')
  assert.equal(t.weight, null)
  assert.equal(t.tracking, 0.6)
  assert.equal(t.case, null)
  assert.equal(textSettings({ text: { hint: { size: 1 } } }, 'hint').size, TEXT_ROLES.hint.px[0])
})

test('blank, null and "back to the design" all mean the design', () => {
  const doc = { text: { brand: { color: null, font: null, size: null, weight: null, tracking: null, case: null, italic: false, shadow: false } } }
  assert.deepEqual(textStyleFor(doc, 'brand'), {})
  assert.equal(textSettings({ text: { brand: { size: '' } } }, 'brand').size, null)
})

test('a display face is fetched only when an entrance uses one', () => {
  assert.deepEqual(webFontsIn({}), [])
  assert.deepEqual(webFontsIn({ text: { brand: { font: 'serif' } } }), [], 'a system face needs nothing fetched')
  const wanted = webFontsIn({ text: { brand: { font: 'cinzel' }, tagline: { font: 'cinzel' }, hint: { font: 'lora' } } })
  assert.deepEqual(wanted.map((f) => f.value).sort(), ['cinzel', 'lora'], 'each once')
})

test('fetched faces never leave the text invisible while they load', () => {
  for (const font of ENTRANCE_FONTS.filter((f) => f.web)) {
    const href = webFontHref(webFontsIn({ text: { brand: { font: font.value } } })[0])
    assert.ok(href.startsWith('https://fonts.googleapis.com/css2?family='), font.value)
    assert.ok(href.endsWith('&display=swap'), `${font.value} must swap, not hide`)
    // And every stack ends in a system face.
    assert.match(font.css, /, [\w' -]+(, [\w' -]+)*$/)
  }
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

test('the dashboard entrance styles every piece of its text', () => {
  const splash = read('components/SplashScreen.jsx')
  for (const v of ['brandText', 'taglineText', 'itemTitleText', 'itemSubText', 'hintText']) {
    assert.ok(splash.includes(`...${v} }}`), v)
  }
  assert.ok(splash.includes('useEffect(() => loadEntranceFonts(entrance), [entrance])'))
})

test('the way in styles its name through the sheen, and shadows it as a word', () => {
  const intro = read('components/ChooserIntro.jsx')
  assert.ok(intro.includes("const { color: brandColor, textShadow: brandShadow, ...brandText } = textStyleFor(home, 'brand')"))
  assert.ok(intro.includes("filter: 'drop-shadow("))
  assert.ok(intro.includes('...taglineText }}'))
})

test('the editor writes nulls, not blanks, because the form saves with a merge', () => {
  const panel = read('pages/admin/EntrancePanel.jsx')
  assert.ok(panel.includes('roles={ROLES_FOR[home ? \'home\' : \'dashboard\']}'))
  assert.ok(panel.includes('setRole(role, { color: null, font: null, size: null, weight: null, tracking: null, case: null, italic: false, shadow: false })'))
})
