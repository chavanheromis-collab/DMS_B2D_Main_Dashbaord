import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MAIN_LOGO, entranceDuration, liveEntranceItems, logoBox, resolveBrand } from '../lib/branding'
import { backdropClass, backdropOf, themeOf, themeVars } from '../lib/entranceThemes'
import { entranceIsKnown, entranceIsSettled } from '../lib/entranceMemory'
import { IMAGE_WAIT_MS, entranceStage, fitLogo, logoMaxWidth } from '../lib/entranceReady'
import { useImageReady } from '../hooks/useImageReady'
import { celebrates, celebrationFor } from '../lib/celebrate'
import Celebration from './Celebration.jsx'
import { useImageFallback } from '../hooks/useImageFallback'
import EntranceBackground from './EntranceBackground.jsx'
import { showsGlow } from '../lib/entranceBackground'
import { loadEntranceFonts, textStyleFor } from '../lib/entranceText'

export const BRAND_NAME = import.meta.env?.VITE_BRAND_NAME || 'Chavan Udyog Samuh'
export const BRAND_TAGLINE = import.meta.env?.VITE_BRAND_TAGLINE || 'Business Intelligence Dashboard'

/**
 * Has the entrance already played and been dismissed during THIS page load?
 *
 * Module state, which is exactly the lifetime we want: it resets on every
 * refresh or fresh navigation to the app (so the entrance plays again, as
 * intended), but survives in-app route changes (so bouncing to the admin
 * panel and back doesn't replay it).
 *
 * Deliberately set on DISMISSAL rather than on mount. React StrictMode
 * mounts, unmounts and remounts every component in development; a flag set
 * at mount time would already be true by the remount and the entrance would
 * never appear while developing. Dismissal only happens after the animation
 * has actually run, which is long after StrictMode's double-mount.
 */
let dismissedThisLoad = false

// Arrivals that have already had their entrance, by history entry. So
// pressing Back onto the page a dashboard was entered on does not play it
// a second time -- the entry is the same one, and it has had its turn.
const replayed = new Set()

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * The branded entrance. Plays on every page load — refresh it and you see it
 * again — but not when moving between pages inside the app, where it would
 * be an obstacle rather than a flourish.
 *
 * Escapable three ways (click, any key, and a timer) because the one thing
 * worse than no intro is one a user can't get past.
 */
export function useSplash(hold = false, replay = null) {
  const [show, setShow] = useState(() => {
    // Reduced motion skips it entirely: this animation is large, moving and
    // purely decorative, so the honest response to "I don't want motion" is
    // not to play it at all rather than to play it faster.
    if (prefersReducedMotion()) return false
    return !dismissedThisLoad && !hold
  })

  /**
   * Held back while no dashboard has been chosen.
   *
   * An entrance belongs to ONE dashboard -- its brand, its theme, its
   * announcements -- so playing it before the choice means playing
   * whichever one this browser happened to be in last, and then changing
   * rooms under somebody who has just picked a different one. So on a load
   * that is going to ask, this waits, and plays the moment the answer is
   * in, wearing the livery of whatever was picked.
   *
   * A layout effect rather than an ordinary one: it runs before the browser
   * paints, so the dashboard underneath is never on screen for a frame
   * before the entrance covers it.
   */
  //
  // `replay` is a navigation that ASKED for the entrance -- a dashboard just
  // picked on the tiles. That is arriving, so it plays even if an entrance
  // already played earlier in this load; the once-per-load rule is about
  // moving between pages, not about walking into a dashboard.
  useLayoutEffect(() => {
    if (hold || prefersReducedMotion()) return
    const asked = replay !== null && !replayed.has(replay)
    if (dismissedThisLoad && !asked) return
    if (asked) replayed.add(replay)
    setShow(true)
  }, [hold, replay])

  const dismiss = useCallback(() => {
    dismissedThisLoad = true
    setShow(false)
  }, [])

  return { show, dismiss }
}

