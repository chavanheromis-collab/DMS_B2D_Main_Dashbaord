import { DEFAULT_BACKGROUND } from './pageBackground.js'
import { CHART_VISUAL_PRESETS, DEFAULT_CHART_VISUALS } from './chartVisuals.js'
import { CARD_FONTS } from './typography.js'
import { KPI_PALETTE, PALETTE, STAGE_PALETTE } from './config.js'
import { resolveStyle, TRANSPARENT } from './widgetStyle.js'

// ---------------------------------------------------------------------
// One press turns the whole page
// ---------------------------------------------------------------------
// A page's look was split across three unconnected places: a page preset
// (the ground and the card surface), a "card look" every widget defaulted
// to, and each chart's own palette. Getting a page to look like ONE thing
// meant agreeing eleven settings with each other -- and the colours in the
// charts never came along at all.
//
// A page theme is all of it at once: the ground, the cards, the corners,
// the shadow, the spacing, the accent, the typeface, the text colours, the
// chart style AND the chart colours. Pick one and every widget on the page
// wears it.
//
// SIMPLE: twenty-three of them, each finished -- among them a light, plain
// theme for every colour family. Pick one; that is the whole job.
//
// ADVANCED, and only if wanted: the accent, the typeface and the corners
// can be changed on top of a theme without leaving it, and "every widget"
// decides whether a widget somebody styled by hand keeps its own look.
//
// A theme is a DEFAULT for the page -- a widget that set its own style
// keeps it -- unless "apply to every widget" is on, which is the switch for
// "make the whole page this, no exceptions".
//
// Pure: a page's stored choice in, styles and colours out.

const chartLook = (value) => {
  const hit = CHART_VISUAL_PRESETS.find((p) => p.value === value)
  return hit ? { ...DEFAULT_CHART_VISUALS, ...hit.preset } : { ...DEFAULT_CHART_VISUALS }
}

const gradient = (from, to, angle, textMode) => ({
  mode: 'gradient',
  gradientFrom: from,
  gradientTo: to,
  angle,
  opacity: 100,
  overlayOpacity: 0,
  // Pinned, so nudging a colour later never flips the heading unreadable.
  textMode,
  fixed: true,
})

/**
 * Finished looks -- restrained on purpose. Soft grounds, calm accents,
 * colours tuned to sit together rather than shout; the "wow" comes from
 * everything agreeing, not from saturation.
 *
 * `style` is what each widget card wears; `design` is the page's own
 * surface; `palette` colours every chart that has no colours of its own;
 * `shadow` is the theme's own tinted shadow (a warm page gets a warm one,
 * never a grey smudge); `dark` says the cards are dark and the text light.
 */
const shadowOf = (rgb, strength = 0.16) =>
  `0 1px 2px rgba(${rgb}, 0.05), 0 12px 30px -14px rgba(${rgb}, ${strength})`

