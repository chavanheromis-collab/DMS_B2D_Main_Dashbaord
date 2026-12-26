// ---------------------------------------------------------------------
// A page that IS another web app's dashboard
// ---------------------------------------------------------------------
// An admin pastes a link; the page shows that site instead of widgets.
//
// The link is stored as typed and cleaned HERE, on every read, so nothing
// that reached the database some other way can get into a frame unchecked.
//
// Pure: a page in, what to draw out.

/** How the other site is fitted to the space. */
export const EMBED_FITS = [
  { value: 'fill', label: 'Fill the page — the site arranges itself' },
  { value: 'scale', label: 'Zoom to fit the width — no empty sides' },
]

export const DEFAULT_EMBED_WIDTH = 1100
export const MIN_EMBED_WIDTH = 320
export const MAX_EMBED_WIDTH = 3840

/**
 * Narrower than this the site is left to use its own phone layout. Shrinking
 * an 1100px dashboard onto a 390px screen fits, and nobody can read it.
 */
export const EMBED_PHONE = 640

/**
 * What the framed site may do. `allow-top-navigation` is deliberately absent:
 * without it the site cannot send the reader's whole tab somewhere else.
 *
 * `allow-same-origin` lets the site keep its OWN sign-in and storage. It says
 * nothing about ours -- another origin's page can never read this one -- but
 * on a link to this very app it would undo the sandbox, which is one reason
 * `embedOf` refuses our own origin.
 */
export const EMBED_SANDBOX = [
  'allow-scripts',
  'allow-same-origin',
  'allow-forms',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-downloads',
  'allow-modals',
].join(' ')

const isLocal = (host) => host === 'localhost' || host === '127.0.0.1'

/** The address inside whatever was pasted: a link, or a whole <iframe> snippet. */
function addressIn(raw) {
  const text = String(raw ?? '').trim()
  const snippet = text.match(/<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
  if (!snippet) return text
  return (snippet[1] ?? snippet[2] ?? '').replace(/&amp;/gi, '&').trim()
}

function parse(raw) {
  const text = addressIn(raw)
  if (!text || /\s/.test(text)) return null
  let full = ''
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) full = text
  else if (text.startsWith('//')) full = `https:${text}`
  // "reports.example.com/today" -- a host with a dot in it, no scheme.
  else if (/^[^/:?#]+\.[^/:?#]+/.test(text)) full = `https://${text}`
  if (!full) return null
  try {
    return new URL(full)
  } catch {
    return null
  }
}

/** Why a pasted link cannot be used, in words for the form. '' when it can. */
export function embedProblem(raw, origin = '') {
  if (!String(raw ?? '').trim()) return ''
  const url = parse(raw)
  if (!url || !url.hostname) return 'That is not a web link. Paste the full address, starting with https://'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url.hostname))) {
    return 'The link must start with https:// — browsers refuse to show anything else inside a page.'
  }
  if (url.username || url.password) return 'Take the user name and password out of the link.'
  if (origin && url.origin === origin) return 'That is a link to this app itself. Paste a link from another web app.'
  return ''
}

/** The link, ready for a frame -- or '' if it must not go in one. */
export function cleanEmbedUrl(raw, origin = '') {
  if (embedProblem(raw, origin)) return ''
  return parse(raw)?.href || ''
}

/** The site's name, for a page nobody has named yet. */
export function embedHost(raw) {
  return (parse(raw)?.hostname || '').replace(/^www\./, '')
}

export function clampEmbedWidth(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_EMBED_WIDTH
  return Math.round(Math.min(MAX_EMBED_WIDTH, Math.max(MIN_EMBED_WIDTH, n)))
}

/** What to draw for this page, or null when it is an ordinary widget page. */
export function embedOf(page, origin = '') {
  const url = cleanEmbedUrl(page?.embedUrl, origin)
  if (!url) return null
  return {
    url,
    fit: page.embedFit === 'scale' ? 'scale' : 'fill',
    width: clampEmbedWidth(page.embedWidth),
    bar: page.embedBar !== false,
  }
}

/**
 * The frame's own size, and how much it is magnified to cover the space.
 *
 * The frame is laid out at the site's design width and scaled to the space,
 * so its height is divided by the same factor: the two multiply back to
 * exactly the box, with no strip left over and nothing cut off.
 */
export function embedGeometry({ fit, width }, box) {
  const w = Number(box?.width) || 0
  const h = Number(box?.height) || 0
  if (fit !== 'scale' || w < EMBED_PHONE || h <= 0) return { scale: 1, width: w, height: h }
  const design = clampEmbedWidth(width)
  const scale = w / design
  return { scale, width: design, height: h / scale }
}
