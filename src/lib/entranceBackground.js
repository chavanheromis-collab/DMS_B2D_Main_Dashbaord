// ---------------------------------------------------------------------
// A picture behind an entrance
// ---------------------------------------------------------------------
// Every entrance -- each dashboard's own, and the way in before the tiles
// -- was a colour ground with two drifting glows on it. A business with a
// showroom photograph, a fleet shot or a festive banner wants THAT behind
// its name, and wants to be able to tone it down until the name still
// reads on top of it.
//
// So an entrance may name an image, and say how it sits:
//
//   bgImageUrl   any image link, Google Drive included (drawn through the
//                same fallback every other image in the app uses)
//   bgOpacity    0-100: how much of the picture shows; the entrance's own
//                colour shows through the rest
//   bgFit        cover (fill, cropping the edges) | contain (all of it) |
//                stretch
//   bgPosition   which part stays in view when it is cropped
//   bgBlur       0-20px: soften a busy photo behind the text
//   bgOverlay    0-90: a veil of the entrance's own colour laid over the
//                picture -- the reliable way to keep a name readable on
//                any photo
//   bgMotion     a very slow push-in, for a still photo that should feel
//                alive; off for anybody who asked for less motion
//   bgGlow       keep the drifting colour glows and grid over the picture
//                (off lets the photo stand on its own)
//
// Every field is optional and absent means what it always did: no image,
// the entrance exactly as it was. Nothing typed can produce an unreadable
// value -- every number is clamped here, once, for both entrances.
//
// Pure: a settings document in, values and styles out.

export const BG_FITS = [
  { value: 'cover', label: 'Fill', hint: 'Covers the whole screen, trimming the edges if it must.' },
  { value: 'contain', label: 'Fit', hint: 'Shows the whole picture, with the colour around it.' },
  { value: 'stretch', label: 'Stretch', hint: 'Pulls the picture to the screen, out of shape if it must.' },
]

export const BG_POSITIONS = [
  { value: 'center', label: 'Centre' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
]

export const BG_DEFAULTS = { opacity: 100, fit: 'cover', position: 'center', blur: 0, overlay: 0, motion: false, glow: true }
export const BG_LIMITS = { opacity: [0, 100], blur: [0, 20], overlay: [0, 90] }

const clamp = (value, [lo, hi], fallback) => {
  const n = Number(value)
  if (value === '' || value === null || value === undefined || !Number.isFinite(n)) return fallback
  return Math.round(Math.max(lo, Math.min(hi, n)))
}
const oneOf = (value, list, fallback) => (list.some((o) => o.value === value) ? value : fallback)

/**
 * The picture an entrance asks for, every value made safe -- or `null`
 * when it asks for none, which is every entrance until somebody sets one.
 */
export function backgroundOf(doc) {
  const url = String(doc?.bgImageUrl || '').trim()
  if (!url) return null
  return {
    url,
    opacity: clamp(doc.bgOpacity, BG_LIMITS.opacity, BG_DEFAULTS.opacity),
    fit: oneOf(doc.bgFit, BG_FITS, BG_DEFAULTS.fit),
    position: oneOf(doc.bgPosition, BG_POSITIONS, BG_DEFAULTS.position),
    blur: clamp(doc.bgBlur, BG_LIMITS.blur, BG_DEFAULTS.blur),
    overlay: clamp(doc.bgOverlay, BG_LIMITS.overlay, BG_DEFAULTS.overlay),
    motion: doc.bgMotion === true,
    glow: doc.bgGlow !== false,
  }
}

/** How the picture itself is drawn. */
export function imageStyle(bg) {
  if (!bg) return {}
  return {
    objectFit: bg.fit === 'stretch' ? 'fill' : bg.fit,
    objectPosition: bg.position,
    opacity: bg.opacity / 100,
    // A blurred edge is a soft, see-through border round the screen. Drawn
    // a little larger than the screen when blurred, so the blur has picture
    // to spread into rather than showing the colour behind at the rim.
    filter: bg.blur ? `blur(${bg.blur}px)` : undefined,
    transform: bg.blur ? `scale(${1 + bg.blur / 100 + 0.02})` : undefined,
  }
}

/** The veil of the entrance's own colour laid over the picture. */
export function overlayStyle(bg, ground) {
  if (!bg || !bg.overlay) return null
  return { background: ground || '#020617', opacity: bg.overlay / 100 }
}

/** Are the drifting glows and grid drawn? Always, unless a picture says not. */
export function showsGlow(doc) {
  const bg = backgroundOf(doc)
  return !bg || bg.glow
}
