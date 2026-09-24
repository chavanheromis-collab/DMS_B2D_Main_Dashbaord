import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Paintbrush, Pencil, Pin, PinOff, SlidersHorizontal, Smartphone, Trash2 } from 'lucide-react'
import WidgetPaint from './WidgetPaint.jsx'
import { hasChartText } from '../lib/typography'
import { PHONE_HEIGHTS } from '../lib/freeLayout'

/**
 * A panel that floats ABOVE every widget on the page, wherever it is opened.
 *
 * Rendered through a portal at a fixed position, anchored to the button that
 * opened it. Inside the card it was a child of, it was painted under every
 * widget that came after it in the DOM -- each card has its own entrance
 * animation, and a CSS transform creates a stacking context that no z-index
 * can climb out of. Escaping to <body> is the only fix that works from any
 * position on the page.
 */
function Floating({ anchor, children, onDismiss, width = 224 }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)

  useLayoutEffect(() => {
    if (!anchor) return
    const margin = 8
    const height = ref.current?.offsetHeight || 320
    // Below the handle by preference, flipped above when there is no room,
    // and always inside the window.
    const below = anchor.bottom + 6
    const top = below + height + margin > window.innerHeight ? Math.max(margin, anchor.top - height - 6) : below
    setPos({
      top,
      left: Math.max(margin, Math.min(anchor.left, window.innerWidth - width - margin)),
    })
  }, [anchor, width])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onDismiss()
    }
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onDismiss()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [onDismiss])

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[80] rounded-xl border border-indigo-300 bg-white p-2 shadow-2xl"
      style={{ width, top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? 'visible' : 'hidden' }}
    >
      {children}
    </div>,
    document.body
  )
}

/**
 * The per-widget handle shown in arrange mode: its position, and its pinned
 * width and height in pixels.
 *
 * Two problems with the first version, both of which this exists to fix.
 *
 * It wrote on every KEYSTROKE. Typing "412" saved 4, then 41, then 412 --
 * three round trips through Firestore, three full re-layouts, and a widget
 * that really was four pixels wide for a moment on the way. That is what
 * made resizing flash blank. A number is now held locally while it is being
 * typed and committed once: on blur, on Enter, or after a pause. Escape puts
 * back what was saved.
 *
 * And it sat open on top of every widget, covering the title of anything
 * short. It is a small pill until you touch it -- which doubles as the thing
 * you actually want while arranging: every widget's position and real size,
 * readable at a glance without opening anything.
 */
const COMMIT_DELAY = 600

function NumberBox({ value, placeholder, onCommit, label, title }) {
  const [draft, setDraft] = useState(value ?? '')
  const timer = useRef(null)

  // Adopt whatever was actually saved -- our own commit coming back rounded
  // or clamped, or another admin editing the same page.
  useEffect(() => {
    setDraft(value ?? '')
  }, [value])

  useEffect(() => () => clearTimeout(timer.current), [])

  const commit = (raw) => {
    clearTimeout(timer.current)
    onCommit(raw)
  }

  return (
    <label className="flex items-center gap-1" title={title}>
      {label && <span className="text-[10px] font-semibold text-slate-400">{label}</span>}
      <input
        type="number"
        value={draft}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.target.value
          setDraft(raw)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => onCommit(raw), COMMIT_DELAY)
        }}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(e.currentTarget.value)
          if (e.key === 'Escape') {
            clearTimeout(timer.current)
            setDraft(value ?? '')
            e.currentTarget.blur()
          }
        }}
        className="w-14 rounded border border-slate-200 px-1 py-0.5 text-center text-xs tabular-nums"
        aria-label={title}
      />
    </label>
  )
}

/**
 * A labelled cluster of boxes.
 *
 * Six numbered boxes in a row is six things to work out. Two groups of two
 * or three, each with a word over them, is two.
 */
function Group({ label, children }) {
  return (
    <span className="flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white/70 px-1.5 py-0.5">
      <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-300">{label}</span>
      {children}
    </span>
  )
}