export const PAGE_THEMES = [
  {
    value: 'clean',
    label: 'Clean',
    mood: 'Simple',
    hint: 'Crisp white cards on a cool pale ground. Nothing competes with the numbers.',
    swatch: ['#F4F6FA', '#FFFFFF', '#5B63D3'],
    dark: false,
    shadow: shadowOf('20, 30, 55'),
    background: gradient('#F7F8FB', '#EEF1F6', 170, 'dark'),
    design: { cardBg: '#FFFFFF', cardBorder: '#E7EBF1', cardRadius: 14, cardPadding: 16, gapX: 14, gapY: 14, chartVisuals: chartLook('clean') },
    style: { bg: '#FFFFFF', borderColor: '#E7EBF1', borderWidth: 1, radius: 14, accent: '#5B63D3', font: 'sans', text: '#1F2937', textMuted: '#6B7280' },
    palette: ['#5B63D3', '#3E9BD6', '#34A887', '#E3A44A', '#D9646A', '#8D78D6', '#2FA7A0', '#E0864F'],
  },
  {
    value: 'executive',
    label: 'Executive Navy',
    mood: 'Professional',
    hint: 'Quiet navy on soft grey. Sober and confident, easy to read at length.',
    swatch: ['#EBEFF5', '#FFFFFF', '#27406E'],
    dark: false,
    shadow: shadowOf('25, 40, 70', 0.14),
    background: gradient('#F1F4F8', '#E6EBF2', 165, 'dark'),
    design: { cardBg: '#FFFFFF', cardBorder: '#DCE3EC', cardRadius: 10, cardPadding: 16, gapX: 14, gapY: 14, chartVisuals: chartLook('clean') },
    style: { bg: '#FFFFFF', borderColor: '#DCE3EC', borderWidth: 1, radius: 10, accent: '#27406E', font: 'sans', text: '#14213D', textMuted: '#5E6B80' },
    palette: ['#27406E', '#4A78B5', '#5FA3B8', '#8A99AE', '#3F8F87', '#7B6BB3', '#B8864B', '#B35C6E'],
  },
  {
    value: 'graphite',
    label: 'Graphite Pro',
    mood: 'Professional',
    hint: 'A calm dark page. Soft light marks on graphite, gentle on the eyes.',
    swatch: ['#15181E', '#1C212A', '#7FB2F0'],
    dark: true,
    shadow: '0 1px 2px rgba(0, 0, 0, 0.3), 0 14px 32px -14px rgba(0, 0, 0, 0.55)',
    background: gradient('#15181E', '#1C2029', 165, 'light'),
    design: { cardBg: '#1C212A', cardBorder: '#2B313C', cardRadius: 14, cardPadding: 16, gapX: 14, gapY: 14, chartVisuals: chartLook('minimal') },
    style: { bg: '#1C212A', borderColor: '#2B313C', borderWidth: 1, radius: 14, accent: '#7FB2F0', invert: true, font: 'sans', text: '#E6EAF0', textMuted: '#98A3B3' },
    palette: ['#7FB2F0', '#6FCF9F', '#E9C46A', '#E59AB8', '#AE9CE8', '#6CCAD8', '#EBA06B', '#E88787'],
  },
  {
    value: 'aurum',
    label: 'Aurum Noir',
    mood: 'Luxurious',
    hint: 'Soft black with a quiet gold, serif type. Understated, like a good watch.',
    swatch: ['#0C0C0D', '#15130F', '#C9A961'],
    dark: true,
    shadow: '0 1px 2px rgba(0, 0, 0, 0.35), 0 16px 34px -16px rgba(0, 0, 0, 0.6)',
    background: gradient('#0C0C0D', '#16130E', 160, 'light'),
    design: { cardBg: '#15130F', cardBorder: 'rgba(201,169,97,0.22)', cardRadius: 16, cardPadding: 18, gapX: 18, gapY: 18, chartVisuals: chartLook('minimal') },
    style: {
      bg: '#15130F',
      borderColor: 'rgba(201,169,97,0.22)',
      borderWidth: 1,
      radius: 16,
      accent: '#C9A961',
      invert: true,
      font: 'serif',
      text: '#EFE6CF',
      textMuted: '#A89B7B',
    },
    palette: ['#C9A961', '#E2CD94', '#9C8157', '#6F9E8A', '#D9C9A3', '#8E7B5B', '#B98A6A', '#EDE2C4'],
  },
  {
    value: 'champagne',
    label: 'Champagne',
    mood: 'Luxurious',
    hint: 'Ivory and a soft gold, serif type. Luxury in daylight.',
    swatch: ['#F8F2E8', '#FFFDF9', '#A07B45'],
    dark: false,
    shadow: shadowOf('80, 60, 30', 0.18),
    background: gradient('#FBF8F2', '#F4EDE1', 160, 'dark'),
    design: { cardBg: '#FFFDF9', cardBorder: '#EADFCB', cardRadius: 14, cardPadding: 18, gapX: 16, gapY: 16, chartVisuals: chartLook('raised') },
    style: { bg: '#FFFDF9', borderColor: '#EADFCB', borderWidth: 1, radius: 14, accent: '#A07B45', font: 'serif', text: '#3B3024', textMuted: '#7F6C53' },
    palette: ['#A07B45', '#C7A677', '#7D6446', '#8FA08A', '#B7926A', '#D9BE93', '#6E7F96', '#C9A0A0'],
  },
  {
    value: 'emerald',
    label: 'Emerald Estate',
    mood: 'Luxurious',
    hint: 'Deep emerald with a quiet gold, serif type. Old money, new numbers.',
    swatch: ['#0A2A22', '#0F352B', '#C9A961'],
    dark: true,
    shadow: '0 1px 2px rgba(0, 20, 12, 0.35), 0 16px 34px -16px rgba(0, 20, 12, 0.6)',
    background: gradient('#0A2A22', '#0E3A2F', 160, 'light'),
    design: { cardBg: '#0F352B', cardBorder: 'rgba(201,169,97,0.2)', cardRadius: 16, cardPadding: 18, gapX: 18, gapY: 18, chartVisuals: chartLook('minimal') },
    style: {
      bg: '#0F352B',
      borderColor: 'rgba(201,169,97,0.2)',
      borderWidth: 1,
      radius: 16,
      accent: '#C9A961',
      invert: true,
      font: 'serif',
      text: '#ECE6D3',
      textMuted: '#A3B6A8',
    },
    palette: ['#C9A961', '#6FC4A0', '#E2CD94', '#8FB8D6', '#B7DFC8', '#D69C7A', '#9C8157', '#E9DDB5'],
  },
  {
    value: 'aurora',
    label: 'Aurora Mist',
    mood: 'Attractive',
    hint: 'A soft lavender dawn with white cards and gentle violet. Pretty without trying.',
    swatch: ['#F1F0FF', '#FFFFFF', '#7B68D9'],
    dark: false,
    shadow: shadowOf('60, 40, 120', 0.16),
    background: gradient('#F1F0FF', '#F7EEFA', 140, 'dark'),
    design: { cardBg: '#FFFFFF', cardBorder: '#E7E3F7', cardRadius: 20, cardPadding: 18, gapX: 16, gapY: 16, chartVisuals: chartLook('raised') },
    style: { bg: '#FFFFFF', borderColor: '#E7E3F7', borderWidth: 1, radius: 20, accent: '#7B68D9', font: 'rounded', text: '#2E2A45', textMuted: '#6F6989' },
    palette: ['#7B68D9', '#D782B0', '#6FA8DC', '#5FB79B', '#E7A36F', '#9D8BE3', '#E07F93', '#7FC4C9'],
  },
  {
    value: 'peach',
    label: 'Peach Glow',
    mood: 'Attractive',
    hint: 'A warm peach morning, white cards and a terracotta accent. Friendly and fresh.',
    swatch: ['#FFF4EB', '#FFFFFF', '#D2704A'],
    dark: false,
    shadow: shadowOf('120, 60, 30', 0.16),
    background: gradient('#FFF6EF', '#FCEBDD', 135, 'dark'),
    design: { cardBg: '#FFFFFF', cardBorder: '#F5DFCF', cardRadius: 18, cardPadding: 18, gapX: 16, gapY: 16, chartVisuals: chartLook('raised') },
    style: { bg: '#FFFFFF', borderColor: '#F5DFCF', borderWidth: 1, radius: 18, accent: '#D2704A', font: 'rounded', text: '#3D2A20', textMuted: '#85685A' },
    palette: ['#D2704A', '#E9A57A', '#6E9FC6', '#7FB08E', '#F0C37A', '#B96A7E', '#C9876A', '#9A8CC4'],
  },
  {
    value: 'sage',
    label: 'Sage & Linen',
    mood: 'Aesthetic',
    hint: 'Soft sage, linen cards, muted earth colours. Calm and considered.',
    swatch: ['#EFF2EA', '#FCFDF9', '#5E7D5E'],
    dark: false,
    shadow: shadowOf('50, 70, 45', 0.15),
    background: gradient('#F3F5EF', '#E8ECE1', 165, 'dark'),
    design: { cardBg: '#FCFDF9', cardBorder: '#DCE3D2', cardRadius: 18, cardPadding: 18, gapX: 16, gapY: 16, chartVisuals: chartLook('minimal') },
    style: { bg: '#FCFDF9', borderColor: '#DCE3D2', borderWidth: 1, radius: 18, accent: '#5E7D5E', font: 'rounded', text: '#2F3A2F', textMuted: '#6C7867' },
    palette: ['#5E7D5E', '#A7B58B', '#D2A273', '#6F8FA6', '#B98B93', '#8D9C63', '#E2BD6B', '#8FB3A6'],
  },
  {
    value: 'blush',
    label: 'Blush Minimal',
    mood: 'Aesthetic',
    hint: 'A whisper of blush, airy white cards and soft rose. Light and elegant.',
    swatch: ['#FFF3F5', '#FFFFFF', '#C4577F'],
    dark: false,
    shadow: shadowOf('110, 40, 70', 0.14),
    background: gradient('#FFF7F7', '#FCEFF2', 165, 'dark'),
    design: { cardBg: '#FFFFFF', cardBorder: '#F4DDE3', cardRadius: 20, cardPadding: 18, gapX: 16, gapY: 16, chartVisuals: chartLook('clean') },
    style: { bg: '#FFFFFF', borderColor: '#F4DDE3', borderWidth: 1, radius: 20, accent: '#C4577F', font: 'rounded', text: '#3F2230', textMuted: '#8C6474' },
    palette: ['#C4577F', '#9A86C9', '#78AFC7', '#E6B07C', '#86B59C', '#E79AB2', '#B98497', '#D8A7C8'],
  },
  ...[
    {
      value: 'sky',
      label: 'Sky Blue',
      hint: 'Clear sky blue on the palest blue ground. Open and easy.',
      accent: '#2F7FC1',
      ground: ['#F4F8FD', '#E9F1FA'],
      border: '#D8E6F3',
      text: '#16283A',
      muted: '#5A6B7D',
      shade: '30, 80, 130',
      palette: ['#2F7FC1', '#5BB0D9', '#3FA58C', '#E0A84E', '#D66F6F', '#8A7BCF', '#4FB6B0', '#E48A55'],
    },
    {
      value: 'cobalt',
      label: 'Cobalt',
      hint: 'A steady cobalt on cool white. The classic business blue.',
      accent: '#2856B8',
      ground: ['#F3F6FC', '#E8EDF8'],
      border: '#D6DFF1',
      text: '#152143',
      muted: '#56627F',
      shade: '30, 50, 120',
      palette: ['#2856B8', '#4F8FE0', '#2E9E9A', '#E3A54A', '#C9606B', '#7A68C4', '#6FB3D6', '#8C9AB0'],
    },
    {
      value: 'aqua',
      label: 'Aqua',
      hint: 'Fresh aqua on a cool mist. Crisp, clean and calm.',
      accent: '#1B8CAA',
      ground: ['#F2F9FB', '#E5F2F6'],
      border: '#D2E8EE',
      text: '#12303A',
      muted: '#557079',
      shade: '20, 90, 110',
      palette: ['#1B8CAA', '#59B7CF', '#3D9E7A', '#E2AA52', '#D06E6E', '#6F7FCB', '#9CC7D3', '#E08C5E'],
    },
    {
      value: 'teal',
      label: 'Lagoon Teal',
      hint: 'Composed teal on a soft sea-glass ground. Modern and trustworthy.',
      accent: '#1F8A86',
      ground: ['#F2F9F8', '#E4F1EF'],
      border: '#D2E6E3',
      text: '#133230',
      muted: '#56716E',
      shade: '20, 90, 85',
      palette: ['#1F8A86', '#5DB8B1', '#3F7FBF', '#E2A84E', '#D26F6A', '#8A78C8', '#86B874', '#D98B63'],
    },
    {
      value: 'mint',
      label: 'Fresh Mint',
      hint: 'Clean green on a mint-white ground. Healthy, growing, positive.',
      accent: '#2E9A6A',
      ground: ['#F3FAF6', '#E6F4EC'],
      border: '#D4EADD',
      text: '#15311F',
      muted: '#587262',
      shade: '30, 100, 65',
      palette: ['#2E9A6A', '#6CC39A', '#3F87C0', '#E4AB4F', '#D56F6F', '#8B7BCB', '#4FB0B0', '#B7A24E'],
    },
    {
      value: 'olive',
      label: 'Olive Grove',
      hint: 'Muted olive on warm off-white. Natural and grounded.',
      accent: '#6B7B2C',
      ground: ['#F7F8F1', '#EEF0E3'],
      border: '#E0E4CF',
      text: '#2A2E18',
      muted: '#6A6F55',
      shade: '70, 80, 30',
      palette: ['#6B7B2C', '#A5B35E', '#C7924A', '#5F8FA8', '#B86F5E', '#8A7FB0', '#D9B85A', '#6FA38A'],
    },
    {
      value: 'amber',
      label: 'Honey Amber',
      hint: 'Warm honey on a cream ground. Sunny without the glare.',
      accent: '#B7791F',
      ground: ['#FDF9F0', '#FAF1DE'],
      border: '#F0E3C5',
      text: '#35280F',
      muted: '#7A6A4C',
      shade: '120, 85, 25',
      palette: ['#B7791F', '#E0B65A', '#5C8FC2', '#5FA383', '#CF6F5F', '#8E7AC6', '#D9955A', '#7FAFB5'],
    },
    {
      value: 'tangerine',
      label: 'Tangerine',
      hint: 'A soft orange on a warm white. Energetic but polite.',
      accent: '#D2632A',
      ground: ['#FEF8F3', '#FCEEE3'],
      border: '#F5DFCE',
      text: '#3A2517',
      muted: '#80675A',
      shade: '130, 70, 30',
      palette: ['#D2632A', '#EDA16E', '#4F8CC4', '#5DA586', '#E2B84F', '#9A78C2', '#C9707A', '#7FB7C0'],
    },
    {
      value: 'coral',
      label: 'Coral Red',
      hint: 'Gentle coral red on a pale rose-white. Bold numbers, soft page.',
      accent: '#C9504B',
      ground: ['#FEF7F6', '#FBECEA'],
      border: '#F3DAD7',
      text: '#3A1C1A',
      muted: '#80605D',
      shade: '130, 50, 45',
      palette: ['#C9504B', '#E8928A', '#4F87BF', '#5AA283', '#E2AE50', '#8B78C6', '#D0886A', '#7AB2BD'],
    },
    {
      value: 'rose',
      label: 'Raspberry',
      hint: 'Raspberry pink on a light petal ground. Lively and refined.',
      accent: '#B53C6E',
      ground: ['#FDF6F9', '#FAEAF1'],
      border: '#F1D6E2',
      text: '#3A1828',
      muted: '#7F5E6D',
      shade: '120, 40, 75',
      palette: ['#B53C6E', '#E08AAE', '#5A86C4', '#5BA387', '#E1AA55', '#8A74C4', '#D0826A', '#7DB3C0'],
    },
    {
      value: 'violet',
      label: 'Soft Violet',
      hint: 'A calm violet on a lilac-white ground. Creative, still professional.',
      accent: '#7A52C7',
      ground: ['#F8F6FD', '#EFEBFA'],
      border: '#E3DCF4',
      text: '#271C40',
      muted: '#6B6285',
      shade: '75, 50, 140',
      palette: ['#7A52C7', '#A98FE0', '#4E8BC7', '#4FA68A', '#E2AA52', '#D06F86', '#6FB9C4', '#D98F5E'],
    },
    {
      value: 'slate',
      label: 'Slate Grey',
      hint: 'Neutral slate on light grey. No colour to argue with, just the facts.',
      accent: '#4A5A70',
      ground: ['#F6F7F9', '#ECEFF3'],
      border: '#DEE2E8',
      text: '#1B2330',
      muted: '#5F6978',
      shade: '40, 50, 65',
      palette: ['#4A5A70', '#7E93AE', '#4B8CB8', '#58A084', '#D9A652', '#C46F6F', '#8A7DB8', '#A3AFBF'],
    },
    {
      value: 'mocha',
      label: 'Mocha',
      hint: 'Soft coffee brown on a latte-white ground. Warm and dependable.',
      accent: '#8A5A3C',
      ground: ['#FAF7F3', '#F2ECE4'],
      border: '#E7DDD1',
      text: '#33251B',
      muted: '#766659',
      shade: '90, 60, 40',
      palette: ['#8A5A3C', '#C49A76', '#5E88AE', '#6E9E7E', '#D8A955', '#B06B6B', '#8C7BAE', '#A7B3A0'],
    },
  ].map(lightColourTheme),
]

