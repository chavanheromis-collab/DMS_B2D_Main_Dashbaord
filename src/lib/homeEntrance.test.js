import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  DEFAULT_ACCENT,
  DEFAULT_HOME,
  HOLD_DEFAULT,
  HOLD_MAX,
  HOLD_MIN,
  HOME_ACCENTS,
  HOME_DOC,
  accentOf,
  homeHold,
  homeIsOn,
  homeVars,
  isDark,
  resolveHome,
} from './homeEntrance.js'
import { LOGO_DEFAULT, LOGO_MAX, logoBox } from './branding.js'
import { emptySpace, spaceMark } from './spaces.js'

// ---------------------------------------------------------------------
// The way in, configured
// ---------------------------------------------------------------------
// The threshold in front of the chooser is the ACCOUNT's, not any
// dashboard's -- an admin who runs one dashboard must not be able to
// repaint the front door of the building they are all in. What is worth
// defending here: every field is optional, every default looks finished,
// and nothing an admin types can lock anybody out.

// --- is it on? ------------------------------------------------------------

test('an account that has never opened the panel still gets a front door', () => {
  // Absent means yes. A document that does not exist must not mean "off",
  // or the feature would ship switched off for everybody.
  assert.equal(homeIsOn(undefined), true)
  assert.equal(homeIsOn(null), true)
  assert.equal(homeIsOn({}), true)
  assert.equal(DEFAULT_HOME.enabled, true)
})

test('and an admin can switch it off outright', () => {
  assert.equal(homeIsOn({ enabled: false }), false)
  assert.equal(homeIsOn({ enabled: true }), true)
})

// --- the words ------------------------------------------------------------

test('the name is the admin’s, then the first dashboard’s, then the build’s', () => {
  // Three sources, most specific first. An account with one dashboard put
  // its name in that dashboard's entrance and should not have to type it
  // again here.
  const house = { brandName: 'Chavan Udyog Samuh', tagline: 'Group' }
  assert.deepEqual(resolveHome({ brandName: 'CUS Group' }, house, 'Built-in'), {
    name: 'CUS Group',
    tagline: 'Group',
  })
  assert.equal(resolveHome({}, house, 'Built-in').name, 'Chavan Udyog Samuh')
  assert.equal(resolveHome({}, {}, 'Built-in').name, 'Built-in')
  assert.equal(resolveHome(null, null, 'Built-in', 'BI').tagline, 'BI')
})

test('a name of nothing but spaces is not a name', () => {
  assert.equal(resolveHome({ brandName: '   ' }, { brandName: 'HERO' }, 'X').name, 'HERO')
  assert.equal(resolveHome({}, {}, '').name, '', 'and nothing at all is an empty string, not "undefined"')
})

// --- how long it holds ----------------------------------------------------

test('the hold is the admin’s, within bounds nobody may drag it past', () => {
  // An admin who types 60000 into the box must not be able to lock every
  // user out of the way in for a minute.
  assert.equal(homeHold({ holdMs: 3000 }), 3000)
  assert.equal(homeHold({ holdMs: 999999 }), HOLD_MAX)
  assert.equal(homeHold({ holdMs: 1 }), HOLD_MIN)
})

test('and an unset one is the default, not zero', () => {
  // `Number(null)` is 0, which is perfectly finite -- and a threshold that
  // holds for no time at all is a flash nobody can read.
  assert.equal(homeHold({}), HOLD_DEFAULT)
  assert.equal(homeHold({ holdMs: null }), HOLD_DEFAULT)
  assert.equal(homeHold({ holdMs: '' }), HOLD_DEFAULT)
  assert.equal(homeHold({ holdMs: 'soon' }), HOLD_DEFAULT)
  assert.equal(homeHold(undefined), HOLD_DEFAULT)
})

// --- the marks ------------------------------------------------------------

test('the threshold draws BOTH marks, exactly as an entrance does', () => {
  // The group's above the division's. They are the same fields edited by
  // the same form, so the way in cannot show fewer of them than the
  // entrance it stands in front of.
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('logoBox(home, MAIN_LOGO)'))
  assert.ok(intro.includes('logoBox(home, LOGO)'))
  assert.ok(intro.includes('marginBottom: mainBox.gap'), 'including the gap under the upper one')
})

