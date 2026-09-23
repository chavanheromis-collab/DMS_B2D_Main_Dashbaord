// ---------------------------------------------------------------------
// The way in, before any dashboard
// ---------------------------------------------------------------------
// Each dashboard has its own entrance -- its brand, its theme, its
// announcements (see lib/branding.js). None of them can play first: an
// entrance belongs to ONE dashboard, and the first thing somebody with
// several sees is the question of which one they are opening.
//
// So the threshold in front of the chooser is its own thing, with its own
// settings, and it is the ACCOUNT's rather than any dashboard's: the group
// name over the division names, which is the order a business with several
// of them actually reads.
//
// Kept apart from the entrance model rather than folded into it, for one
// reason that decides the rest: they answer to different owners. An
// entrance is edited by whoever runs that dashboard and changes when that
// business changes. This is the house, and an admin editing HERO's
// entrance must not be able to repaint the front door of the building.
//
// Stored at `settings/home` -- one document, admins only, exactly like the
// entrance documents beside it.
//
// Pure: a stored document in, numbers and words out. Nothing here reads
// Firestore or renders anything.

/** Where it lives, under the same `settings` collection as the entrances. */
export const HOME_DOC = 'home'

/**
 * The palettes the threshold can wear.
 *
 * Deliberately NOT the entrance's themes. Those are grounds for a whole
 * dashboard to sit on all day; these are one moment on the way past, and
 * every one of them is dark with a metal in it -- which is what makes the
 * threshold read as the front of something rather than as another screen.
 *
 * `ground` is the whole backdrop rather than one colour, because the depth
 * is the effect: a flat fill with a wordmark on it looks like a login page.
 */
export const HOME_ACCENTS = [
  {
    value: 'champagne',
    label: 'Champagne',
    hint: 'Warm gold on near-black. The default.',
    ground: 'radial-gradient(ellipse at 50% 35%, #16130d 0%, #08070a 62%, #050507 100%)',
    orbA: 'rgba(212, 175, 110, 0.42)',
    orbB: 'rgba(120, 113, 180, 0.34)',
    rule: 'rgba(212, 175, 110, 0.85)',
    sheen: 'rgba(255, 236, 190, 1)',
    grid: 'rgba(212, 175, 110, 0.05)',
    sub: 'rgba(255, 244, 214, 0.45)',
  },
  {
    value: 'platinum',
    label: 'Platinum',
    hint: 'Cool silver on graphite. Quieter than gold.',
    ground: 'radial-gradient(ellipse at 50% 35%, #12151a 0%, #08090c 62%, #050608 100%)',
    orbA: 'rgba(203, 213, 225, 0.30)',
    orbB: 'rgba(125, 155, 190, 0.28)',
    rule: 'rgba(226, 232, 240, 0.8)',
    sheen: 'rgba(255, 255, 255, 1)',
    grid: 'rgba(226, 232, 240, 0.05)',
    sub: 'rgba(241, 245, 249, 0.45)',
  },
  {
    value: 'emerald',
    label: 'Emerald',
    hint: 'Deep green with a gold thread.',
    ground: 'radial-gradient(ellipse at 50% 35%, #07170f 0%, #040b08 62%, #030605 100%)',
    orbA: 'rgba(52, 211, 153, 0.28)',
    orbB: 'rgba(212, 175, 110, 0.26)',
    rule: 'rgba(167, 243, 208, 0.75)',
    sheen: 'rgba(236, 253, 245, 1)',
    grid: 'rgba(167, 243, 208, 0.05)',
    sub: 'rgba(209, 250, 229, 0.45)',
  },
  {
    value: 'sapphire',
    label: 'Sapphire',
    hint: 'Deep blue, with a cold highlight.',
    ground: 'radial-gradient(ellipse at 50% 35%, #0a1020 0%, #05080f 62%, #03050a 100%)',
    orbA: 'rgba(96, 165, 250, 0.32)',
    orbB: 'rgba(167, 139, 250, 0.28)',
    rule: 'rgba(191, 219, 254, 0.8)',
    sheen: 'rgba(239, 246, 255, 1)',
    grid: 'rgba(191, 219, 254, 0.05)',
    sub: 'rgba(219, 234, 254, 0.45)',
  },
  {
    value: 'onyx',
    label: 'Onyx',
    hint: 'Black on black. Nothing but the name.',
    ground: 'radial-gradient(ellipse at 50% 35%, #131313 0%, #070707 62%, #040404 100%)',
    orbA: 'rgba(255, 255, 255, 0.10)',
    orbB: 'rgba(255, 255, 255, 0.06)',
    rule: 'rgba(255, 255, 255, 0.55)',
    sheen: 'rgba(255, 255, 255, 1)',
    grid: 'rgba(255, 255, 255, 0.04)',
    sub: 'rgba(255, 255, 255, 0.40)',
  },
]