/**
 * One of the light colour themes: a single hue, on a pale tint of itself,
 * with white cards and dark text. Simple and professional by design -- the
 * only thing that changes between them is the colour -- so they share one
 * shape rather than thirteen copies of it.
 */
function lightColourTheme({ value, label, hint, accent, ground: [from, to], border, text, muted, shade, palette }) {
  return {
    value,
    label,
    mood: 'Light Colours',
    hint,
    swatch: [from, '#FFFFFF', accent],
    dark: false,
    shadow: shadowOf(shade, 0.14),
    background: gradient(from, to, 165, 'dark'),
    design: { cardBg: '#FFFFFF', cardBorder: border, cardRadius: 12, cardPadding: 16, gapX: 14, gapY: 14, chartVisuals: chartLook('clean') },
    style: { bg: '#FFFFFF', borderColor: border, borderWidth: 1, radius: 12, accent, font: 'sans', text, textMuted: muted },
    palette,
  }
}

export const THEME_MOODS = ['Simple', 'Light Colours', 'Professional', 'Luxurious', 'Attractive', 'Aesthetic']

export function pageThemeOf(value) {
  return PAGE_THEMES.find((t) => t.value === value) || null
}

// --- advanced: on top of a theme, without leaving it ------------------------

export const THEME_FONTS = CARD_FONTS.filter((f) => f.value)
export const RADIUS_RANGE = [0, 32]

