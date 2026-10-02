// The entrance arrives whole: measured frame by frame, it used to arrive in
// pieces -- logos opening up under the name, cards shoving the column, and
// an invisible layer over the app. See lib/entranceReady.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  FIRST_VISIT_WAIT_MS,
  IMAGE_WAIT_MS,
  SETTLE_WAIT_MS,
  entranceStage,
  fitLogo,
  logoMaxWidth,
} from './entranceReady.js'

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

// --- when it shows ----------------------------------------------------------

test('it waits for the logos as well as the read', () => {
  const s = entranceStage({ known: true, settled: true, waited: false, imagesIn: false, imageWaited: false })
  assert.equal(s.content, true)
  assert.equal(s.ready, false, 'shown with its logos still at zero height')
  assert.equal(s.visible, true, 'the ground is up meanwhile')
  assert.equal(entranceStage({ known: true, settled: true, imagesIn: true }).ready, true)
})

test('every wait is capped', () => {
  // A logo that never arrives still lets the entrance in...
  assert.equal(entranceStage({ known: true, settled: true, imagesIn: false, imageWaited: true }).ready, true)
  // ...and so does a read that never lands.
  assert.equal(entranceStage({ known: false, settled: false, waited: true, imagesIn: true }).ready, true)
  assert.ok(IMAGE_WAIT_MS > 0 && IMAGE_WAIT_MS <= 3000)
})

test('a returning visitor waits for the cards, with the ground already painted', () => {
  // 600ms was routinely shorter than the read, so the cards landed after
  // the column had centred without them.
  const s = entranceStage({ known: true, settled: false, waited: false })
  assert.equal(s.content, false)
  assert.equal(s.visible, true)
  assert.equal(s.waitFor, SETTLE_WAIT_MS)
  assert.ok(SETTLE_WAIT_MS >= 1000)
})

test('a first visit paints nothing it would have to take back', () => {
  const s = entranceStage({ known: false, settled: false, waited: false })
  assert.equal(s.visible, false)
  assert.equal(s.waitFor, FIRST_VISIT_WAIT_MS)
  assert.ok(FIRST_VISIT_WAIT_MS > SETTLE_WAIT_MS)
})

test('ready is never invisible', () => {
  // A first visit whose read never landed was ready at zero opacity: every
  // animation played to nobody, over an app nobody could click.
  for (const known of [true, false]) {
    for (const settled of [true, false]) {
      const s = entranceStage({ known, settled, waited: true, imagesIn: true })
      if (s.ready) assert.equal(s.visible, true)
    }
  }
  assert.equal(entranceStage({ settled: true, imagesIn: true }).waitFor, 0)
})

// --- how big a logo is -------------------------------------------------------

const box = { height: 268, maxWidth: 724, gap: 0, request: 1448 }

test('a logo is never wider than the screen', () => {
  // The real case: a 268px-tall wordmark drawn 603px wide on a 390px phone.
  assert.equal(logoMaxWidth(box, 390), 342)
  assert.equal(logoMaxWidth(box, 1920), 724)
  assert.equal(logoMaxWidth(box, 0), 724, 'no screen width known: the box alone')
})

test('a logo takes its room before it paints, at the size the browser would draw', () => {
  // Wide file: limited by the screen on a phone, by the height on a desktop.
  assert.deepEqual(fitLogo({ width: 1448, height: 640 }, box, 390), { width: 342, height: 151 })
  assert.deepEqual(fitLogo({ width: 1448, height: 640 }, box, 1920), { width: 606, height: 268 })
  // Never enlarged past the file.
  assert.deepEqual(fitLogo({ width: 120, height: 60 }, box, 1920), { width: 120, height: 60 })
  // Unknown until it has loaded.
  assert.equal(fitLogo({ width: 0, height: 0 }, box, 1920), null)
  assert.equal(fitLogo(null, box, 1920), null)
})

// --- the splash uses all of it ----------------------------------------------

test('the splash fetches its logos first, and glides anything late', () => {
  const splash = read('../components/SplashScreen.jsx')
  assert.ok(splash.includes('const logoIn = useImageReady(logo)'))
  assert.ok(splash.includes('const mainIn = useImageReady(mainLogo)'))
  // Shown once, shown for good: a logo address changing after the read
  // must not replay the arrival.
  assert.ok(splash.includes('if (stage.ready) shownRef.current = true'))
  assert.ok(splash.includes('useGlide(columnRef, ready)'))
  assert.ok(splash.includes('new ResizeObserver('))
})

test('the logo is fetched through the address the image will use', () => {
  const hook = read('../hooks/useImageReady.js')
  assert.ok(hook.includes("probe.referrerPolicy = 'no-referrer'"), 'Drive refuses it, and the entrance waits for nothing')
  assert.ok(hook.includes('onError.current?.()'), 'a refusal does not move the fallback on')
})

test('the background photograph fades in rather than popping', () => {
  const bg = read('../components/EntranceBackground.jsx')
  assert.ok(bg.includes('onLoad={() => setLoadedUrl(img.url)}'))
  assert.ok(bg.includes("transition: 'opacity 700ms ease'"))
})
