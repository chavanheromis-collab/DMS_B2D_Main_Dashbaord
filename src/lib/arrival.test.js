import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { ARRIVAL_KEY, AWAY_MS, isFreshArrival, openArrival } from './arrival.js'
import { opensChooser } from './spaces.js'

// ---------------------------------------------------------------------
// Arriving, versus carrying on
// ---------------------------------------------------------------------
// The threshold and the tiles played on every load, which is right the
// first time and wrong the fourth: a refresh to pull newer numbers out of
// a sheet is not somebody walking in, and being thrown back to the tiles
// loses the page they were reading to ask a question they answered two
// minutes ago.
//
// What is worth defending here is the direction each mistake fails in. A
// tab that cannot be read about must get the ceremony, because that is
// what the app did before it could ask. And a stamp that cannot be trusted
// -- missing, broken, or from a clock that has been put back -- must also
// get it, because the alternative is a front door that stays shut for
// hours with no way to reopen it.

const MIN = 60 * 1000

/** sessionStorage, as far as this module is concerned. */
function fakeStore(initial = null) {
  const cell = { value: initial }
  return {
    cell,
    getItem: (k) => (k === ARRIVAL_KEY ? cell.value : null),
    setItem: (k, v) => {
      if (k === ARRIVAL_KEY) cell.value = String(v)
    },
  }
}

// --- where the line is ----------------------------------------------------

test('half an hour is the line, and it is the line on both sides of itself', () => {
  assert.equal(AWAY_MS, 30 * 60 * 1000)
  const now = 1_000_000_000
  assert.equal(isFreshArrival(now - 29 * MIN, now), false, 'just inside is still the same visit')
  assert.equal(isFreshArrival(now - 30 * MIN, now), true, 'exactly the line counts as away')
  assert.equal(isFreshArrival(now - 31 * MIN, now), true)
  assert.equal(isFreshArrival(now - 9 * 60 * MIN, now), true, 'since before lunch')
})

test('a refresh a moment later keeps the visit going', () => {
  const now = 1_000_000_000
  assert.equal(isFreshArrival(now - 1, now), false)
  assert.equal(isFreshArrival(now, now), false)
  assert.equal(isFreshArrival(now - 5 * MIN, now), false)
})

test('a tab that has never been here is somebody arriving', () => {
  // This is what gives "open it fresh in a new tab" its answer for free:
  // sessionStorage is per tab, so a new one has nothing stored.
  const now = 1_000_000_000
  assert.equal(isFreshArrival(null, now), true)
  assert.equal(isFreshArrival(undefined, now), true)
  assert.equal(isFreshArrival('', now), true)
})

test('a stamp that cannot be believed is treated as no stamp at all', () => {
  // Every one of these fails TOWARDS the ceremony. The other direction is
  // a front door that will not open, and nobody can clear a key they
  // cannot see.
  const now = 1_000_000_000
  assert.equal(isFreshArrival('yesterday', now), true, 'not a number')
  assert.equal(isFreshArrival(NaN, now), true)
  assert.equal(isFreshArrival(0, now), true, 'the epoch is not a real visit')
  assert.equal(isFreshArrival(-5, now), true)
  // A clock put back an hour would make a stamp look like it is from the
  // future. Reading that as "seconds ago" would suppress the threshold
  // until the clock caught up.
  assert.equal(isFreshArrival(now + 60 * MIN, now), true)
})

test('the window is a parameter, so the rule can be read without being 30 minutes', () => {
  const now = 1_000_000_000
  assert.equal(isFreshArrival(now - 90 * 1000, now, 60 * 1000), true)
  assert.equal(isFreshArrival(now - 30 * 1000, now, 60 * 1000), false)
})

// --- deciding and stamping, in that order --------------------------------

test('the decision is made from the PREVIOUS load, then this one is stamped', () => {
  // Read after write and every load looks recent, so the threshold would
  // never play again for the life of the tab. That is the whole reason
  // this is one function and not a reader beside a writer.
  const store = fakeStore()
  const first = 1_000_000_000

  assert.equal(openArrival(store, first), true, 'nothing stored -- a new tab')
  assert.equal(store.cell.value, String(first), 'and this load is now on the record')

  const soon = first + 5 * MIN
  assert.equal(openArrival(store, soon), false, 'five minutes later is the same visit')
  assert.equal(store.cell.value, String(soon))
})

test('every load stamps, so an afternoon of refreshing never sees the door again', () => {
  // The clock is between LOADS, not from when the visit began. Somebody
  // refreshing their way through a long session keeps resetting it; only a
  // gap resets the ceremony.
  const store = fakeStore()
  let now = 1_000_000_000
  assert.equal(openArrival(store, now), true)
  for (let i = 0; i < 12; i += 1) {
    now += 20 * MIN
    assert.equal(openArrival(store, now), false, `refresh ${i + 1} is still the same visit`)
  }
  // Then lunch.
  now += 45 * MIN
  assert.equal(openArrival(store, now), true)
})

test('a load stamps even when it decided this was an arrival', () => {
  // Otherwise the threshold would play, then play again on the very next
  // refresh, because nothing had recorded that it just did.
  const store = fakeStore()
  const now = 1_000_000_000
  assert.equal(openArrival(store, now), true)
  assert.equal(openArrival(store, now + MIN), false)
})