test('and measures them with the entrance’s own boxes, not a second set', () => {
  // A parallel size helper is a second place to clamp one number.
  const box = logoBox({ logoSize: 120 })
  assert.equal(box.height, 120)
  assert.equal(logoBox({ logoSize: 9000 }).height, LOGO_MAX)
  assert.equal(logoBox({}).height, LOGO_DEFAULT)
  assert.ok(box.request <= 1600, 'and never asks for more than the host will serve')
  const model = src('src/lib/homeEntrance.js')
  assert.equal(/markBox/.test(model), false, 'the parallel one is gone rather than left unused')
})

// --- the palettes ---------------------------------------------------------

test('every accent is whole, and has a metal in it', () => {
  const seen = new Set()
  for (const a of HOME_ACCENTS) {
    for (const key of ['value', 'label', 'hint', 'ground', 'orbA', 'orbB', 'rule', 'sheen', 'grid', 'sub']) {
      assert.ok(a[key], `${a.value} is missing ${key}`)
    }
    assert.ok(!seen.has(a.value), `${a.value} twice`)
    seen.add(a.value)
    // A flat fill with a wordmark on it looks like a login page; the depth
    // is the effect.
    assert.match(a.ground, /^radial-gradient/, `${a.value} needs depth, not a flat fill`)
  }
})

test('there are rooms with the lights on as well as off', () => {
  const light = HOME_ACCENTS.filter((a) => !isDark(a))
  const dark = HOME_ACCENTS.filter((a) => isDark(a))
  assert.ok(dark.length >= 3, 'the dark ones it started with')
  assert.ok(light.length >= 3, 'and pale ones that still read as an occasion')
  assert.ok(light.some((a) => a.value === 'whitegold'))
})

test('an accent that never heard of the flag is a dark one', () => {
  // Which is what the first five were, before there were any others.
  assert.equal(isDark({ value: 'champagne' }), true)
  assert.equal(isDark(undefined), true)
  assert.equal(isDark({ dark: false }), false)
})

/** Rec. 601 luma, the same rough measure the sticky notes use for their ink. */
const light = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

