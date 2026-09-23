import { useCallback, useEffect, useRef, useState } from 'react'
import { accentOf, homeHold, homeVars, markBox } from '../lib/homeEntrance'
import { useImageFallback } from '../hooks/useImageFallback'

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

/** Whether the threshold should play at all, and how it ends. */
export function useChooserIntro() {
  const [show, setShow] = useState(() => !playedThisLoad && !prefersReducedMotion())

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
  const box = markBox(home)
  // Through the shared fallback, which is what stops a mark "not loading":
  // a Drive link has several endpoints and only some of them answer for
  // any given file. See hooks/useImageFallback.js.
  const mark = useImageFallback(home?.logoUrl, box.request)
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(false)

  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    setLeaving(true)
    // The component stays mounted through the lift so the animation has
    // something to run on; the caller hears about it once it is over.
    setTimeout(onDone, LIFT_MS)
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

  return (
    <div
      onClick={finish}
      className={`fixed inset-0 z-[9998] flex cursor-pointer items-center justify-center overflow-hidden ${
        leaving ? 'vault-lift' : ''
      }`}
      style={{ ...homeVars(accent), background: accent.ground }}
    >
      <span aria-hidden className="vault-orb vault-orb-a" />
      <span aria-hidden className="vault-orb vault-orb-b" />
      {/* The same faint grid the entrance uses, at a quarter of its
          strength: enough to give the black a surface, not enough to be a
          pattern anybody notices. */}
      <span aria-hidden className="splash-grid" style={{ '--splash-grid': accent.grid }} />

      <div className="relative flex w-full max-w-xl flex-col items-center px-6 text-center">
        {/* The group's mark, above its name -- the order a business with
            several dashboards reads. Nothing at all when none is set, which
            is a perfectly good threshold and what most accounts leave it
            at. */}
        {mark.url && !mark.exhausted && (
          <img
            src={mark.url}
            onError={mark.onError}
            alt=""
            className="vault-fade mb-6 object-contain drop-shadow-[0_0_38px_rgba(148,163,184,0.35)]"
            style={{ height: box.height, maxWidth: box.maxWidth }}
          />
        )}

        <span className="vault-rule mb-7 w-28" style={{ animationDelay: '120ms' }} />

        <h1 className="vault-word text-2xl font-light uppercase text-white sm:text-4xl">
          <span className="vault-sheen">{brand}</span>
        </h1>

        {tagline && (
          <p
            className="vault-fade mt-4 text-[11px] uppercase tracking-[0.34em] sm:text-xs"
            style={{ animationDelay: '760ms', color: accent.sub }}
          >
            {tagline}
          </p>
        )}

        <span className="vault-rule mt-7 w-44" style={{ animationDelay: '900ms' }} />
      </div>
    </div>
  )
}
