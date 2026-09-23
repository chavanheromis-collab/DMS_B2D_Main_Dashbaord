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
 * every one of them has a metal in it -- which is what makes the threshold
 * read as the front of something rather than as another screen.
 *
 * `ground` is the whole backdrop rather than one colour, because the depth
 * is the effect: a flat fill with a wordmark on it looks like a login page.
 *
 * `dark` is what the room is made of, and everything that has to stay
 * readable on it is derived from that one flag rather than listed nine
 * times -- see `homeVars`. The same trick the entrance's own themes use
 * (`themeVars` in lib/entranceThemes.js), and for the same reason: a
 * palette that has to name its own text colours is a palette somebody adds
 * without one.
 *
 * LIGHT IS NOT THE ABSENCE OF DARK. A pale threshold is only luxurious if
 * the metal still reads as metal, so the light grounds are warm off-whites
 * with real ink on them -- never white with grey text, which is a form.
 */
export const HOME_ACCENTS = [
  {
    value: 'champagne',
    dark: true,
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
    dark: true,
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
    dark: true,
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
    dark: true,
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
    dark: true,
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

  // --- and the same room with the lights on ------------------------------
  {
    value: 'whitegold',
    label: 'White gold',
    dark: false,
    hint: 'Warm off-white with gold. Light, and still an occasion.',
    ground: 'radial-gradient(ellipse at 50% 30%, #fffdf7 0%, #f7f0e3 58%, #efe5d3 100%)',
    orbA: 'rgba(198, 158, 88, 0.30)',
    orbB: 'rgba(224, 206, 174, 0.55)',
    rule: 'rgba(166, 124, 56, 0.75)',
    sheen: 'rgba(214, 170, 84, 1)',
    grid: 'rgba(146, 110, 52, 0.05)',
    ink: '#2f2617',
    sub: 'rgba(85, 68, 40, 0.62)',
  },
  {
    value: 'pearl',
    label: 'Pearl',
    dark: false,
    hint: 'Cool white with silver. The quietest of them.',
    ground: 'radial-gradient(ellipse at 50% 30%, #ffffff 0%, #f2f4f8 58%, #e7ebf1 100%)',
    orbA: 'rgba(148, 163, 184, 0.28)',
    orbB: 'rgba(191, 205, 222, 0.5)',
    rule: 'rgba(100, 116, 139, 0.7)',
    sheen: 'rgba(148, 163, 184, 1)',
    grid: 'rgba(71, 85, 105, 0.05)',
    ink: '#1e293b',
    sub: 'rgba(51, 65, 85, 0.6)',
  },
  {
    value: 'blush',
    label: 'Blush',
    dark: false,
    hint: 'Pale rose with rose gold.',
    ground: 'radial-gradient(ellipse at 50% 30%, #fffaf8 0%, #f9ece8 58%, #f2ded8 100%)',
    orbA: 'rgba(200, 132, 112, 0.28)',
    orbB: 'rgba(232, 196, 186, 0.55)',
    rule: 'rgba(180, 108, 88, 0.7)',
    sheen: 'rgba(206, 138, 116, 1)',
    grid: 'rgba(150, 90, 74, 0.05)',
    ink: '#3b2520',
    sub: 'rgba(104, 62, 52, 0.6)',
  },
  {
    value: 'sandstone',
    label: 'Sandstone',
    dark: false,
    hint: 'Warm stone with bronze. The heaviest of the light ones.',
    ground: 'radial-gradient(ellipse at 50% 30%, #fbf7ef 0%, #efe7d8 58%, #e2d7c3 100%)',
    orbA: 'rgba(150, 113, 64, 0.26)',
    orbB: 'rgba(206, 186, 152, 0.55)',
    rule: 'rgba(124, 94, 52, 0.72)',
    sheen: 'rgba(168, 128, 70, 1)',
    grid: 'rgba(110, 84, 48, 0.05)',
    ink: '#2b2419',
    sub: 'rgba(80, 66, 44, 0.62)',
  },
]

export const DEFAULT_ACCENT = 'champagne'

/** How long it holds, and the bounds nobody may drag it past. */
export const HOLD_MIN = 800
export const HOLD_MAX = 6000
export const HOLD_DEFAULT = 2100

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
  logoSize: 84,
  accent: DEFAULT_ACCENT,
  durationMs: HOLD_DEFAULT,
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
  const dark = isDark(a)
  return {
    '--home-ground': a.ground,
    '--home-orb-a': a.orbA,
    '--home-orb-b': a.orbB,
    '--home-rule': a.rule,
    '--home-sheen': a.sheen,
    '--home-grid': a.grid,
    '--home-sub': a.sub,

    // Everything below follows from `dark` rather than being listed on
    // every palette. Nine colours per accent is nine chances to add one
    // without them -- and the one that gets forgotten is always a text
    // colour, which is the one that makes a screen unreadable rather than
    // ugly.
    '--home-ink': a.ink || (dark ? '#ffffff' : '#1c1917'),

    // The tiles. A translucent white card is invisible on a white ground,
    // so a light room gets a real surface and a real shadow instead of a
    // film over nothing.
    '--home-tile': dark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.78)',
    '--home-tile-hover': dark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.95)',
    '--home-tile-edge': dark ? 'rgba(255, 245, 224, 0.10)' : 'rgba(23, 20, 14, 0.08)',
    '--home-tile-edge-hover': dark ? 'rgba(255, 224, 160, 0.30)' : 'rgba(23, 20, 14, 0.18)',
    '--home-tile-shadow': dark
      ? '0 24px 60px -20px rgba(212, 175, 110, 0.35)'
      : '0 22px 50px -22px rgba(60, 46, 24, 0.45)',

    // The chrome: field surfaces, the muted line under a name, the icon
    // square behind an emoji.
    '--home-field': dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.85)',
    '--home-edge': dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(23, 20, 14, 0.12)',
    '--home-muted': a.sub,
    '--home-faint': dark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(40, 32, 20, 0.55)',
  }
}

/** Is this palette a dark room? Absent means yes -- all the first ones were. */
export function isDark(accent) {
  return accent?.dark !== false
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

/**
 * How long it holds, clamped so nobody can lock the way in for a minute.
 *
 * Read from `durationMs` -- the SAME field a dashboard's entrance uses for
 * the same thing. The way in is an entrance document like any other (see
 * EntrancePanel, which edits both), and a second name for one number would
 * be a field an admin sets in one editor and cannot find in the other.
 */
export function homeHold(home) {
  // `holdMs` is what this field was called before the two entrances shared
  // one editor. Read as a fallback so an account that set it then still
  // holds for as long as it asked.
  const asked = home?.durationMs ?? home?.holdMs
  return clamp(asked, HOLD_MIN, HOLD_MAX, HOLD_DEFAULT)
}
