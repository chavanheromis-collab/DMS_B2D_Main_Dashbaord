import { CARD_FONTS } from './typography.js'

// ---------------------------------------------------------------------
// Every piece of text on an entrance, styled
// ---------------------------------------------------------------------
// The brand name, the tagline, the announcements -- each was drawn in the
// one style the entrance was built with. A business whose name is set in a
// particular serif, in its own gold, wants THAT on the way in, and a photo
// behind the text (see lib/entranceBackground.js) often wants the text
// bigger, heavier or shadowed to stay readable.
//
// So each piece of text on an entrance can say how it is drawn:
//
//   color     any colour; blank is the theme's own
//   font      the app's own faces, or one of a short list of display faces
//             fetched ONLY when an entrance uses one (see below)
//   size      in pixels, kept within what fits on a phone
//   weight    light to black
//   tracking  letter spacing, in em so it grows with the text
//   case      as typed, CAPITALS, lower case
//   italic    on or off
//   shadow    a soft shadow under the letters, for text over a photo
//
// Stored as `text: { [role]: {...} }` on the entrance document. Blank
// (null) is the default everywhere, so an entrance nobody styled is drawn
// exactly as it always was. Every value is checked here, once, for both
// kinds of entrance.
//
// Pure, apart from `loadEntranceFonts` at the bottom, which is the one
// place a stylesheet is added to the page.

/**
 * The text on each kind of entrance. `px` is the size range; `vw` caps the
 * size on a narrow screen so a 96px name still fits a phone.
 */
export const TEXT_ROLES = {
  brand: { label: 'Brand name', sample: 'Your Brand', px: [16, 120], vw: 11 },
  tagline: { label: 'Tagline', sample: 'Business Intelligence Dashboard', px: [8, 40], vw: 5 },
  itemTitle: { label: 'Announcement headline', sample: 'Record month', px: [10, 32], vw: 6 },
  itemSub: { label: 'Announcement line', sample: 'Thank you, team', px: [8, 24], vw: 5 },
  hint: { label: '“Click to continue” hint', sample: 'click anywhere to continue', px: [8, 20], vw: 4 },
}

/** Which roles each entrance draws. The way in has no announcements. */
export const ROLES_FOR = {
  dashboard: ['brand', 'tagline', 'itemTitle', 'itemSub', 'hint'],
  home: ['brand', 'tagline'],
}

// Display faces, fetched from Google Fonts only when an entrance names
// one. The app itself never downloads a font -- a dashboard waiting on one
// shows invisible text -- but an entrance is a single moment built to look
// like the brand, and the face IS the brand. Each stack ends in a system
// face, so a font that cannot be fetched still reads as its kind.
const WEB_FONTS = [
  { value: 'playfair', label: 'Playfair Display', family: 'Playfair Display', spec: 'ital,wght@0,400..900;1,400..900', fallback: 'Georgia, serif' },
  { value: 'cinzel', label: 'Cinzel', family: 'Cinzel', spec: 'wght@400..900', fallback: 'Georgia, serif' },
  { value: 'cormorant', label: 'Cormorant Garamond', family: 'Cormorant Garamond', spec: 'ital,wght@0,300..700;1,300..700', fallback: 'Georgia, serif' },
  { value: 'lora', label: 'Lora', family: 'Lora', spec: 'ital,wght@0,400..700;1,400..700', fallback: 'Georgia, serif' },
  { value: 'montserrat', label: 'Montserrat', family: 'Montserrat', spec: 'ital,wght@0,100..900;1,100..900', fallback: 'system-ui, sans-serif' },
  { value: 'raleway', label: 'Raleway', family: 'Raleway', spec: 'ital,wght@0,100..900;1,100..900', fallback: 'system-ui, sans-serif' },
  { value: 'poppins', label: 'Poppins', family: 'Poppins', spec: 'ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400', fallback: 'system-ui, sans-serif' },
  { value: 'oswald', label: 'Oswald', family: 'Oswald', spec: 'wght@200..700', fallback: "'Arial Narrow', sans-serif" },
  { value: 'bebas', label: 'Bebas Neue', family: 'Bebas Neue', spec: '', fallback: "'Arial Narrow', sans-serif" },
  { value: 'greatvibes', label: 'Great Vibes (script)', family: 'Great Vibes', spec: '', fallback: 'cursive' },
  { value: 'dancing', label: 'Dancing Script', family: 'Dancing Script', spec: 'wght@400..700', fallback: 'cursive' },
]