/** The page's density, as the gaps between widgets. */
export const DENSITIES = [
  { value: 'compact', label: 'Compact', gap: 8 },
  { value: 'comfortable', label: 'Comfortable', gap: 14 },
  { value: 'spacious', label: 'Spacious', gap: 22 },
]

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** The page's saved tweaks, every value made safe; blanks are null. */
export function themeTweaks(raw) {
  const r = raw || {}
  const radius = Number(r.radius)
  return {
    accent: typeof r.accent === 'string' && HEX.test(r.accent) ? r.accent : null,
    font: THEME_FONTS.some((f) => f.value === r.font) ? r.font : null,
    radius:
      r.radius === null || r.radius === undefined || r.radius === '' || !Number.isFinite(radius)
        ? null
        : Math.round(Math.max(RADIUS_RANGE[0], Math.min(RADIUS_RANGE[1], radius))),
  }
}

/**
 * The look a page asks for -- its theme with its tweaks on top -- or null
 * for a page with no theme, which is drawn exactly as it always was.
 */
export function lookOf({ pageTheme, themeTweaks: raw } = {}) {
  const theme = pageThemeOf(pageTheme)
  if (!theme) return null
  const t = themeTweaks(raw)
  const style = { ...theme.style }
  if (t.accent) style.accent = t.accent
  if (t.font) style.font = t.font
  if (t.radius !== null) style.radius = t.radius
  // The accent leads the chart colours too, so a gold-to-teal change is a
  // change to the whole page and not just to the card edges.
  const palette = t.accent ? [t.accent, ...theme.palette.filter((c) => c.toLowerCase() !== t.accent.toLowerCase())].slice(0, 8) : theme.palette
  return {
    value: theme.value,
    style,
    palette,
    dark: theme.dark === true,
    shadow: theme.shadow,
    // The page's surface palette -- what the app's own fixed colours are
    // mapped onto, inside the widgets and across the page around them.
    surface: theme.style.bg,
    ink: theme.style.text,
    muted: theme.style.textMuted,
    accent: style.accent,
  }
}

