import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  BG_DEFAULTS,
  BG_FITS,
  BG_POSITIONS,
  backgroundOf,
  imageStyle,
  overlayStyle,
  showsGlow,
} from './entranceBackground.js'

// ---------------------------------------------------------------------
// A picture behind any entrance
// ---------------------------------------------------------------------
// What is worth defending: an entrance nobody gave a picture is exactly as
// it was, and nothing an admin types can make a value that breaks the
// screen -- every number is clamped, every choice is one of the offered.

test('no picture: the entrance is exactly as it was', () => {
  assert.equal(backgroundOf({}), null)
  assert.equal(backgroundOf(null), null)
  assert.equal(backgroundOf({ bgImageUrl: '   ', bgOpacity: 40 }), null, 'settings without a picture are nothing')
  assert.equal(showsGlow({}), true, 'and the glows stay')
})

test('a picture with nothing else set takes the defaults', () => {
  const bg = backgroundOf({ bgImageUrl: ' https://x/y.jpg ' })
  assert.deepEqual(bg, { url: 'https://x/y.jpg', ...BG_DEFAULTS })
})

test('every number is kept inside what the screen can use', () => {
  const bg = backgroundOf({ bgImageUrl: 'u', bgOpacity: 150, bgBlur: -3, bgOverlay: 99 })
  assert.equal(bg.opacity, 100)
  assert.equal(bg.blur, 0)
  assert.equal(bg.overlay, 90, 'a veil never hides the picture completely')
  const junk = backgroundOf({ bgImageUrl: 'u', bgOpacity: 'lots', bgBlur: '', bgOverlay: null })
  assert.equal(junk.opacity, BG_DEFAULTS.opacity)
  assert.equal(junk.blur, BG_DEFAULTS.blur)
  assert.equal(junk.overlay, BG_DEFAULTS.overlay)
})

test('a choice that is not offered falls back rather than breaking', () => {
  const bg = backgroundOf({ bgImageUrl: 'u', bgFit: 'zoom', bgPosition: 'middle' })
  assert.equal(bg.fit, 'cover')
  assert.equal(bg.position, 'center')
  assert.deepEqual(BG_FITS.map((f) => f.value), ['cover', 'contain', 'stretch'])
  assert.ok(BG_POSITIONS.length >= 5)
})

test('opacity, fit and position reach the picture', () => {
  const style = imageStyle(backgroundOf({ bgImageUrl: 'u', bgOpacity: 35, bgFit: 'contain', bgPosition: 'top' }))
  assert.equal(style.opacity, 0.35)
  assert.equal(style.objectFit, 'contain')
  assert.equal(style.objectPosition, 'top')
  assert.equal(style.filter, undefined, 'no blur, no filter')
  assert.equal(imageStyle(backgroundOf({ bgImageUrl: 'u', bgFit: 'stretch' })).objectFit, 'fill')
})

test('a blurred picture is drawn a little larger, so its edge is not see-through', () => {
  const style = imageStyle(backgroundOf({ bgImageUrl: 'u', bgBlur: 10 }))
  assert.equal(style.filter, 'blur(10px)')
  assert.match(style.transform, /^scale\(1\.\d+\)$/)
})

test('the veil is the entrance own colour, only when asked for', () => {
  assert.equal(overlayStyle(backgroundOf({ bgImageUrl: 'u' }), '#123'), null)
  assert.deepEqual(overlayStyle(backgroundOf({ bgImageUrl: 'u', bgOverlay: 40 }), '#123'), {
    background: '#123',
    opacity: 0.4,
  })
})

test('the glows can be left off over a picture, and only over a picture', () => {
  assert.equal(showsGlow({ bgImageUrl: 'u', bgGlow: false }), false)
  assert.equal(showsGlow({ bgGlow: false }), true, 'no picture: nothing to show instead')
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

test('both entrances draw the picture under everything else', () => {
  const splash = read('components/SplashScreen.jsx')
  assert.ok(splash.includes('<EntranceBackground source={entrance} ground={theme.bg} />'))
  assert.ok(splash.indexOf('<EntranceBackground') < splash.indexOf('splash-orb splash-orb-a'))
  const intro = read('components/ChooserIntro.jsx')
  assert.ok(intro.includes('<EntranceBackground source={home} ground={accent.ground} />'))
})

test('a Drive link loads: through the shared fallback, with no referrer', () => {
  const bg = read('components/EntranceBackground.jsx')
  assert.ok(bg.includes("useImageFallback(bg?.url || '', 1920)"))
  assert.ok(bg.includes('referrerPolicy="no-referrer"'))
})

test('the editor serves both kinds of entrance and saves values, not blanks', () => {
  const panel = read('pages/admin/EntrancePanel.jsx')
  assert.ok(panel.includes('ground={home ? accentOf(draft).ground : themeOf(draft).bg}'))
  // The form saves with a merge; a cleared field would keep its old value.
  assert.ok(panel.includes('bgFit: BG_DEFAULTS.fit,'))
  assert.equal(/bg[A-Z]\w*: undefined/.test(panel), false)
})

test('the slow zoom respects reduced motion', () => {
  const css = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8')
  assert.ok(css.includes('.entrance-bg-drift { animation: none; }'))
})