test('every palette’s ink can actually be read on its own ground', () => {
  // The failure a light palette invites: pale letters added to a pale room
  // by somebody who only looked at it on the dark ones. Checked against
  // EVERY stop of the gradient, because a ground that is light in the
  // middle and dark at the edges would pass on an average.
  for (const a of HOME_ACCENTS) {
    const ink = homeVars(a)['--home-ink']
    assert.match(ink, /^#[0-9a-f]{6}$/i, `${a.value}: ink has to be a plain colour to be measured`)
    const stops = a.ground.match(/#[0-9a-f]{6}/gi) || []
    assert.ok(stops.length >= 2, `${a.value}: a gradient with no stops`)
    for (const stop of stops) {
      const gap = Math.abs(light(ink) - light(stop))
      assert.ok(gap > 0.45, `${a.value}: ink ${ink} is too close to ${stop} (${gap.toFixed(2)})`)
    }
  }
})

test('a light room gets a real surface, not a film over nothing', () => {
  // A translucent white card is invisible on a white ground. This is the
  // one thing that cannot be got right by reusing the dark values.
  const dark = homeVars(HOME_ACCENTS.find((a) => isDark(a)))
  const pale = homeVars(HOME_ACCENTS.find((a) => !isDark(a)))
  assert.notEqual(dark['--home-tile'], pale['--home-tile'])
  assert.notEqual(dark['--home-tile-edge'], pale['--home-tile-edge'])
  assert.notEqual(dark['--home-ink'], pale['--home-ink'])
  // And the chooser reads them rather than naming colours of its own.
  const css = read('src/index.css').replace(/\s+/g, ' ')
  assert.ok(css.includes('.home-tile { background: var(--home-tile'))
  assert.ok(css.includes('.home-field { background: var(--home-field'))
})

test('the sheen sweeps through the ink, so a pale name is not invisible', () => {
  // Both ends of the gradient are the ink rather than white: white letters
  // with a gold highlight on black, espresso letters with the same gold on
  // ivory. A hardcoded white base made every light palette a blank line.
  const css = read('src/index.css').replace(/\s+/g, ' ')
  const at = css.indexOf('.vault-sheen {')
  const rule = css.slice(at, css.indexOf('}', at))
  assert.ok(rule.includes('var(--home-ink'))
  assert.ok(rule.includes('var(--home-sheen'))
  assert.equal(
    /rgba\(255, 255, 255, 0\.86\) 0%/.test(rule),
    false,
    'the hardcoded white base is gone'
  )

  const intro = src('src/components/ChooserIntro.jsx')
  // The palette's ink by default; an admin's own colour only when set --
  // and then through the sheen's ink, which is what paints the letters.
  assert.ok(intro.includes('color: accent.ink,'), 'and the wordmark takes its colour from the palette')
  assert.ok(intro.includes("style={brandColor ? { '--home-ink': brandColor } : undefined}"))
})

test('an accent nobody has heard of falls back rather than drawing nothing', () => {
  assert.equal(accentOf({ accent: 'chartreuse' }).value, DEFAULT_ACCENT)
  assert.equal(accentOf(undefined).value, DEFAULT_ACCENT)
  assert.equal(accentOf({ accent: 'platinum' }).value, 'platinum')
})

test('an accent becomes the variables the stylesheet reads', () => {
  const vars = homeVars(accentOf({ accent: 'sapphire' }))
  assert.equal(vars['--home-rule'], accentOf({ accent: 'sapphire' }).rule)
  for (const key of ['--home-ground', '--home-orb-a', '--home-orb-b', '--home-rule', '--home-sheen', '--home-grid', '--home-sub']) {
    assert.ok(vars[key], `${key} is missing`)
  }
  assert.deepEqual(homeVars(undefined), homeVars(HOME_ACCENTS[0]), 'and nothing at all is the default')
})

// --- a dashboard's own app icon -------------------------------------------

test('an image beats the emoji, and the emoji beats the app’s own mark', () => {
  assert.deepEqual(spaceMark({ iconUrl: 'https://x/i.png', icon: '🚗' }), {
    kind: 'image',
    value: 'https://x/i.png',
  })
  assert.deepEqual(spaceMark({ icon: '🚗' }), { kind: 'emoji', value: '🚗' })
  assert.deepEqual(spaceMark({}), { kind: 'mark', value: '' })
  assert.deepEqual(spaceMark(undefined), { kind: 'mark', value: '' })
})

test('a field of spaces is not an icon', () => {
  assert.equal(spaceMark({ iconUrl: '   ', icon: '🚗' }).kind, 'emoji')
  assert.equal(spaceMark({ iconUrl: '', icon: '  ' }).kind, 'mark')
})

test('a new dashboard has both slots, empty', () => {
  const space = emptySpace('Sales', 2)
  assert.equal(space.icon, '')
  assert.equal(space.iconUrl, '')
  assert.equal(space.name, 'Sales')
})

// --- loading a Drive image ------------------------------------------------
// Two things a Drive link needs that a bare <img src> does not do, both
// written down in useImageFallback's own comment and both missed by the
// tiles -- which is exactly the second copy of the retry loop that comment
// warned about.

// --- the wiring -----------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const src = (p) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')

test('the way in is one document, under the same settings admins already own', () => {
  // `settings/{docId}` is already admin-write and world-read -- the
  // entrance plays before sign-in has resolved, and so does this.
  assert.equal(HOME_DOC, 'home')
  const hook = src('src/hooks/useWorkspace.js')
  assert.ok(hook.includes("doc(db, 'settings', HOME_DOC)"))
})

test('the way in remembers its look, so it never flashes the wrong one', () => {
  // The threshold is the FIRST thing anybody sees on every load. Painting
  // champagne while Firestore answers and then turning sapphire is not
  // slow, it is wrong briefly -- which is worse. Same machinery the
  // entrance uses, under a key no dashboard can have.
  const hook = src('src/hooks/useWorkspace.js')
  assert.ok(hook.includes("const HOME_LOOK_KEY = '__home'"))
  assert.ok(hook.includes('useState(() => rememberedLook(HOME_LOOK_KEY))'))
  assert.ok(hook.includes('if (data) rememberLook(HOME_LOOK_KEY, data)'))
})

test('the way in is edited by the same form a dashboard’s entrance is', () => {
  // One document shape, one editor. Two editors over one model is two
  // things to keep in step, and the second is always the one that misses
  // a field -- which is how the way in ended up with a shorter list than
  // the entrances it stands in front of.
  const panel = src('src/pages/admin/EntrancePanel.jsx')
  assert.ok(panel.includes("export default function EntrancePanel({ docId = null, variant = 'dashboard' })"))
  assert.ok(panel.includes("const home = variant === 'home'"))
  // So it gets the logos, the tab icon, the announcements and the
  // duration -- every one of them, because they are the same form.
  for (const field of ['brandName', 'tagline', 'faviconUrl', 'enabled']) {
    assert.ok(panel.includes(`set({ ${field}:`), field)
  }
  assert.ok(panel.includes('set({ durationMs:'), 'and it holds for as long as an entrance does')
  assert.ok(panel.includes('<LogoControls'), 'both logo slots')
  assert.ok(panel.includes('ops.add'), 'and the announcements')
})

test('and it keeps the one control a dashboard’s entrance has no use for', () => {
  // The threshold is drawn by its own component, not by the splash, so it
  // takes a palette rather than one of the entrance grounds.
  const panel = src('src/pages/admin/EntrancePanel.jsx')
  assert.ok(panel.includes('{home && ('))
  assert.ok(panel.includes("set({ accent: a.value })"))
  assert.ok(panel.includes('accentOf(draft).value === a.value'))
})

test('both places that configure the way in open the same form', () => {
  for (const [file, imp] of [
    ['src/pages/admin/SpacesPanel.jsx', './EntrancePanel.jsx'],
    ['src/pages/SpacesHome.jsx', './admin/EntrancePanel.jsx'],
  ]) {
    const body = src(file)
    assert.ok(body.includes('<EntrancePanel docId={HOME_DOC} variant="home" />'), file)
    assert.ok(body.includes(imp), file)
  }
  // On the tiles it is lazy: the largest form in the project must not be
  // in the bundle a reader downloads before seeing a dashboard.
  assert.ok(src('src/pages/SpacesHome.jsx').includes("lazy(() => import('./admin/EntrancePanel.jsx'))"))
})

test('the hold is the same field an entrance already had', () => {
  // A second name for one number is a field an admin sets in one editor
  // and cannot find in the other.
  assert.equal(homeHold({ durationMs: 3000 }), 3000)
  assert.equal(homeHold({ holdMs: 3000 }), 3000, 'what it was called before, still read')
  assert.equal(homeHold({ durationMs: 3000, holdMs: 900 }), 3000, 'the shared name wins')
})

test('a dashboard’s name and app icon are set in the same row', () => {
  const panel = src('src/pages/admin/SpacesPanel.jsx')
  // Through a box that holds what is typed and saves after a pause, so a
  // late echo from the database cannot put deleted text back.
  assert.ok(panel.includes('onCommit={(v) => save({ ...space, name: v })}'))
  assert.ok(panel.includes('onCommit={(v) => save({ ...space, icon: v })}'))
  assert.ok(panel.includes('onCommit={(v) => save({ ...space, iconUrl: v })}'))
  // With the icon drawn beside the boxes that set it, through the one
  // component that knows how to load a Drive link.
  assert.ok(panel.includes('<SpaceIcon space={space}'))
  assert.ok(panel.includes("import SpaceIcon from '../../components/SpaceIcon.jsx'"))
})

test('the threshold and the tiles wear what was configured', () => {
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('const accent = accentOf(home)'))
  assert.ok(intro.includes('style={{ ...homeVars(accent), background: accent.ground }}'))
  assert.ok(
    intro.includes('useImageFallback(home?.[LOGO.url], box.request)'),
    'the mark, through the URL fallback'
  )

  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('const accent = accentOf(home)'))
  assert.ok(home.includes('<SpaceIcon'), 'and each tile its own icon')
  assert.ok(home.includes("import SpaceIcon from '../components/SpaceIcon.jsx'"))
})

