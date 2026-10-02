// ---------------------------------------------------------------------
// When the entrance shows, and when it waits
// ---------------------------------------------------------------------
// Recorded frame by frame, the entrance arrived in pieces:
//
//   LOGOS AFTER THE NAME. Shown before its Drive logos had downloaded,
//   each logo sat at zero height and then opened up, pushing the name and
//   the cards 130px down the screen half a second in.
//
//   CARDS AFTER EVERYTHING. A returning visitor waited only 600ms for the
//   live read; it routinely took longer, so the entrance drew without its
//   announcements and the column re-centred when they landed -- the logo
//   and the name jumped up.
//
//   NOTHING, BLOCKING. A first visit drew the defaults at zero opacity when
//   its wait ran out, so every animation played to nobody; and a read that
//   never landed left an invisible full-screen layer over the app.
//
// So the entrance shows when everything it is made of is in -- the look,
// the announcements, the logos -- each wait capped, so a slow network
// delays it a little and never strands it. Pure: SplashScreen asks.

/** A returning visitor's ground is already painted; the live read may take this long. */
export const SETTLE_WAIT_MS = 1000

/** A first visit has nothing to paint at all -- the app's own loading shows meanwhile. */
export const FIRST_VISIT_WAIT_MS = 2500

/** Once all else is in, how long the logos may take before it shows anyway. */
export const IMAGE_WAIT_MS = 2000

/**
 * The entrance's state.
 *
 *   known      the ground can be painted (remembered or live, or "none")
 *   settled    the live read has landed
 *   waited     the wait for that read has run out
 *   imagesIn   every logo has arrived, or there is none
 *   imageWaited the wait for the logos has run out
 */
export function entranceStage({ known, settled, waited, imagesIn, imageWaited }) {
  // The words, the look and the cards: the live read, or as much as the
  // wait allowed. A first visit that ran out of patience draws the
  // defaults -- by then that IS the answer.
  const content = settled || waited
  const ready = content && (imagesIn || imageWaited)
  return {
    content,
    ready,
    // The ground shows as soon as it is known, and always once the entrance
    // is ready -- an entrance that is ready and invisible is a pane of
    // glass over the app.
    visible: known || ready,
    // Which wait is running right now, if any.
    waitFor: !content ? (known ? SETTLE_WAIT_MS : FIRST_VISIT_WAIT_MS) : 0,
  }
}

/** The entrance column's side padding (px-6, both sides). */
export const COLUMN_GUTTER = 48

/**
 * The widest a logo may be drawn on this screen: the admin's box, but
 * never wider than the screen itself. A 268px-tall wordmark asked for a
 * 724px box, and on a 390px phone it was drawn 603px wide and cut off at
 * both edges.
 */
export function logoMaxWidth(box, viewportWidth) {
  const room = Number(viewportWidth) > 0 ? Math.max(80, Number(viewportWidth) - COLUMN_GUTTER) : Infinity
  return Math.min(box.maxWidth, room)
}

/**
 * The size a logo will be drawn at, from its own pixel size -- what the
 * browser would work out once it has the file, worked out beforehand so the
 * logo takes its room before it paints. Shrunk to fit the box, never
 * enlarged past the file (which is exactly what `max-height` / `max-width`
 * on an `auto`-sized image do). Null while the file's size is unknown.
 */
export function fitLogo(natural, box, viewportWidth) {
  const w = Number(natural?.width)
  const h = Number(natural?.height)
  if (!(w > 0 && h > 0)) return null
  const scale = Math.min(1, box.height / h, logoMaxWidth(box, viewportWidth) / w)
  return { width: Math.round(w * scale), height: Math.round(h * scale) }
}