/** The stock colour a new widget is made with -- "nobody chose one". */
export const STOCK_COLOR = '#4F46E5'

/**
 * The page theme as custom properties on the page's root, read by the
 * rules in index.css that turn the app's own fixed whites, greys and
 * indigos into the theme's -- the control bar, the tabs, the heading, and
 * the tables, tiles and inputs INSIDE every widget.
 */
export function lookVars(look) {
  if (!look) return undefined
  return {
    '--tp-surface': look.surface,
    '--tp-ink': look.ink,
    '--tp-muted': look.muted,
    '--tp-accent': look.accent,
    // The page's cards cast the theme's own shadow, not a grey one.
    '--card-shadow': look.shadow,
  }
}

/** The class that switches those rules on, and says which way the page is lit. */
export function lookClass(look) {
  if (!look) return ''
  return look.dark ? 'theme-page theme-dark' : 'theme-page'
}

/**
 * A widget's style under the page's look.
 *
 * The look fills in whatever the widget did not set, so a widget somebody
 * styled deliberately keeps its own look. With `force` the page wins
 * outright -- "every widget, no exceptions" -- and the widget's own
 * styling is set aside (not deleted: switch force off and it comes back).
 */
export function styleWithLook(style, look, force = false) {
  if (!look) return style
  if (force) return { ...look.style }
  const own = {}
  for (const [key, value] of Object.entries(style || {})) {
    if (value === null || value === undefined || value === '') continue
    if (typeof value === 'object' && !Array.isArray(value) && !Object.values(value).some((v) => v !== null && v !== undefined && v !== '')) continue
    own[key] = value
  }
  // A widget that named a card look of its own keeps that look whole --
  // the page's surface must not bleed through underneath it.
  if (own.theme) return style
  return { ...look.style, ...own }
}