export const DEFAULT_ACCENT = 'champagne'

/** How long it holds, and the bounds nobody may drag it past. */
export const HOLD_MIN = 800
export const HOLD_MAX = 6000
export const HOLD_DEFAULT = 2100

/** How big the mark may be drawn above the name. */
export const MARK_MIN = 40
export const MARK_MAX = 220
export const MARK_DEFAULT = 84

export const DEFAULT_HOME = {
  // On by default, so an account that never opens this panel still gets a
  // way in rather than a grid of tiles on a black screen.
  enabled: true,
  // Blank falls back to the first dashboard's entrance, and then to the
  // name built in -- see `resolveHome`. A house that has not been named
  // separately is almost always called what its first dashboard is called.
  brandName: '',
  tagline: '',
  // The group's mark. Blank draws the name alone, which is a perfectly
  // good threshold and the one most accounts will leave it at.
  logoUrl: '',
  logoSize: MARK_DEFAULT,
  accent: DEFAULT_ACCENT,
  holdMs: HOLD_DEFAULT,
}

const num = (value) => (value === null || value === undefined || value === '' ? NaN : Number(value))

const clamp = (value, lo, hi, fallback) => {
  const n = num(value)
  return Math.round(Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback)
}

/** The palette this document asks for, falling back rather than drawing nothing. */
export function accentOf(home) {
  return HOME_ACCENTS.find((a) => a.value === home?.accent) || HOME_ACCENTS[0]
}

/**
 * The palette as CSS custom properties.
 *
 * Handed straight to React as a style object, and every one of them has the
 * champagne value as its fallback in the stylesheet -- so a threshold drawn
 * before the document has loaded, or by a build that has never heard of
 * accents, still looks like the front door rather than like nothing.
 */
export function homeVars(accent) {
  const a = accent || HOME_ACCENTS[0]
  return {
    '--home-ground': a.ground,
    '--home-orb-a': a.orbA,
    '--home-orb-b': a.orbB,
    '--home-rule': a.rule,
    '--home-sheen': a.sheen,
    '--home-grid': a.grid,
    '--home-sub': a.sub,
  }
}

/** Is there a threshold to play at all? Absent means yes. */
export function homeIsOn(home) {
  return home?.enabled !== false
}

/**
 * The words on it.
 *
 * Three sources, most specific first: what an admin typed here, then the
 * first dashboard's own entrance (which is where an account that has only
 * ever had one dashboard put its name), then what the build was shipped
 * with. So a fresh install says something sensible, a one-dashboard
 * account says its own name without anybody configuring a second place,
 * and a group that wants its own name over the divisions' types it once.
 */
export function resolveHome(home, houseEntrance, envName = '', envTagline = '') {
  const pick = (...values) => values.map((v) => String(v || '').trim()).find(Boolean) || ''
  return {
    name: pick(home?.brandName, houseEntrance?.brandName, envName),
    tagline: pick(home?.tagline, houseEntrance?.tagline, envTagline),
  }
}

/** How long it holds, clamped so nobody can lock the way in for a minute. */
export function homeHold(home) {
  return clamp(home?.holdMs, HOLD_MIN, HOLD_MAX, HOLD_DEFAULT)
}

/** How tall the mark is drawn, and what to ask the image host for. */
export function markBox(home) {
  const height = clamp(home?.logoSize, MARK_MIN, MARK_MAX, MARK_DEFAULT)
  const maxWidth = Math.round(height * 2.7)
  // Twice the drawn width: this is the first thing anybody sees and every
  // screen worth impressing is a retina one.
  return { height, maxWidth, request: Math.min(1600, maxWidth * 2) }
}
