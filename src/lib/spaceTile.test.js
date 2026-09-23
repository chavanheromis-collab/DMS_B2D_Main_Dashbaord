import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { ICON_FITS, TILE_TINTS, clearedFields, iconFitOf, isWide, tileStyle, tintOf, tintSwatch } from './spaceTile.js'
import { accentOf, isDark } from './homeEntrance.js'

// ---------------------------------------------------------------------
// Dressing one tile
// ---------------------------------------------------------------------
// The tiles started identical, which is right for three of them and wrong
// for eight: a home screen is scanned, and what makes an app findable on
// one is that it does not look like the app beside it.
//
// What is worth defending here is not that gold is gold. It is that a
// dashboard nobody has touched is drawn exactly as it was before any of
// this existed, that nothing an admin picks can make a tile unreadable in
// the room it lands in, and that eight dressed tiles still read as one set.

// `accentOf` reads the home DOCUMENT, not a palette name -- and it falls
// back rather than throwing, so passing the name gets you the default and
// two "different" rooms that are the same one. The assertion in the
// light-room test is there to catch exactly that mistake.
const DARK = accentOf({ accent: 'champagne' })
const LIGHT = accentOf({ accent: 'whitegold' })

// --- absent means what it always did --------------------------------------

test('a dashboard nobody has dressed is drawn as every tile was before', () => {
  // The whole feature has to be invisible until someone asks for it. Auto
  // is the glass the palette already defines, written as the vars rather
  // than as colours so a palette added later needs nothing here.
  const plain = tileStyle({}, DARK)
  assert.equal(plain.background, 'var(--home-tile)')
  assert.equal(plain.borderColor, 'var(--home-tile-edge)')
  assert.equal(plain.boxShadow, 'none')

  const over = tileStyle({}, DARK, { hover: true })
  assert.equal(over.background, 'var(--home-tile-hover)')
  assert.equal(over.borderColor, 'var(--home-tile-edge-hover)')
  assert.equal(over.boxShadow, 'var(--home-tile-shadow)')
})

test('auto is the same answer in a light room, because the vars already differ', () => {
  // No branch on the room here on purpose: the palette redefines the vars,
  // so auto needs no opinion of its own.
  assert.deepEqual(tileStyle({}, LIGHT), tileStyle({}, DARK))
  assert.deepEqual(tileStyle(undefined, LIGHT), tileStyle({}, DARK))
})

test('a tint nobody has heard of falls back to auto rather than to nothing', () => {
  // A value written by an older build, a typo, a field half-saved: none of
  // those may produce a tile with no background at all.
  assert.equal(tintOf({ tint: 'chartreuse' }).value, '')
  assert.equal(tintOf({ tint: '   ' }).value, '')
  assert.equal(tintOf({}).value, '')
  assert.equal(tintOf(undefined).value, '')
  assert.equal(tileStyle({ tint: 'chartreuse' }, DARK).background, 'var(--home-tile)')
})

// --- a finish, not a colour -----------------------------------------------