/**
 * A widget with the page's chart colours -- where it has none of its own,
 * or always with `force`. The same object back when nothing changes, so a
 * widget's cached work survives (see lib/stableList.js).
 */
export function withLookPalette(widget, look, force = false) {
  if (!look || !widget) return widget
  const patch = {}
  const ownPalette = widget.palette && widget.palette !== 'default'
  if (!ownPalette || force) patch.palette = look.palette
  // The widget's own colour -- a KPI's figure, a pivot's bars, a gauge.
  // Unset counts as the stock colour: every single-colour widget falls
  // back to indigo when it has none. (Its palette mode is a separate
  // switch, so this never flattens a many-coloured chart.)
  if (widget.color === undefined || widget.color === null || widget.color === '') patch.color = look.accent
  else {
    const themed = themedColor(widget.color, look, force, 0)
    if (themed !== widget.color) patch.color = themed
  }
  // Colours saved INSIDE a widget -- a pipeline's stages, a stat row, the
  // two sides of a comparison -- follow the same rule, each at its own
  // place in the theme's palette.
  for (const [key, value] of Object.entries(widget)) {
    if (!NESTED.has(key) && !COLOR_KEYS_ONLY_NESTED.has(key)) continue
    const next = COLOR_KEYS_ONLY_NESTED.has(key) ? themedColor(value, look, force, 1) : themeNested(value, look, force)
    if (next !== value) patch[key] = next
  }
  // A KPI's coloured tile is its own theme; "every widget" lays it flat so
  // the page's surface shows through, rather than a loud tile in a calm page.
  if (force && widget.type === 'kpi' && widget.kpiTheme && widget.kpiTheme !== 'plain') patch.kpiTheme = 'plain'
  return Object.keys(patch).length ? { ...widget, ...patch } : widget
}

