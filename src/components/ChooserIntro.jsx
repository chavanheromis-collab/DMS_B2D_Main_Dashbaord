import { useCallback, useEffect, useRef, useState } from 'react'
import { accentOf, homeHold, homeVars, isDark } from '../lib/homeEntrance'
import { LOGO, MAIN_LOGO, logoBox } from '../lib/branding'
import { useImageFallback } from '../hooks/useImageFallback'
import EntranceBackground from './EntranceBackground.jsx'
import { showsGlow } from '../lib/entranceBackground'
import { loadEntranceFonts, textStyleFor } from '../lib/entranceText'

// ---------------------------------------------------------------------
// The threshold, before the dashboards
// ---------------------------------------------------------------------
// The entrance belongs to ONE dashboard -- its brand, its theme, its
// announcements -- so it cannot play until somebody has said which one they
// are opening. That leaves the first thing anybody sees as a grid of tiles
// on a grey page, which is a filing cabinet rather than an arrival.
//
// So the way in is this: the account's own name, held for a beat on a dark
// warm ground, and then lifted to show the tiles underneath. Afterwards the
// dashboard they picked plays its OWN entrance -- two moments, deliberately
// unalike, in the order somebody actually moves through them.
//
// Three rules, and the third is the one that keeps it from becoming a toll
// gate people learn to hate:
//
//   IT ONLY PLAYS WHERE THERE IS A CHOICE. Somebody with one dashboard is
//   on their way through to its own entrance, and two full-screen brand
//   moments back to back is one too many. They get the dark ground and
//   then their dashboard's entrance, with nothing cut off half-played.
//
//   IT IS SKIPPABLE. Click, any key, or the timer -- the same three exits
//   the entrance has, for the same reason: the one thing worse than no
//   intro is one that cannot be got past.
//
//   IT PLAYS ONCE PER LOAD. Module state, set on dismissal rather than on
//   mount, exactly as the entrance tracks its own -- see SplashScreen.jsx
//   for why that distinction matters under StrictMode.
//
//   IT PLAYS ON ARRIVAL, NOT ON EVERY LOAD. A refresh to pull newer
//   numbers out of a sheet is not somebody walking in, and a front door
//   that opens four times an hour is a door people learn to click past
//   without looking. See lib/arrival.js.
//
// Which leaves one way to see it on purpose: pressing the dashboard's name
// in the sidebar. That is somebody asking to go back out to the tiles, and
// asking is the best reason there is to play it -- so an asked-for
// threshold overrides both the once-per-load flag and the arrival clock.

/** How long the lift takes. Matches `.vault-lift` in index.css. */
const LIFT_MS = 760

let playedThisLoad = false

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * Whether the threshold should play at all, and how it ends.
 *
 * `arriving` is the clock's answer -- a new tab, or a tab that has been
 * away long enough that coming back is coming in. `asked` is somebody
 * pressing the dashboard's name to come out here, which beats the clock
 * and beats having played already: it is the one case where a person
 * explicitly wanted this screen.
 *
 * Reduced motion beats both. A full-screen animation is the exact thing
 * that setting is set for, and there is nothing behind the threshold that
 * is not also on the page underneath it.
 */
export function useChooserIntro({ arriving = true, asked = false } = {}) {
  const [show, setShow] = useState(
    () => !prefersReducedMotion() && (asked || (arriving && !playedThisLoad))
  )

  const done = useCallback(() => {
    playedThisLoad = true
    setShow(false)
  }, [])

  return { show, done }
}

/**
 * Drawn only once the tiles behind it are ready to be shown -- a threshold
 * that lifted onto a spinner would be a threshold wasted. What covers the
 * wait before that is the same dark ground with nothing on it, so the two
 * are one continuous room rather than a flash of one screen inside another.
 *
 * `home` is what an admin set: the palette, the mark, and how long it
 * holds. Everything it does not say has a default that looks finished, so
 * an account that never opens the panel still gets a front door.
 */
