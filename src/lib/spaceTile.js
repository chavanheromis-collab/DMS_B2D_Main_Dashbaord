import { isDark } from './homeEntrance.js'

// ---------------------------------------------------------------------
// What one dashboard's tile looks like on the way in
// ---------------------------------------------------------------------
// The tiles started identical, which is right while there are three of
// them and wrong the moment there are eight: a home screen is scanned, not
// read, and the thing that makes an app findable on one is that it does
// not look like the app beside it.
//
// So a dashboard can say how its own tile is drawn. Four decisions shape
// what it may say:
//
//   A FINISH, NOT A COLOUR. No hex box. A tile is one of a set and has to
//   go on champagne, on ivory and on black -- a free colour is how one
//   dashboard ends up lime green on a gold ground, and nobody who picked
//   it ever saw it there. Each tint is a hue the palette WASHES over the
//   glass, so eight of them still read as one set. The same reasoning the
//   sticky notes give for having five colours instead of a picker.
//
//   THE ROOM STILL DECIDES THE INK. A tint changes the surface, never the
//   text: the palette worked out what can be read on it (see `homeVars`)
//   and a tile that overrode that would be the one unreadable card.
//
//   IT IS ALL OPTIONAL, AND ABSENT MEANS WHAT IT ALWAYS DID. A dashboard
//   nobody has dressed is drawn exactly as every tile was before any of
//   this existed.
//
//   FIT IS A REAL QUESTION, NOT A PREFERENCE. An icon is drawn to FILL its
//   square, which is what makes a wall of them read as app icons -- and is
//   wrong for a wide wordmark, which it crops to its middle third. That is
//   not a taste; it is a property of the file, and only the person looking
//   at it knows.
//
// Pure: a stored space and a palette in, a style object out.

/**
 * The finishes a tile may take.
 *
 * `hex` is the hue; everything drawn from it is worked out per room, so
 * one entry serves a near-black ground and an ivory one. Blank is "auto",
 * which is the glass surface the palette already defines.
 */
export const TILE_TINTS = [
  { value: '', label: 'Auto', hint: 'The same glass as the room it is in.' },
  { value: 'gold', label: 'Gold', hex: '#C69E58' },
  { value: 'rose', label: 'Rose', hex: '#C88470' },
  { value: 'sky', label: 'Sky', hex: '#5B9BD5' },
  { value: 'jade', label: 'Jade', hex: '#4FA383' },
  { value: 'violet', label: 'Violet', hex: '#8B7BC4' },
  { value: 'amber', label: 'Amber', hex: '#D08C3C' },
  { value: 'slate', label: 'Slate', hex: '#6B7A8C' },
  { value: 'crimson', label: 'Crimson', hex: '#B2596B' },
]

export function tintOf(space) {
  const asked = String(space?.tint || '').trim()
  return TILE_TINTS.find((t) => t.value === asked) || TILE_TINTS[0]
}

/** `#C69E58` + 0.18 -> `rgba(198, 158, 88, 0.18)`. */
function rgba(hex, alpha) {
  const n = parseInt(String(hex || '').slice(1), 16)
  if (!Number.isFinite(n)) return `rgba(148, 163, 184, ${alpha})`
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/**
 * How one tile is drawn, in one room.
 *
 * Returned as a style object rather than a class name because the answer
 * depends on two things a stylesheet cannot see at once: the dashboard's
 * own tint and whether the palette put it in a light room or a dark one.
 *
 * `hover` is separate because a `:hover` rule cannot read a value React
 * only knows at render -- the component swaps them on pointer enter.
 */
export function tileStyle(space, accent, { hover = false } = {}) {
  const tint = tintOf(space)
  const dark = isDark(accent)

  // Auto: whatever the room already says a card is. Written as the vars
  // rather than as colours so a palette added later needs nothing here.
  if (!tint.hex) {
    return {
      background: hover ? 'var(--home-tile-hover)' : 'var(--home-tile)',
      borderColor: hover ? 'var(--home-tile-edge-hover)' : 'var(--home-tile-edge)',
      boxShadow: hover ? 'var(--home-tile-shadow)' : 'none',
    }
  }

  // A WASH, top-left to bottom-right, so a tinted tile has the same
  // direction of light as the icon square inside it. Stronger in a light
  // room: the same alpha that reads as a tint on black is invisible on
  // ivory, where the glass underneath is already nearly white.
  const top = dark ? (hover ? 0.3 : 0.2) : hover ? 0.4 : 0.28
  const bottom = dark ? (hover ? 0.12 : 0.07) : hover ? 0.18 : 0.12

  return {
    background: `linear-gradient(145deg, ${rgba(tint.hex, top)} 0%, ${rgba(tint.hex, bottom)} 100%)`,
    borderColor: rgba(tint.hex, dark ? (hover ? 0.5 : 0.28) : hover ? 0.55 : 0.32),
    boxShadow: hover ? `0 22px 50px -22px ${rgba(tint.hex, dark ? 0.55 : 0.45)}` : 'none',
  }
}

/** The swatch for a tint, drawn in the room it will be used in. */
export function tintSwatch(tint, accent) {
  if (!tint?.hex) return { background: 'var(--home-tile)', borderColor: 'var(--home-tile-edge)' }
  return tileStyle({ tint: tint.value }, accent)
}

// ---------------------------------------------------------------------
// The icon, and how much of its square it takes
// ---------------------------------------------------------------------

export const ICON_FITS = [
  { value: 'fill', label: 'Fill', hint: 'Crops to the square. Right for a mark.' },
  { value: 'fit', label: 'Fit', hint: 'Shows all of it. Right for a wide wordmark.' },
]

/**
 * `cover` or `contain`, as the CSS wants it.
 *
 * Filling is the default because it is what makes a wall of these read as
 * app icons rather than as pictures with gaps around them -- and because
 * it is what every tile did before this was a question.
 */
export function iconFitOf(space) {
  return space?.iconFit === 'fit' ? 'contain' : 'cover'
}

/**
 * Does this tile take two columns?
 *
 * One dashboard is usually the one people open; a home screen that says so
 * is quicker to use than eight identical squares. Only ever two -- a tile
 * three wide on a phone is a tile off the side of it.
 */
export function isWide(space) {
  return space?.wide === true
}

// ---------------------------------------------------------------------
// Saving a tile, including taking a setting OFF
// ---------------------------------------------------------------------

/**
 * The fields this write is meant to REMOVE.
 *
 * Every tile setting is "absent means default", so going back to Auto,
 * Fill or one column is written as `undefined`. Firestore cannot store
 * that, `stripUndefined` drops it, and a `merge: true` write that does not
 * mention a field leaves it as it was, so turning something off never
 * reached the database and the tile stayed Fit or Wide for good. The
 * caller turns each key named here into `deleteField()`.
 */
export function clearedFields(space) {
  return Object.keys(space || {}).filter((key) => key !== 'id' && space[key] === undefined)
}