// --- colours that were never chosen ------------------------------------------
// New widgets are made with colours from the app's starter palettes: the
// first KPI gets indigo, the second sky, the third green; a pipeline's
// stages walk the stage palette. Nobody PICKED those. So a colour from one
// of them is read as "the Nth default" and becomes the theme's Nth colour
// -- the variety survives, in the theme's own voice. A colour somebody
// actually chose is left alone unless the page asks for every widget.

const STARTERS = [PALETTE, KPI_PALETTE, STAGE_PALETTE].map((list) => list.map((c) => c.toLowerCase()))

/**
 * The widget's OWN Look accent as a colour it can draw with, or null.
 *
 * "transparent" is the Look's "none" -- no accent at all -- so it never
 * becomes a colour to paint a figure in.
 */
export function ownAccent(widget) {
  const accent = resolveStyle(widget?.style)?.accent
  if (typeof accent !== 'string' || !accent.trim() || accent === TRANSPARENT) return null
  return accent
}

/** Was this colour chosen by somebody, or handed out when the widget was made? */
export function isStarterColor(color) {
  return color === undefined || color === null || color === '' || starterIndex(color) !== -1
}

/**
 * A widget drawn in its Look accent.
 *
 * The Accent picker is on every widget's Look tab, and until this it
 * reached almost nothing: the widgets draw in `widget.color` -- a KPI's
 * figure, a pivot's bars, a gauge's arc, a single-colour chart, a
 * banner -- and the accent was only ever a CSS property none of them
 * read. So it travels the way the page theme's accent already does: as
 * the colour on the drawn copy.
 *
 * Only over a colour nobody chose. A colour picked in Setup is a
 * decision about THIS widget's data and keeps winning; the starter
 * colour a new widget is handed is not one. The same object back when
 * nothing changes, so cached work survives.
 */