export default function ChooserIntro({ home, brand, tagline, onDone }) {
  const accent = accentOf(home)
  // What lifts a mark off the ground it is on. The same soft halo that
  // makes a logo glow on near-black turns into a smear on ivory.
  const glow = isDark(accent)
    ? 'drop-shadow(0 0 38px rgba(148, 163, 184, 0.35))'
    : 'drop-shadow(0 10px 22px rgba(60, 46, 24, 0.20))'
  // BOTH marks, exactly as a dashboard's entrance draws them -- the
  // group's above the division's, which is how a business with two of them
  // says it. They are the same fields, edited by the same form, so the way
  // in cannot end up showing fewer of them than the entrance it precedes.
  //
  // Through the shared fallback, which is what stops a mark "not loading":
  // a Drive link has several endpoints and only some of them answer for
  // any given file. See hooks/useImageFallback.js.
  const mainBox = logoBox(home, MAIN_LOGO)
  const mainMark = useImageFallback(home?.[MAIN_LOGO.url], mainBox.request)
  const box = logoBox(home, LOGO)
  const mark = useImageFallback(home?.[LOGO.url], box.request)
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(false)
  const liftTimer = useRef(null)

  // How the admin styled the name and the tagline. See lib/entranceText.js.
  // The name is painted by the sheen -- a gradient seen THROUGH the letters
  // -- so its colour goes to the sheen's own ink, and a shadow has to be a
  // drop-shadow on the word: an ordinary text-shadow would show through
  // the see-through letters as a smudge.
  const { color: brandColor, textShadow: brandShadow, ...brandText } = textStyleFor(home, 'brand')
  const taglineText = textStyleFor(home, 'tagline')
  useEffect(() => loadEntranceFonts(home), [home])

  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    setLeaving(true)
    // The component stays mounted through the lift so the animation has
    // something to run on; the caller hears about it once it is over.
    liftTimer.current = setTimeout(onDone, LIFT_MS)
  }, [onDone])

  useEffect(() => {
    const timer = setTimeout(finish, homeHold(home))
    const onKey = () => finish()
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish])

  // The lift is the one timer that outlives the gesture that started it.
  // Somebody whose grants change mid-play -- or who skips straight through
  // to a dashboard -- takes this component with them, and a timer still
  // holding a callback into it is a write to something that is gone.
  useEffect(() => () => clearTimeout(liftTimer.current), [])

  return (
    <div
      onClick={finish}
      className={`fixed inset-0 z-[9998] flex cursor-pointer items-center justify-center overflow-hidden ${
        leaving ? 'vault-lift' : ''
      }`}
      style={{ ...homeVars(accent), background: accent.ground }}
    >
      {/* The admin's picture for the way in, under everything else. See
          lib/entranceBackground.js. */}
      <EntranceBackground source={home} ground={accent.ground} />
      {showsGlow(home) && (
        <>
          <span aria-hidden className="vault-orb vault-orb-a" />
          <span aria-hidden className="vault-orb vault-orb-b" />
          {/* The same faint grid the entrance uses, at a quarter of its
              strength: enough to give the black a surface, not enough to be
              a pattern anybody notices. */}
          <span aria-hidden className="splash-grid" style={{ '--splash-grid': accent.grid }} />
        </>
      )}

      <div className="relative flex w-full max-w-xl flex-col items-center px-6 text-center">
        {/* The group's mark, above its name -- the order a business with
            several dashboards reads. Nothing at all when none is set, which
            is a perfectly good threshold and what most accounts leave it
            at. */}
        {mainMark.url && !mainMark.exhausted && (
          <img
            key={mainMark.url}
            src={mainMark.url}
            onError={mainMark.onError}
            alt=""
            referrerPolicy="no-referrer"
            decoding="async"
            className="vault-fade object-contain"
            style={{
              maxHeight: mainBox.height,
              maxWidth: mainBox.maxWidth,
              marginBottom: mainBox.gap,
              // A glow lifts a mark off a dark ground and smears it on a
              // pale one, so the pale rooms get a shadow instead.
              filter: glow,
            }}
          />
        )}

        {mark.url && !mark.exhausted && (
          <img
            key={mark.url}
            src={mark.url}
            onError={mark.onError}
            alt=""
            // Google refuses an image request carrying a referrer from an
            // origin it does not know, which is every deployment of this
            // dashboard -- without this a perfectly public file 403s.
            referrerPolicy="no-referrer"
            decoding="async"
            className="vault-fade mb-6 object-contain"
            style={{ maxHeight: box.height, maxWidth: box.maxWidth, filter: glow }}
          />
        )}

        <span className="vault-rule mb-7 w-28" style={{ animationDelay: '120ms' }} />

        {/* The colour comes from the palette, not from the class: the same
            wordmark has to read as white on near-black and as espresso on
            ivory, and only the sheen knows which. */}
        <h1
          className="vault-word text-2xl font-light uppercase sm:text-4xl"
          style={{
            color: accent.ink,
            ...brandText,
            ...(brandShadow ? { filter: 'drop-shadow(0 2px 10px rgba(0, 0, 0, 0.55))' } : null),
          }}
        >
          <span className="vault-sheen" style={brandColor ? { '--home-ink': brandColor } : undefined}>
            {brand}
          </span>
        </h1>

        {tagline && (
          <p
            className="vault-fade mt-4 text-[11px] uppercase tracking-[0.34em] sm:text-xs"
            style={{ animationDelay: '760ms', color: accent.sub, ...taglineText }}
          >
            {tagline}
          </p>
        )}

        <span className="vault-rule mt-7 w-44" style={{ animationDelay: '900ms' }} />
      </div>
    </div>
  )
}
