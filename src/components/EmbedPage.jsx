import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ExternalLink, Maximize2, Minimize2, RefreshCw, Settings2 } from 'lucide-react'
import { EMBED_SANDBOX, embedGeometry } from '../lib/embed'
import {
  FULLSCREEN_EVENTS,
  exitFullscreen,
  requestFullscreen,
  stillFullscreen,
} from '../lib/deviceFullscreen'
import { useElementSize } from '../hooks/useElementSize'
import { PageIcon } from './PageIcon.jsx'

/** Long enough that a site still blank is worth saying something about. */
const SLOW_AFTER = 12000

/** How long a link being typed has to hold still before it is loaded. */
const SETTLE = 600

/** The first value at once, later ones only when they stop changing. */
function useSettled(value) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (value === settled) return undefined
    const id = setTimeout(() => setSettled(value), SETTLE)
    return () => clearTimeout(id)
  }, [value, settled])
  return settled
}

/**
 * The other site, filling whatever box it is put in.
 *
 * Shared by the page and the settings preview, so what the form shows is what
 * the page will draw.
 */
export function EmbedFrame({ embed, title }) {
  const { ref, width, height } = useElementSize()
  const url = useSettled(embed.url)
  const [loaded, setLoaded] = useState(false)
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    setLoaded(false)
    setSlow(false)
    const id = setTimeout(() => setSlow(true), SLOW_AFTER)
    return () => clearTimeout(id)
  }, [url])

  const frame = embedGeometry(embed, { width, height })

  return (
    <div ref={ref} className="relative h-full w-full overflow-hidden bg-white">
      <iframe
        key={url}
        src={url}
        title={title || 'Web dashboard'}
        sandbox={EMBED_SANDBOX}
        allow="fullscreen; clipboard-write"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setLoaded(true)}
        className="absolute left-0 top-0 block border-0"
        style={
          frame.scale === 1
            ? { width: '100%', height: '100%' }
            : {
                width: frame.width,
                height: frame.height,
                transform: `scale(${frame.scale})`,
                transformOrigin: '0 0',
              }
        }
      />
      {!loaded && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80 px-4 text-center text-sm text-slate-400">
          <RefreshCw size={18} className="animate-spin" />
          <p>Loading the dashboard…</p>
          {slow && <p className="text-xs">Taking longer than usual. Try opening it in a new tab.</p>}
        </div>
      )}
    </div>
  )
}

const BUTTON = 'rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50'

/**
 * The page's buttons. Separate from the page because the shell draws the same
 * ones in its phone top bar, where this page's own bar is not shown.
 */
export function EmbedActions({ embed, extra, onReload, onFullscreen, onEdit }) {
  return (
    <>
      {extra}
      {onEdit && (
        <button onClick={onEdit} className={BUTTON} title="Change the link or how it fits" aria-label="Edit this page">
          <Settings2 size={15} />
        </button>
      )}
      <button onClick={onReload} className={BUTTON} title="Load it again" aria-label="Reload">
        <RefreshCw size={15} />
      </button>
      <a
        href={embed.url}
        target="_blank"
        rel="noopener noreferrer"
        className={BUTTON}
        title="Open in a new tab"
        aria-label="Open in a new tab"
      >
        <ExternalLink size={15} />
      </a>
      <button onClick={onFullscreen} className={BUTTON} title="Full screen (Esc to leave)" aria-label="Full screen">
        <Maximize2 size={15} />
      </button>
    </>
  )
}

/** A whole page given over to another web app's dashboard. */
export default function EmbedPage({ page, embed, actions, tabs, banner, showBar, full, onFull, reloadKey, paused }) {
  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const [height, setHeight] = useState(null)

  // Everything from here to the bottom of the window. Measured, because what
  // sits above differs: a phone has the shell's top bar, a desktop does not,
  // and a "viewing as" banner can open and close.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const measure = () => {
      const top = root.getBoundingClientRect().top + window.scrollY
      setHeight(Math.max(320, Math.round(window.innerHeight - top)))
    }
    measure()
    window.addEventListener('resize', measure)
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (root.parentElement) watch?.observe(root.parentElement)
    return () => {
      window.removeEventListener('resize', measure)
      watch?.disconnect()
    }
  }, [])

  // The overlay is drawn either way; the device's screen is asked for on top
  // of it, and where that is refused (an iPhone) the overlay is the answer.
  // See lib/deviceFullscreen.js.
  useEffect(() => {
    const stage = stageRef.current
    if (!full || !stage) return undefined
    let live = true
    let held = false
    requestFullscreen(stage).then((ok) => {
      if (!ok) return
      // Closed before the browser answered: hand the screen straight back.
      if (live) held = true
      else exitFullscreen(document, stage)
    })
    const onChange = () => {
      if (stillFullscreen(document, stage)) held = true
      else if (held) onFull(false)
    }
    const onKey = (e) => e.key === 'Escape' && onFull(false)
    FULLSCREEN_EVENTS.forEach((name) => document.addEventListener(name, onChange))
    window.addEventListener('keydown', onKey)
    return () => {
      live = false
      FULLSCREEN_EVENTS.forEach((name) => document.removeEventListener(name, onChange))
      window.removeEventListener('keydown', onKey)
      exitFullscreen(document, stage)
    }
  }, [full, onFull])

  return (
    <div
      ref={rootRef}
      data-embed-page
      className="relative z-[1] flex flex-col"
      style={{ height: height ?? '100vh' }}
    >
      {banner && <div className="shrink-0 p-2">{banner}</div>}

      {showBar && (
        <div className="page-chrome page-chrome-surface relative z-10 hidden shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-3 py-1.5 lg:flex">
          <h1 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
            <PageIcon page={page} size={18} />
            <span className="truncate">{page?.name || 'Dashboard'}</span>
            {page?.description && (
              <span className="truncate text-xs font-normal text-slate-400">{page.description}</span>
            )}
          </h1>
          <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
        </div>
      )}

      {tabs && <div className="shrink-0 p-1.5">{tabs}</div>}

      <div
        ref={stageRef}
        className={full ? 'fixed inset-0 z-[60] bg-white' : 'relative min-h-0 flex-1'}
      >
        {/* Not loaded twice while the settings are open over it: the preview
            there is the same site. */}
        {!paused && <EmbedFrame key={reloadKey} embed={embed} title={page?.name} />}
        {full && (
          <button
            onClick={() => onFull(false)}
            className="absolute bottom-3 left-3 z-10 rounded-full border border-slate-200 bg-white/80 p-2 text-slate-500 opacity-60 shadow hover:opacity-100"
            title="Leave full screen (Esc)"
            aria-label="Leave full screen"
          >
            <Minimize2 size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