test('the tints are a fixed set of finishes, each with a hue to wash', () => {
  // A hex box is how one dashboard ends up lime green on a gold ground and
  // nobody who picked it ever saw it there. Eight hues, all chosen against
  // the same palettes, is what keeps a wall of them reading as one set.
  assert.equal(TILE_TINTS[0].value, '', 'auto has to be the first one offered')
  assert.equal(TILE_TINTS[0].hex, undefined, 'auto is the absence of a hue')

  const tinted = TILE_TINTS.slice(1)
  assert.ok(tinted.length >= 6, 'too few and the set does not distinguish a wall')
  for (const t of tinted) {
    assert.match(t.hex, /^#[0-9A-Fa-f]{6}$/, `${t.value} needs a real hue`)
    assert.ok(t.label, `${t.value} needs a name a person can read`)
  }
  assert.equal(new Set(TILE_TINTS.map((t) => t.value)).size, TILE_TINTS.length)
  assert.equal(new Set(tinted.map((t) => t.hex)).size, tinted.length, 'two tints that look alike are one tint')
})

test('a tinted tile is a wash over the glass, not a block of colour', () => {
  const gold = TILE_TINTS.find((t) => t.value === 'gold')
  const style = tileStyle({ tint: 'gold' }, DARK)

  // 145deg: the same direction of light as the icon square inside it.
  assert.match(style.background, /^linear-gradient\(145deg, /)
  assert.match(style.background, /rgba\(198, 158, 88, /)
  assert.equal(gold.hex, '#C69E58')

  // Every stop is translucent. An opaque tile is a tile that has stopped
  // being part of the room it is in.
  const alphas = [...style.background.matchAll(/rgba\([^)]*?,\s*([\d.]+)\)/g)].map((m) => Number(m[1]))
  assert.equal(alphas.length, 2)
  for (const a of alphas) assert.ok(a > 0 && a < 0.5, `${a} is not a wash`)
  assert.ok(alphas[0] > alphas[1], 'the light falls from the top')
})

test('the same tint is laid on heavier in a light room', () => {
  // This is the whole reason the room is a parameter. The alpha that reads
  // as gold on near-black is invisible on ivory, where the glass under it
  // is already nearly white -- so a tile picked in dark mode would come
  // back looking undressed in light mode, and the setting would look broken.
  const top = (s) => Number(/rgba\([^)]*?,\s*([\d.]+)\)/.exec(s.background)[1])
  assert.ok(isDark(DARK) && !isDark(LIGHT), 'the fixtures have to be one of each')
  assert.ok(top(tileStyle({ tint: 'sky' }, LIGHT)) > top(tileStyle({ tint: 'sky' }, DARK)))
})

test('hover lifts a tinted tile the way it lifts a plain one', () => {
  // The hover has to arrive as a style, not a :hover rule: the answer
  // depends on the tint and on the room, and a stylesheet can read neither.
  const rest = tileStyle({ tint: 'jade' }, DARK)
  const over = tileStyle({ tint: 'jade' }, DARK, { hover: true })
  const top = (s) => Number(/rgba\([^)]*?,\s*([\d.]+)\)/.exec(s.background)[1])

  assert.ok(top(over) > top(rest), 'hovering should bring the tile forward')
  assert.equal(rest.boxShadow, 'none')
  assert.match(over.boxShadow, /^0 22px 50px -22px rgba\(/, 'and drop it a shadow')
})

test('the ink is never the tile decision', () => {
  // The palette worked out what can be read on its own ground. A tile that
  // set its own text colour would be the one unreadable card in the set.
  for (const accent of [DARK, LIGHT]) {
    for (const t of TILE_TINTS) {
      const style = tileStyle({ tint: t.value }, accent)
      assert.deepEqual(Object.keys(style).sort(), ['background', 'borderColor', 'boxShadow'])
    }
  }
})

test('every tint renders on every palette without producing a broken colour', () => {
  // A swatch an admin cannot see is a swatch they pick by accident.
  for (const accent of [DARK, LIGHT]) {
    for (const t of TILE_TINTS) {
      const style = tintSwatch(t, accent)
      assert.ok(style.background, `${t.value} drew nothing`)
      assert.ok(style.borderColor, `${t.value} drew no edge`)
      assert.ok(!/NaN|undefined/.test(JSON.stringify(style)), `${t.value} drew a broken colour`)
    }
  }
  // The auto swatch is the glass itself, so the row starts with the thing
  // it would go back to.
  assert.equal(tintSwatch(TILE_TINTS[0], DARK).background, 'var(--home-tile)')
  assert.equal(tintSwatch({}, DARK).background, 'var(--home-tile)')
})

// --- fit is a question about the file, not a taste ------------------------

test('an icon fills its square unless someone says the file cannot take it', () => {
  // Filling is what makes a wall of these read as app icons, and it is
  // what every tile did before this was a question -- so it stays default.
  assert.equal(iconFitOf({}), 'cover')
  assert.equal(iconFitOf(undefined), 'cover')
  assert.equal(iconFitOf({ iconFit: 'fill' }), 'cover')
  assert.equal(iconFitOf({ iconFit: 'nonsense' }), 'cover')
  // Only the one word turns it off, and it comes out as the CSS wants it.
  assert.equal(iconFitOf({ iconFit: 'fit' }), 'contain')
  assert.deepEqual(
    ICON_FITS.map((f) => f.value),
    ['fill', 'fit']
  )
  for (const f of ICON_FITS) assert.ok(f.label && f.hint, `${f.value} needs to say what it is for`)
})

test('a tile is one column until a dashboard earns two', () => {
  // Only ever two: a tile three wide on a phone is a tile off the side.
  assert.equal(isWide({}), false)
  assert.equal(isWide(undefined), false)
  assert.equal(isWide({ wide: 'yes' }), false, 'a stray string is not a layout')
  assert.equal(isWide({ wide: true }), true)
})

// --- the wiring -----------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const src = (p) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the tiles are drawn through tileStyle, not through a class that ignores the tint', () => {
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("from '../lib/spaceTile'"))
  assert.ok(/style=\{tileStyle\(/.test(home), 'a tinted tile has to be an inline style')
  assert.ok(/<Tile\b/.test(home), 'the tile holds its own hover, because the hover style is computed')
  assert.ok(/isWide\(\w+\) \? 'col-span-2'/.test(home), 'a wide tile has to take two columns')
})