export function withOwnAccent(widget) {
  const accent = ownAccent(widget)
  if (!accent || !isStarterColor(widget.color)) return widget
  if (String(widget.color || '').toLowerCase() === accent.toLowerCase()) return widget
  return { ...widget, color: accent }
}

function starterIndex(color) {
  const c = String(color || '').toLowerCase()
  for (const list of STARTERS) {
    const at = list.indexOf(c)
    if (at !== -1) return at
  }
  return -1
}

function themedColor(color, look, force, position, byPosition = false) {
  if (typeof color !== 'string' || !color.startsWith('#')) return color
  const at = starterIndex(color)
  // In a list (stages, stat rows) the item's own place is the better
  // guide: stage 1, 2, 3 become the theme's colours 1, 2, 3.
  if (at !== -1) return look.palette[(byPosition ? position : at) % look.palette.length]
  if (force) return look.palette[position % look.palette.length]
  return color
}

// Where colours live inside a widget. `bestColor` / `worstColor` and the
// like are NOT listed on purpose: green for the best and red for the worst
// are meanings, and a theme must not repaint a meaning.
const COLOR_KEYS = new Set(['color', 'colorA'])
const COLOR_KEYS_ONLY_NESTED = new Set(['colorA'])
const NESTED = new Set(['stages', 'stats', 'series', 'items', 'levels', 'metrics'])

/** A list of items, each item's own colour themed by its place in the list. */
function themeNested(value, look, force) {
  if (!Array.isArray(value)) return value
  let changed = false
  const out = value.map((item, i) => {
    if (!item || typeof item !== 'object') return item
    const patch = {}
    for (const key of COLOR_KEYS) {
      if (typeof item[key] !== 'string') continue
      const next = themedColor(item[key], look, force, i, true)
      if (next !== item[key]) patch[key] = next
    }
    // A pipeline's stages can hold stages of their own.
    for (const key of NESTED) {
      if (!Array.isArray(item[key])) continue
      const next = themeNested(item[key], look, force)
      if (next !== item[key]) patch[key] = next
    }
    if (!Object.keys(patch).length) return item
    changed = true
    return { ...item, ...patch }
  })
  return changed ? out : value
}

/**
 * The page's background and surface after picking a theme -- the same
 * shape the page presets write, so everything downstream of them already
 * knows how to draw it.
 */
export function applyPageTheme(theme, { design } = {}) {
  if (!theme) return null
  return {
    background: { ...DEFAULT_BACKGROUND, ...theme.background },
    design: { ...(design || {}), ...theme.design },
  }
}