export const ENTRANCE_FONTS = [
  { value: '', label: 'As designed', css: null },
  ...CARD_FONTS.filter((f) => f.value).map((f) => ({ value: f.value, label: f.label, css: f.css })),
  ...WEB_FONTS.map((f) => ({ value: f.value, label: f.label, css: `'${f.family}', ${f.fallback}`, web: true })),
]

export const TEXT_WEIGHTS = [
  { value: '', label: 'As designed' },
  { value: '300', label: 'Light' },
  { value: '400', label: 'Regular' },
  { value: '500', label: 'Medium' },
  { value: '600', label: 'Semibold' },
  { value: '700', label: 'Bold' },
  { value: '800', label: 'Extra bold' },
  { value: '900', label: 'Black' },
]

export const TEXT_CASES = [
  { value: '', label: 'As designed' },
  { value: 'none', label: 'As typed' },
  { value: 'uppercase', label: 'CAPITALS' },
  { value: 'lowercase', label: 'lower case' },
  { value: 'capitalize', label: 'Each Word Capital' },
]

export const TRACKING_RANGE = [-0.05, 0.6]

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/** One role's saved settings, every value made safe; blanks are null. */
export function textSettings(doc, role) {
  const meta = TEXT_ROLES[role]
  const raw = doc?.text?.[role] || {}
  const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v))
  const size = num(raw.size)
  const tracking = num(raw.tracking)
  return {
    color: typeof raw.color === 'string' && HEX.test(raw.color.trim()) ? raw.color.trim() : null,
    font: ENTRANCE_FONTS.some((f) => f.value && f.value === raw.font) ? raw.font : null,
    size: meta && Number.isFinite(size) ? Math.round(Math.max(meta.px[0], Math.min(meta.px[1], size))) : null,
    weight: TEXT_WEIGHTS.some((w) => w.value && w.value === String(raw.weight)) ? String(raw.weight) : null,
    tracking: Number.isFinite(tracking)
      ? Math.round(Math.max(TRACKING_RANGE[0], Math.min(TRACKING_RANGE[1], tracking)) * 100) / 100
      : null,
    case: TEXT_CASES.some((c) => c.value && c.value === raw.case) ? raw.case : null,
    italic: raw.italic === true,
    shadow: raw.shadow === true,
  }
}

/**
 * The inline style for one role. Only what was set is written, so every
 * property left blank keeps the entrance's own design -- including its
 * responsive sizes, which a written size would otherwise flatten.
 */
export function textStyleFor(doc, role) {
  const t = textSettings(doc, role)
  const meta = TEXT_ROLES[role]
  const style = {}
  if (t.color) style.color = t.color
  if (t.font) style.fontFamily = ENTRANCE_FONTS.find((f) => f.value === t.font).css
  if (t.size) style.fontSize = `min(${t.size}px, ${meta.vw}vw)`
  if (t.weight) style.fontWeight = Number(t.weight)
  if (t.tracking !== null) style.letterSpacing = `${t.tracking}em`
  if (t.case) style.textTransform = t.case
  if (t.italic) style.fontStyle = 'italic'
  if (t.shadow) style.textShadow = '0 2px 14px rgba(0, 0, 0, 0.55), 0 1px 2px rgba(0, 0, 0, 0.45)'
  return style
}

/** Has anybody styled this role at all? */
export function hasTextStyle(doc, role) {
  return Object.keys(textStyleFor(doc, role)).length > 0
}

/** The display faces an entrance needs fetched, as Google Fonts families. */
export function webFontsIn(doc) {
  const wanted = new Set()
  for (const role of Object.keys(TEXT_ROLES)) {
    const font = textSettings(doc, role).font
    const web = WEB_FONTS.find((f) => f.value === font)
    if (web) wanted.add(web)
  }
  return [...wanted]
}

/** The stylesheet address for one display face. */
export function webFontHref(font) {
  const family = font.family.replace(/ /g, '+')
  return `https://fonts.googleapis.com/css2?family=${family}${font.spec ? `:${font.spec}` : ''}&display=swap`
}

// --- the one place a stylesheet is added -----------------------------------

/**
 * Fetch the display faces an entrance uses, once each per page.
 * `display=swap` means the text is never invisible while one arrives: it
 * shows in the fallback face and changes when the font lands.
 */
export function loadEntranceFonts(doc) {
  if (typeof document === 'undefined') return
  for (const font of webFontsIn(doc)) {
    const id = `entrance-font-${font.value}`
    if (document.getElementById(id)) continue
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    link.href = webFontHref(font)
    document.head.appendChild(link)
  }
}