test('the editor writes the three new fields, and clears them rather than storing a default', () => {
  // Absent is the default everywhere in this project, so going back to
  // Auto/Fill/one-column has to REMOVE the field, not write a word into it.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(/tint: t\.value \|\| undefined/.test(home))
  assert.ok(/iconFit: f\.value === 'fit' \? 'fit' : undefined/.test(home))
  assert.ok(/wide: isWide\(\w+\) \? undefined : true/.test(home))
  assert.ok(home.includes('TILE_TINTS.map'), 'the swatches come from the one list')
  assert.ok(home.includes('ICON_FITS.map'))
})

test('the chosen swatch is marked with an outline, not with a ring', () => {
  // Tailwind draws a ring with box-shadow, and a swatch sets its own
  // box-shadow from the tint -- so a ring would be painted over on exactly
  // the swatches that have one, and the selection would vanish.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(/outline: '2px solid var\(--home-ink\)'/.test(home))
  assert.ok(!/ring-2[^']*tintSwatch/.test(home))
})

test('the icon asks the space how it should sit, in every place it is drawn', () => {
  const icon = src('src/components/SpaceIcon.jsx')
  assert.ok(icon.includes("import { iconFitOf } from '../lib/spaceTile'"))
  assert.ok(/const how = fit \|\| iconFitOf\(space\)/.test(icon))
  assert.ok(/object-contain/.test(icon) && /object-cover/.test(icon))
})

// --- turning a setting back OFF -------------------------------------------

test('switching back to the default is a field to delete, not one to skip', () => {
  // The bug: Fill, one column and Auto are all written as undefined, which
  // stripUndefined drops -- and a merge that does not mention a field keeps
  // it. So a tile once set to Fit or Wide could never be set back.
  assert.deepEqual(clearedFields({ id: 'sp1', name: 'Sales', iconFit: undefined }), ['iconFit'])
  assert.deepEqual(
    clearedFields({ id: 'sp1', wide: undefined, tint: undefined, iconFit: 'fit' }).sort(),
    ['tint', 'wide']
  )
})

test('nothing is deleted that was not switched off', () => {
  // Empty strings, false and zero are values somebody chose -- only an
  // explicit undefined means "back to the default".
  assert.deepEqual(clearedFields({ id: 'sp1', name: '', icon: '', order: 0, wide: true }), [])
  assert.deepEqual(clearedFields({}), [])
  assert.deepEqual(clearedFields(undefined), [])
  // The id is the document's address, never a field to remove.
  assert.deepEqual(clearedFields({ id: undefined }), [])
})

test('the tiles page deletes those fields when it saves', () => {
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("import { deleteField, doc, setDoc } from 'firebase/firestore'"))
  assert.ok(home.includes('clearedFields(space).map((key) => [key, deleteField()])'))
  assert.ok(home.includes('{ ...stripUndefined(space), ...cleared }, { merge: true }'))
})

test('a wide tile is laid out sideways, not just stretched', () => {
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("wide ? 'col-span-2 flex-row gap-5 px-6 py-5 text-left' : 'flex-col gap-3 p-5 text-center'"))
  assert.ok(home.includes("wide ? 'h-20 w-20' : 'h-16 w-16'"))
})

test('Fill and Fit say when there is no image for them to change', () => {
  // On an emoji or the default glyph they would be pressed and nothing
  // would move, which reads as broken.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("const hasImage = spaceMark(space).kind === 'image'"))
  assert.ok(home.includes('disabled={!hasImage}'))
})