export default function ArrangeBar({
  index,
  order,
  onOrder,
  // The four numbers a widget IS. The same ones a drag sets -- typing
  // them and dragging to them are the same act. See lib/freeLayout.js.
  rect,
  onRect,
  // Whether this widget holds its place while the page scrolls under it --
  // a layout behaviour, not a look, so it belongs beside the numbers.
  pinned = false,
  onPinned,
  // How it behaves on a phone -- `{ hide, order, height, full }` -- offered
  // while the page is drawn as a phone (the phone preview, or a real one),
  // which is the only place the answer can be seen. See `phoneLayout`.
  phone = null,
  onPhone,
  widgetType,
  style,
  measured,
  onStyle,
  onEdit,
  onRename,
  onDuplicate,
  onDelete,
  title = 'this widget',
}) {
  const [open, setOpen] = useState(false)
  const [painting, setPainting] = useState(false)
  const [anchor, setAnchor] = useState(null)

  const anchorTo = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAnchor({ top: r.top, left: r.left, bottom: r.bottom, right: r.right })
  }
  const ref = useRef(null)

  // Closing on blur rather than on click-outside: the pill is a group of
  // inputs, so "nothing inside me has focus any more" is exactly the right
  // moment, and it survives clicking straight from one box to the next.
  const onBlur = (e) => {
    if (!ref.current?.contains(e.relatedTarget)) setOpen(false)
  }

  // What is actually on the screen, which on a narrower one is not what
  // was typed. Showing the typed number here was the whole of the "it says
  // the same size on every layout" complaint: it did, because it was
  // reading the design back rather than the drawing.
  const w = rect?.w ?? measured?.width
  const h = rect?.h ?? measured?.height

  // How much the design was scaled to reach this screen. Only ever down --
  // a page designed at the design width is drawn at it, or smaller.
  const scale = Number(measured?.scale) > 0 ? Number(measured.scale) : 1
  const shrunk = scale < 0.995 || measured?.stacked

  if (painting) {
    return (
      <Floating anchor={anchor} onDismiss={() => setPainting(false)}>
        <WidgetPaint
          title={title}
          style={style}
          onStyle={onStyle}
          onClose={() => setPainting(false)}
          chartText={hasChartText(widgetType)}
        />
      </Floating>
    )
  }

  if (!open) {
    return (
      <button
        onClick={(e) => {
          anchorTo(e)
          setOpen(true)
        }}
        className="no-print absolute -left-1 -top-1 z-20 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/85 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-slate-500 shadow-sm backdrop-blur transition-colors hover:bg-white"
        title={`Where ${title} is, and how big`}
      >
        <span className="font-bold">{order || index}</span>
        {/* Where it is. An address somebody can read off the page and
            type straight back into the boxes. */}
        <span className="rounded bg-slate-100 px-1 text-[9px] font-semibold text-slate-500">
          {Math.round(rect?.x ?? 0)}, {Math.round(rect?.y ?? 0)}
        </span>
        {pinned && <Pin size={9} className="shrink-0 text-indigo-500" />}
        {phone?.hide && (
          <span className="rounded bg-rose-50 px-1 text-[9px] font-semibold text-rose-600" title="Left off phones">
            no phone
          </span>
        )}
        {w && h ? (
          <span className="opacity-70">
            {Math.round(w)}×{Math.round(h)}
          </span>
        ) : null}
        {/* Say so when the screen is not the one this was arranged for,
            rather than letting the numbers look wrong. */}
        {measured?.stacked ? (
          <span className="rounded bg-amber-50 px-1 text-[9px] font-semibold text-amber-700">stacked</span>
        ) : (
          shrunk && (
            <span className="rounded bg-amber-50 px-1 text-[9px] font-semibold text-amber-700">
              {Math.round(scale * 100)}%
            </span>
          )
        )}
      </button>
    )
  }

  return (
    <Floating anchor={anchor} onDismiss={() => setOpen(false)} width={276}>
    <div ref={ref} onBlur={onBlur} className="flex flex-wrap items-center gap-1">
      <input
        type="number"
        value={order ?? ''}
        onChange={(e) => onOrder(e.target.value)}
        placeholder={String(index)}
        autoFocus
        className="w-11 rounded border border-slate-200 px-1 py-0.5 text-center text-xs tabular-nums"
        aria-label={`Position of ${title}`}
      />
      {/* WHERE IT IS and HOW BIG. Four numbers, no modes, nothing
          derived from what happens to be beside it -- the same four a
          drag sets, for anybody who would rather type them. */}
      <Group label="At">
        <NumberBox
          label="x"
          value={rect?.x ?? ''}
          placeholder={0}
          onCommit={(raw) => onRect?.({ x: Math.max(0, Math.round(Number(raw) || 0)) })}
          title={`How far from the left of the page ${title} sits`}
        />
        <NumberBox
          label="y"
          value={rect?.y ?? ''}
          placeholder={0}
          onCommit={(raw) => onRect?.({ y: Math.max(0, Math.round(Number(raw) || 0)) })}
          title={`How far down the page ${title} sits`}
        />
      </Group>

      <Group label="Size">
        <NumberBox
          label="wide"
          value={rect?.w ?? ''}
          placeholder={400}
          onCommit={(raw) => onRect?.({ w: Math.round(Number(raw) || 0) })}
          title={
            shrunk
              ? `How wide ${title} is — this screen is narrower, so it is drawing at ${Math.round(
                  (rect?.w ?? 0) * scale
                )}px`
              : `How wide ${title} is`
          }
        />
        <NumberBox
          label="tall"
          value={rect?.h ?? ''}
          placeholder={240}
          onCommit={(raw) => onRect?.({ h: Math.round(Number(raw) || 0) })}
          title={`How tall ${title} is`}
        />
      </Group>

      {/* On a phone. Only while the page is drawn as one, because that is
          the only place the answer shows: "hide on phones" pressed while
          looking at the desktop layout would appear to do nothing. */}
      {measured?.stacked && onPhone && (
        <div className="flex w-full flex-wrap items-center gap-1.5 rounded-lg border border-sky-100 bg-sky-50/60 px-1.5 py-1">
          <Smartphone size={11} className="shrink-0 text-sky-600" />
          <label className="flex items-center gap-1 text-[10px] text-slate-600" title="Leave this widget off phones">
            <input type="checkbox" checked={!!phone?.hide} onChange={(e) => onPhone({ phoneHide: e.target.checked })} />
            Hide
          </label>
          <NumberBox
            label="#"
            value={phone?.order ?? ''}
            placeholder="auto"
            onCommit={(raw) => {
              const n = Math.round(Number(raw))
              onPhone({ phoneOrder: String(raw).trim() === '' || !Number.isFinite(n) ? null : Math.max(1, n) })
            }}
            title="Where it comes on a phone — 1 is first. Empty keeps its place"
          />
          <select
            value={phone?.height || ''}
            onChange={(e) => onPhone({ phoneHeight: e.target.value || null })}
            className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] text-slate-600"
            aria-label="Height on a phone"
            title="How tall it is on a phone"
          >
            {PHONE_HEIGHTS.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[10px] text-slate-600" title="A whole line to itself, even if it is small">
            <input type="checkbox" checked={!!phone?.full} onChange={(e) => onPhone({ phoneFull: e.target.checked })} />
            Full width
          </label>
        </div>
      )}

      {/* Stays put while the page scrolls. A KPI row or a filter card is
          read WHILE looking at the table underneath it, and scrolling to
          the bottom of four thousand rows and losing the numbers that say
          what you are looking at is the whole problem. */}
      {onPinned && (
        <button
          onClick={() => onPinned(!pinned)}
          className={`rounded p-0.5 transition-colors ${
            pinned ? 'text-indigo-600' : 'text-slate-400 hover:text-indigo-600'
          }`}
          title={
            pinned
              ? `${title} stays in place while the page scrolls — click to let it scroll away`
              : `Keep ${title} in place while the page scrolls`
          }
        >
          {pinned ? <Pin size={12} /> : <PinOff size={12} />}
        </button>
      )}

      {onEdit && (
        <button
          onClick={(e) => {
            // The widget's own rectangle, so the editor can dock beside it
            // rather than over it -- see lib/editMode.js.
            const box = e.currentTarget.closest('[data-widget]')?.getBoundingClientRect()
            onEdit(box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null)
          }}
          className="rounded p-0.5 text-slate-400 hover:text-indigo-600"
          title={`Edit ${title} — everything about it, here on the page`}
        >
          <SlidersHorizontal size={12} />
        </button>
      )}
      {onRename && (
        <button
          onClick={() => {
            // A prompt, deliberately: renaming is one field, and a panel for
            // one field is a panel somebody has to close.
            const next = window.prompt('Widget title', title)
            if (next !== null && next.trim() !== title) onRename(next.trim())
          }}
          className="rounded p-0.5 text-slate-400 hover:text-indigo-600"
          title="Rename this widget"
        >
          <Pencil size={12} />
        </button>
      )}
      {onDuplicate && (
        <button
          onClick={onDuplicate}
          className="rounded p-0.5 text-slate-400 hover:text-indigo-600"
          title="Duplicate it, right after this one"
        >
          <Copy size={12} />
        </button>
      )}
      {onDelete && (
        <button
          onClick={() => {
            // Confirmed, because it is the one action here that loses work
            // somebody did in the admin panel.
            if (window.confirm(`Remove “${title}” from this page?`)) onDelete()
          }}
          className="rounded p-0.5 text-slate-400 hover:text-rose-600"
          title="Remove this widget from the page"
        >
          <Trash2 size={12} />
        </button>
      )}
      {onStyle && (
        <button
          onClick={() => {
            setOpen(false)
            setPainting(true)
          }}
          className="rounded p-0.5 text-slate-400 hover:text-indigo-600"
          title="How this widget looks"
        >
          <Paintbrush size={12} />
        </button>
      )}
    </div>
    </Floating>
  )
}

/**
 * How one widget looks, edited on the widget.
 *
 * The same fields the admin panel's style editor has, in the place where
 * the answer is visible. A page theme is the default underneath all of it
 * -- see withPageTheme -- so everything here is an override, and "auto"
 * really does mean "whatever the page says", not a value we re-stated.
 */