// --- arranging them, on the screen the arrangement is for -----------------

test('the tiles are arranged where they are seen, by admins only', () => {
  // A mode rather than a second screen: the tiles being rearranged are the
  // tiles everybody sees, at the size they see them.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('canEdit={isAdmin && allowed.length > 0}'))
  assert.ok(home.includes('const [editing, setEditing] = useState(false)'))
  // And left the moment the right to be in it goes.
  assert.ok(home.includes('if (!isAdmin && editing) setEditing(false)'))
})

test('a drag reorders through the same two functions the sidebar uses', () => {
  // A list and two ids in, the rows whose number changed out. Only those
  // are written, so dropping something back where it came from is free.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('orderUpdates(reorder(allowed, moved, targetId))'))
  assert.ok(home.includes("setDoc(doc(db, 'spaces', u.id), { order: u.order }, { merge: true })"))
  // A drop on itself is not a move.
  assert.ok(home.includes('if (!moved || moved === targetId) return'))
})

test('the drop is accepted -- the browser refuses one nobody prevented', () => {
  const home = src('src/pages/SpacesHome.jsx')
  const at = home.indexOf('function TileEditor(')
  const body = home.slice(at)
  assert.ok(body.includes('e.preventDefault()'), 'on dragover')
  assert.ok(body.includes("e.dataTransfer.dropEffect = 'move'"))
  assert.ok(body.includes('draggable'))
})