export default function SplashScreen({ onDone, entrance }) {
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(false)

  // Whether the entrance is known well enough to draw.
  //
  // It used to be drawn immediately, on whatever `entrance` happened to be
  // -- which before the read landed was nothing, so a workspace set to Sand
  // opened on Midnight and then changed in front of the reader. Not slow:
  // wrong, briefly, which is worse than late.
  //
  // A browser that has opened this dashboard before knows the answer on the
  // first frame (see lib/entranceMemory.js), so this wait is a first visit
  // only -- and it is capped, because a read that never lands must not leave
  // somebody looking at nothing.
  //
  // Shown when the REAL read has landed -- not merely when the browser
  // remembers what it looked like. The memory says what to paint; only the
  // read says whether the announcements are in. Painting on the memory
  // alone is why the entrance arrived in three stages: logo, then wordmark,
  // then the cards shoving both of them up the screen as the column
  // re-centred around them.
  //
  // Whether there is a GROUND to paint, which is a different question from
  // whether there is a whole entrance to show. The browser's memory answers
  // the first on the very first frame; only the live read answers the
  // second, because the announcements are deliberately not remembered.
  const known = entranceIsKnown(entrance)
  const settled = entranceIsSettled(entrance)

  // How long to wait for that read: a returning visitor's ground is already
  // on screen, a first visit has nothing to show at all. See
  // lib/entranceReady.js for why these are no longer one short wait.
  const [waited, setWaited] = useState(false)
  const waitFor = entranceStage({ known, settled, waited }).waitFor
  useEffect(() => {
    if (!waitFor) return undefined
    const timer = window.setTimeout(() => setWaited(true), waitFor)
    return () => window.clearTimeout(timer)
  }, [waitFor])

  const items = liveEntranceItems(entrance)
  const brand = resolveBrand(entrance, BRAND_NAME, BRAND_TAGLINE)
  // How the admin styled each piece of text -- only what they set; the
  // rest keeps this design. See lib/entranceText.js.
  const brandText = textStyleFor(entrance, 'brand')
  const taglineText = textStyleFor(entrance, 'tagline')
  const itemTitleText = textStyleFor(entrance, 'itemTitle')
  const itemSubText = textStyleFor(entrance, 'itemSub')
  const hintText = textStyleFor(entrance, 'hint')
  // A display face is fetched the moment it is known to be wanted.
  useEffect(() => loadEntranceFonts(entrance), [entrance])
  const duration = entranceDuration(entrance, items.length)
  const theme = themeOf(entrance)
  const backdrop = backdropOf(entrance)
  // Somebody has hit a number, so the whole screen says so -- for as long
  // as the entrance is up, which is what `duration` is.
  const celebration = celebrationFor(items)

  // Asked for at 520px: the logo can render up to 260px wide, and the
  // entrance is the last place a soft image is acceptable.
  //
  // Through the shared fallback, which is the fix for a logo that "does not
  // load": this used to take the single best Drive URL and HIDE the image
  // when it failed, so a file whose CDN copy had not been generated yet
  // simply never appeared. Now it walks every endpoint Drive offers.
  // Asked for at twice the size it is drawn at: the entrance is the one
  // place in this app where a soft logo is not acceptable, and every screen
  // worth impressing is a retina one.
  const box = logoBox(entrance)
  const logo = useImageFallback(entrance?.logoUrl, box.request)

  // The second mark, drawn ABOVE that one. Same model, different keys --
  // its own size, its own gap, its own backdrop -- so an admin can put a
  // wide group lockup over a small division mark without one setting
  // fighting the other.
  //
  // No stock fallback here, deliberately. The logo below has one because
  // the entrance has always shown SOMETHING; giving this slot one too
  // would put a second mark on every workspace that never asked for one.
  const mainBox = logoBox(entrance, MAIN_LOGO)
  const mainLogo = useImageFallback(entrance?.[MAIN_LOGO.url], mainBox.request)
  const mainBackdrop = backdropOf(entrance, MAIN_LOGO.backdrop)

  // Both logos, fetched before the entrance is shown. Mounted cold, a Drive
  // logo sat at zero height and then opened up, shoving the name and the
  // cards down the screen half a second in. Fetched here through the same
  // address, they are in the cache when they mount -- and their size is
  // known, so each takes its room before it paints. See hooks/useImageReady.
  const logoIn = useImageReady(logo)
  const mainIn = useImageReady(mainLogo)
  const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth
  const logoSize = fitLogo(logoIn, box, viewportWidth)
  const mainSize = fitLogo(mainIn, mainBox, viewportWidth)

  // The words and the cards are in (or the wait for them is over); the
  // logos then get a capped wait of their own, so a slow image delays the
  // entrance a little and never strands it.
  const content = entranceStage({ known, settled, waited }).content
  const [imageWaited, setImageWaited] = useState(false)
  useEffect(() => {
    if (!content) return undefined
    const timer = window.setTimeout(() => setImageWaited(true), IMAGE_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [content])
  const stage = entranceStage({ known, settled, waited, imagesIn: logoIn.ready && mainIn.ready, imageWaited })

  // Shown once, and then shown for good. The live read can change a logo's
  // address after the entrance is up; un-showing it then would replay the
  // whole arrival from the top.
  const shownRef = useRef(false)
  if (stage.ready) shownRef.current = true
  const ready = shownRef.current
  const visible = stage.visible || ready

  // Anything that still lands late -- a card after the cap, a logo after
  // its wait -- re-centres the column. It GLIDES there rather than jumping.
  const columnRef = useRef(null)
  useGlide(columnRef, ready)

  // One guarded exit path for all three triggers, so a click landing at the
  // same moment as the timer can't fire the transition twice.
  useEffect(() => {
    let fadeTimer

    function finish() {
      if (doneRef.current) return
      doneRef.current = true
      setLeaving(true)
      fadeTimer = window.setTimeout(onDone, 520) // let the fade-out play
    }

    // Nothing on screen, nothing to dismiss -- but the moment the ground is
    // up, a click or a key gets past it, even while the logos are still on
    // their way: an entrance must never be a wait nobody can skip.
    if (!visible) return undefined

    // The clock starts when the entrance is on screen, not when the
    // component mounts: a splash that spent half its life invisible would
    // be gone before it was read.
    const timer = ready ? window.setTimeout(finish, duration) : null
    window.addEventListener('keydown', finish)
    window.addEventListener('pointerdown', finish)
    return () => {
      // Both timers must be cleared: StrictMode unmounts and remounts this
      // component immediately in development, and a surviving fade timer
      // would dismiss the freshly remounted splash mid-animation.
      window.clearTimeout(timer)
      window.clearTimeout(fadeTimer)
      window.removeEventListener('keydown', finish)
      window.removeEventListener('pointerdown', finish)
    }
  }, [onDone, duration, ready, visible])

  const letters = brand.name.split('')
  // Announcements arrive from Firestore a moment after the splash opens, so
  // they're staggered in AFTER the wordmark has finished rather than being
  // part of the same run -- otherwise a slow read would drop them into a
  // half-finished animation.
  const itemsDelay = 500 + letters.length * 45

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col overflow-hidden ${leaving ? 'splash-out' : ''}`}
      style={{
        ...themeVars(theme),
        background: 'var(--splash-bg)',
        // The GROUND, as soon as there is one to paint -- which on any
        // visit after the first is the first frame. Held back only where
        // even that would be a guess, and faded rather than appearing, so a
        // first visit reads as the entrance arriving and not as a flicker.
        //
        // And always once it is READY: a first visit whose read never
        // landed used to be ready at zero opacity -- every animation played
        // to nobody, and an invisible layer sat over the app until it ran out.
        opacity: visible ? 1 : 0,
        transition: 'opacity 220ms ease',
      }}
      aria-hidden={!ready}
      role="presentation"
    >
      {/* The admin's picture, if there is one, under everything else --
          toned by its own opacity, blur and veil. See
          lib/entranceBackground.js. */}
      <EntranceBackground source={entrance} ground={theme.bg} />

      {/* Slow drifting colour fields, well below the text in contrast so the
          wordmark stays the thing your eye lands on. Left off over a
          picture when the admin asked for the picture alone. */}
      {showsGlow(entrance) && (
        <>
          <div className="splash-orb splash-orb-a" />
          <div className="splash-orb splash-orb-b" />
          <div className="splash-grid" />
        </>
      )}

      {/* Held until the entrance is actually on screen: paper thrown behind
          a hidden splash is paper nobody sees. */}
      {celebration && ready && <Celebration seed={celebration.seed} durationMs={duration} />}

      {/* Everything with an animation on it is MOUNTED when the entrance
          becomes visible, never before.

          This is the bug that put the announcements out of step: the splash
          was drawn on the first frame and merely held at zero opacity, so
          every delay -- the per-letter wordmark, the stagger on the cards --
          was counted from a moment nobody could see. By the time it faded
          in, the letters had finished and the cards were arriving into an
          entrance that was already half over.

          Mounted here, every clock starts when the thing it belongs to
          starts, and the composition arrives in the order it was written. */}
      {ready && (
      <>

      {/* The content COLUMN, which takes what is left after the hint has
          had its line -- rather than being centred in the whole screen with
          the hint floating over it. With a tall logo, a long name and three
          announcements, those two used to collide: the hint sat at
          `bottom-8` and the cards grew down into it, and on a laptop the
          last row was already touching. Given the room instead, they cannot
          overlap at any size -- and if the entrance genuinely will not fit,
          it scrolls rather than hiding what did not. */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-6 text-center">
        {/* One block, centred by its own auto margins rather than by the
            column: `justify-center` on a scrolling column cuts the TOP off
            content taller than the screen, where auto margins fall back to
            the start. It is also the one thing the glide moves. */}
        <div ref={columnRef} className="my-auto flex w-full flex-col items-center">
        {/* An admin-supplied logo replaces the generic mark entirely -- the
            entrance is the one place a business's own identity belongs. It
            gets a soft glow behind it so a dark logo doesn't disappear into
            the near-black backdrop. */}
        {/* The main mark, above. Absent unless it was asked for -- and
            it takes no part in the fallback below it, so a broken link
            here cannot make the other logo disappear. */}
        {mainLogo.url && !mainLogo.exhausted && (
          <div
            className={`splash-mark flex items-center justify-center ${backdropClass(mainBackdrop)}`}
            style={{ marginBottom: mainBox.gap }}
          >
            <img
              key={mainLogo.url}
              src={mainLogo.url}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              onError={mainLogo.onError}
              className="w-auto object-contain"
              // Never wider than the screen, and its room taken before it
              // paints -- see fitLogo.
              style={{ maxHeight: mainBox.height, maxWidth: logoMaxWidth(mainBox, viewportWidth), ...(mainSize || {}) }}
            />
          </div>
        )}

        {logo.url && !logo.exhausted ? (
          // The gap is a setting and can be negative: a logo file is very
          // often mostly transparent, and the browser cannot see that. See
          // lib/branding.js.
          <div
            className={`splash-mark flex items-center justify-center ${backdropClass(backdrop)}`}
            style={{ marginBottom: box.gap }}
          >
            <img
              key={logo.url}
              src={logo.url}
              alt=""
              // Google refuses image requests carrying a referrer from an
              // origin it does not know, which is every deployment of this
              // dashboard -- without this a perfectly public file 403s, and
              // that was the other half of "the logo does not load".
              referrerPolicy="no-referrer"
              decoding="async"
              onError={logo.onError}
              className="w-auto object-contain"
              style={{ maxHeight: box.height, maxWidth: logoMaxWidth(box, viewportWidth), ...(logoSize || {}) }}
            />
          </div>
        ) : (
          // The built-in mark follows the same setting, or an admin who
          // sized the entrance for their own logo would find the stock one
          // ignoring them the day the URL broke.
          <div
            className="splash-mark flex items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-sky-400 to-teal-300 shadow-[0_0_60px_rgba(99,102,241,0.55)]"
            style={{
              height: Math.round(box.height * 0.67),
              width: Math.round(box.height * 0.67),
              marginBottom: box.gap,
            }}
          >
            <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
              <path d="M4 19V10" />
              <path d="M10 19V5" />
              <path d="M16 19v-6" />
              <path d="M22 19H2" strokeWidth="1.6" opacity="0.6" />
            </svg>
          </div>
        )}

        {/* Per-letter reveal. Spaces keep their width via a non-breaking
            space, or the wordmark collapses into one run of letters. */}
        <h1
          className="splash-title text-3xl font-bold tracking-tight sm:text-5xl"
          style={{ color: 'var(--splash-title)', ...brandText }}
        >
          {letters.map((ch, i) => (
            <span
              key={`${ch}-${i}`}
              className="splash-letter"
              style={{ animationDelay: `${180 + i * 45}ms` }}
            >
              {ch === ' ' ? ' ' : ch}
            </span>
          ))}
        </h1>

        <p
          className="splash-tagline mt-3 text-xs uppercase tracking-[0.32em] sm:text-sm"
          style={{ animationDelay: `${260 + letters.length * 45}ms`, color: 'var(--splash-tagline)', ...taglineText }}
        >
          {brand.tagline}
        </p>

        <div
          className="splash-rule mt-7 h-px w-40"
          style={{
            background:
              'linear-gradient(to right, transparent, var(--splash-rule), transparent)',
          }}
        />

        {/* --- Campaigns, achievements and notices ---------------------- */}
        {items.length > 0 && (
          <div className="mt-7 flex max-w-2xl flex-wrap items-stretch justify-center gap-2.5">
            {items.map((item, i) => {
              // An achievement is somebody hitting a number, and the reason
              // it is on the way in is that everyone should see it. A notice
              // about the car park is not that, and gets no paper.
              const won = celebrates(item)
              return (
              <div
                key={item.id}
                className={`splash-item relative flex min-w-[190px] max-w-xs items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left backdrop-blur ${
                  won ? 'splash-item-win' : ''
                }`}
                style={{
                  animationDelay: `${itemsDelay + i * 140}ms`,
                  borderColor: `${item.color}55`,
                  background: `${item.color}1A`,
                  ...(won ? { '--pop-delay': `${itemsDelay + i * 140}ms` } : null),
                }}
              >
                {/* Fired once the card has arrived, or the paper comes out
                    of a card that is not there yet. */}
                <span className="text-xl leading-none">{item.icon}</span>
                <div className="min-w-0">
                  <p
                    className="text-sm font-semibold leading-snug"
                    style={{ color: 'var(--splash-item-text)', ...itemTitleText }}
                  >
                    {item.title}
                  </p>
                  {item.subtitle && (
                    <p
                      className="mt-0.5 text-[11px] leading-snug"
                      style={{ color: 'var(--splash-item-sub)', ...itemSubText }}
                    >
                      {item.subtitle}
                    </p>
                  )}
                </div>
              </div>
              )
            })}
          </div>
        )}
        </div>
      </div>

      <p
        className="splash-hint relative shrink-0 pb-7 text-center text-[11px] tracking-wide"
        style={{ color: 'var(--splash-hint)', ...hintText }}
      >
        click anywhere to continue
      </p>
      </>
      )}
    </div>
  )
}

/**
 * Moves an element smoothly to wherever layout has just put it.
 *
 * The entrance's column is centred, so anything arriving late -- a card,
 * a logo -- re-centres all of it. Watched with a ResizeObserver, whose
 * callback runs after layout and BEFORE paint, so the element is put back
 * where it was and slid to its new place without a frame of it standing in
 * either. `offsetTop` rather than the on-screen box, which would count a
 * glide already under way as part of the move.
 */
function useGlide(ref, active) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!active || !el || typeof ResizeObserver === 'undefined') return undefined
    let last = el.offsetTop
    const observer = new ResizeObserver(() => {
      const now = el.offsetTop
      const moved = last - now
      last = now
      if (Math.abs(moved) < 2) return
      // Where it is right now, mid-glide included.
      const current = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42 || 0
      el.style.transition = 'none'
      el.style.transform = `translateY(${moved + current}px)`
      el.getBoundingClientRect()
      el.style.transition = 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)'
      el.style.transform = ''
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, active])
}