test('storage that throws gives the behaviour the app had before it asked', () => {
  // Private modes and locked-down browsers. Every load is an arrival,
  // which is a front door rather than a silent grid -- and a load must not
  // fail because a tab will not remember it.
  const hostile = {
    getItem: () => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('denied')
    },
  }
  assert.equal(openArrival(hostile, 1_000_000_000), true)
  assert.equal(openArrival(hostile, 1_000_000_000 + MIN), true)
  // And no store at all -- a render somewhere there is no window.
  assert.equal(openArrival(null, 1_000_000_000), true)
  assert.equal(openArrival(undefined, 1_000_000_000), true)
})

test('a store that can be read but not written still answers, once', () => {
  // The read succeeds and the write is refused, so the tab keeps giving
  // the same answer rather than half-updating into nonsense.
  const readOnly = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota')
    },
  }
  assert.equal(openArrival(readOnly, 1_000_000_000), true)
})

// --- what the gate does with the answer -----------------------------------

test('a reload only asks which dashboard once the visit has gone cold', () => {
  // The change people actually feel: refreshing a page you are working on
  // keeps you on it.
  assert.equal(opensChooser('/d/p1', 'reload', false), false)
  assert.equal(opensChooser('/d/p1', 'reload', true), true)
})

test('the root still asks, every time, because it is not a question of ceremony', () => {
  // Nothing in `/` names a dashboard. There is no other answer to give,
  // cold visit or not.
  assert.equal(opensChooser('/', 'reload', false), true)
  assert.equal(opensChooser('/', 'navigate', false), true)
  assert.equal(opensChooser('', 'navigate', false), true)
  assert.equal(opensChooser(null, 'navigate', false), true)
})

test('a link is still a link, however long the tab has been sitting', () => {
  // A cold arrival must not turn a shared link into a chooser -- that is
  // the one thing a link cannot survive.
  assert.equal(opensChooser('/d/p1', 'navigate', true), false)
  assert.equal(opensChooser('/s/sp_hero', 'navigate', true), false)
  assert.equal(opensChooser('/s/sp_hero', 'reload', true), false)
  assert.equal(opensChooser('/admin', 'reload', true), false)
  assert.equal(opensChooser('/dashboards', 'reload', true), false, 'already there')
})

test('a browser that reports no navigation type is treated as following a link', () => {
  // Guessing "reload" would break exactly the links above.
  assert.equal(opensChooser('/d/p1', '', true), false)
  assert.equal(opensChooser('/d/p1', undefined, true), false)
  assert.equal(opensChooser('/d/p1', 'back_forward', true), false)
})

test('the old two-argument call still means what it used to', () => {
  // `fresh` defaults to true, which is both what a browser that cannot
  // remember answers and what this did before it could ask.
  assert.equal(opensChooser('/d/p1', 'reload'), true)
  assert.equal(opensChooser('/d/p1', 'navigate'), false)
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

test('the question is asked once per tab, and both askers get the same answer', () => {
  // `openArrival` stamps, so asking it twice would give two different
  // answers -- and the two callers (the gate that redirects, the screen
  // that plays the threshold) have to agree or one of them is wrong.
  const lib = src('src/lib/arrival.js')
  assert.ok(lib.includes('let decided = null'))
  assert.ok(lib.includes('if (decided === null) decided = openArrival(tabStore(), now)'))
  assert.ok(src('src/App.jsx').includes('freshArrival()'))
  assert.ok(src('src/pages/SpacesHome.jsx').includes('arriving: freshArrival(),'))
})

test('it is the tab that remembers, not the browser', () => {
  // localStorage would make a second tab inherit the first one's visit and
  // open with no ceremony at all -- the exact case somebody means by
  // "open it fresh in a new tab".
  const lib = src('src/lib/arrival.js')
  assert.ok(lib.includes('window.sessionStorage'))
  assert.equal(/localStorage/.test(lib), false)
})

test('asking for the threshold on purpose does not clear the stamp', () => {
  // It travels as navigation state instead. Clearing would leave the tab
  // with no stamp until its next load: pick a dashboard, work two minutes,
  // refresh, and the gap would read as a new tab and throw you back out.
  const lib = src('src/lib/arrival.js')
  assert.equal(/removeItem/.test(lib), false)
  assert.ok(src('src/components/SpaceButton.jsx').includes('state: { intro: true }'))
  assert.ok(src('src/pages/SpacesHome.jsx').includes("asked: nav?.intro === true,"))
})

test('a request for the threshold outranks both the clock and having played', () => {
  // Somebody pressing the dashboard's name has asked for exactly that
  // screen, which is a better reason than any rule about when it is due.
  const intro = src('src/components/ChooserIntro.jsx')
  assert.ok(intro.includes('!prefersReducedMotion() && (asked || (arriving && !playedThisLoad))'))
  // Reduced motion still beats both: a full-screen animation is the thing
  // that setting exists for, and nothing behind the threshold is missing
  // from the page underneath it.
  assert.ok(/asked \|\|/.test(intro) && intro.indexOf('prefersReducedMotion()') < intro.indexOf('asked ||'))
})