test('a tile edits its own name and both kinds of icon', () => {
  const home = src('src/pages/SpacesHome.jsx')
  const at = home.indexOf('function TileEditor(')
  const body = home.slice(at)
  assert.ok(body.includes('onCommit={(v) => set({ name: v })}'))
  assert.ok(body.includes('onCommit={(v) => set({ icon: v })}'))
  assert.ok(body.includes('onCommit={(v) => set({ iconUrl: v })}'))
  assert.ok(body.includes('format={(v) => v.slice(0, 2)}'))
  // With the icon it will actually draw beside the boxes that set it.
  assert.ok(body.includes('<SpaceIcon'))
})

test('the first dashboard cannot be deleted from the tiles either', () => {
  // It is where everything that predates dashboards lives, and there is no
  // second place for it to go.
  const home = src('src/pages/SpacesHome.jsx')
  const at = home.indexOf('function TileEditor(')
  assert.ok(home.slice(at).includes('{space.id !== DEFAULT_SPACE && ('))
})

test('deleting one says what it holds first', () => {
  // Now counted by the server -- pages, spreadsheets, permissions, notes --
  // and asked about through the one flow every delete button uses. See
  // lib/purge.js and purge.test.js.
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes('const gone = await confirmAndPurge({'))
  assert.ok(src('src/lib/purgeClient.js').includes('{ preview: true }'))
})

test('a dashboard is made where the dashboards are', () => {
  const home = src('src/pages/SpacesHome.jsx')
  assert.ok(home.includes("emptySpace('New dashboard', spaces.length)"))
  assert.ok(home.includes('onClick={addSpace}'))
})

test('the stylesheet falls back to champagne when nothing has been set', () => {
  // A threshold drawn before its document has loaded still looks like the
  // front door rather than like nothing.
  const css = read('src/index.css').replace(/\s+/g, ' ')
  assert.ok(css.includes('var(--home-orb-a, rgba(212, 175, 110, 0.42))'))
  assert.ok(css.includes('var(--home-rule, rgba(212, 175, 110, 0.85))'))
  assert.ok(css.includes('var(--home-sheen, rgba(255, 236, 190, 1))'))
})

test('a dashboard icon is loaded the way a Drive link has to be', () => {
  const icon = src('src/components/SpaceIcon.jsx')
  // No single Drive endpoint serves every file: the candidates are walked.
  assert.ok(icon.includes("useImageFallback(mark.kind === 'image' ? mark.value : '', request)"))
  assert.ok(icon.includes('onError={img.onError}'))
  // Google refuses a request carrying a referrer it does not know, which
  // is every deployment of this dashboard -- a public file 403s without it.
  assert.ok(icon.includes('referrerPolicy="no-referrer"'))
})

test('and the threshold’s own mark carries the same two things', () => {
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('referrerPolicy="no-referrer"'))
  assert.ok(intro.includes('onError={mark.onError}'))
})

test('a link that answers nothing falls back rather than leaving a broken square', () => {
  // An empty box looks like the field was never filled in, which is the
  // opposite of what an admin who typed a bad link needs to see.
  const icon = src('src/components/SpaceIcon.jsx')
  assert.ok(icon.includes("mark.kind === 'image' && img.url && !img.exhausted"))
  assert.ok(icon.includes("const emoji = mark.kind === 'emoji' ? mark.value : String(space?.icon || '').trim()"))
})

test('every place a dashboard icon appears uses the one component', () => {
  // Four of them, and four hand-written <img> tags is four places to fix
  // the next time Drive changes an endpoint.
  for (const file of [
    'src/pages/SpacesHome.jsx',
    'src/components/SpaceButton.jsx',
    'src/pages/admin/SpacesPanel.jsx',
  ]) {
    const body = src(file)
    assert.ok(body.includes('SpaceIcon'), file)
    assert.equal(/<img/.test(body), false, `${file} still draws an icon by hand`)
  }
})
