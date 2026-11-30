import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  ArrowDownUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Filter,
  Maximize2,
  MessageCircle,
  Phone,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import {
  FACES,
  actionHref,
  allLines,
  arrangeCards,
  autoSecondsOf,
  cardCrossFilter,
  faceOf,
  flipCards,
  flipMs,
  flipSize,
  isEmptyValue,
  isTicked,
  ledgerTable,
  sectionsOf,
  toneColor,
  totalLine,
} from '../../lib/flipCard'

// =====================================================================
// Flip Card -- see lib/flipCard.js for what a face is made of
// =====================================================================

const other = (side) => (side === 'front' ? 'back' : 'front')
const accentOf = (widget) => (/^#[0-9a-f]{6}$/i.test(widget.color || '') ? widget.color : '#4F46E5')

/** White, or near-black where white could not be read on this colour. */
function inkOn(hex) {
  const part = (i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const light = 0.2126 * part(1) + 0.7152 * part(3) + 0.0722 * part(5)
  return light > 0.36 ? '#0f172a' : '#ffffff'
}

/**
 * A face's surface.
 *
 * `ink` is set where the face carries its own text colour, so a page theme
 * that repaints grey text does not repaint it; `dark` where that colour is
 * a light one on a dark ground.
 */
function faceLook(look, color) {
  if (look === 'bold') {
    const ink = inkOn(color)
    const shade = ink === '#ffffff' ? '#000' : '#fff'
    return {
      ink,
      dark: true,
      style: {
        background: `linear-gradient(140deg, ${color}, color-mix(in srgb, ${color} 80%, ${shade}))`,
        borderColor: 'transparent',
        color: ink,
      },
    }
  }
  if (look === 'dark') {
    return {
      ink: '#ffffff',
      dark: true,
      style: { background: 'linear-gradient(150deg, #1e293b, #0f172a)', borderColor: 'transparent', color: '#ffffff' },
    }
  }
  if (look === 'paper') {
    return {
      ink: '#1f2937',
      band: { background: color, color: inkOn(color) },
      style: { background: '#fffaf3', borderColor: '#e8dac6', color: '#1f2937' },
    }
  }
  if (look === 'soft') {
    return {
      ink: '',
      style: {
        background: `color-mix(in srgb, ${color} 8%, var(--card-bg, #ffffff))`,
        borderColor: `color-mix(in srgb, ${color} 24%, transparent)`,
      },
    }
  }
  return {
    ink: '',
    style: { background: 'var(--card-bg, #ffffff)', borderColor: 'color-mix(in srgb, currentColor 14%, transparent)' },
  }
}

const faceColor = (widget, face) => (/^#[0-9a-f]{6}$/i.test(face.color || '') ? face.color : accentOf(widget))
const RULE = 'color-mix(in srgb, currentColor 18%, transparent)'
const TONE_TEXT = { good: 'text-emerald-600', bad: 'text-rose-600' }
const mutedOf = (look) => (look.ink ? 'opacity-75' : 'text-slate-500')
const strongOf = (look) => (look.ink ? '' : 'text-slate-800')
const toneClass = (look, v) => (!look.dark && TONE_TEXT[v?.tone]) || strongOf(look)

function StatusPill({ status, dark }) {
  const c = toneColor(status.tone)
  return (
    <span
      className="inline-flex max-w-full shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold leading-4"
      style={dark ? { background: 'rgba(255,255,255,.94)', color: c } : { background: `${c}1f`, color: c }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c }} />
      <span className="truncate">{status.label}</span>
    </span>
  )
}

function Bar({ fraction, color, look }) {
  return (
    <span
      className="mt-1 block h-1.5 overflow-hidden rounded-full"
      style={{ background: look.dark ? 'color-mix(in srgb, currentColor 25%, transparent)' : `${color}22` }}
    >
      <span
        className="block h-full rounded-full transition-[width] duration-500"
        style={{ width: `${fraction * 100}%`, background: look.dark ? look.ink : color }}
      />
    </span>
  )
}

/** Call it, message it, or copy it -- the reason somebody looked it up. */
function ValueAction({ line, value }) {
  const [done, setDone] = useState(false)
  if (!value || value.raw === null || value.raw === undefined) return null
  if (line.action === 'copy') {
    return (
      <button
        type="button"
        className="no-print ml-1 inline-flex align-middle opacity-60 hover:opacity-100"
        title={done ? 'Copied' : `Copy ${line.label}`}
        aria-label={done ? 'Copied' : `Copy ${line.label}`}
        onClick={() => {
          navigator.clipboard?.writeText(String(value.raw)).then(
            () => {
              setDone(true)
              setTimeout(() => setDone(false), 1500)
            },
            () => {}
          )
        }}
      >
        {done ? <Check size={11} /> : <Copy size={11} />}
      </button>
    )
  }
  const href = actionHref(line.action, value.raw)
  if (!href) return null
  const call = line.action === 'call'
  return (
    <a
      href={href}
      {...(call ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
      className="no-print ml-1 inline-flex align-middle opacity-60 hover:opacity-100"
      title={call ? 'Call' : 'WhatsApp'}
      aria-label={`${call ? 'Call' : 'WhatsApp'} ${value.text}`}
    >
      {call ? <Phone size={11} /> : <MessageCircle size={11} />}
    </a>
  )
}

/** A value, its warning if it has one, and what can be done with it. */
function Figure({ line, value, look, className }) {
  const v = value || { text: '—' }
  return (
    <span
      className={`widget-value min-w-0 break-words font-semibold tabular-nums ${className} ${toneClass(look, v)}`}
      title={v.problem || v.title || v.text}
    >
      {v.problem && <AlertCircle size={12} className="mr-1 inline text-amber-500" aria-label={v.problem} />}
      {v.text}
      <ValueAction line={line} value={v} />
    </span>
  )
}

function Line({ line, value, tile, color, look }) {
  const v = value || { text: '—' }
  const bar = v.fraction !== undefined && <Bar fraction={v.fraction} color={color} look={look} />
  const name = (
    <span className={`widget-label min-w-0 truncate text-[11px] font-medium ${mutedOf(look)}`} title={line.label}>
      {line.icon && <span className="mr-1">{line.icon}</span>}
      {line.label}
    </span>
  )

  if (line.big) {
    return (
      <div className={`pb-1 leading-4 ${tile ? 'col-span-2' : ''}`}>
        {name}
        <span className="block leading-tight">
          <Figure line={line} value={v} look={look} className="text-2xl font-bold tracking-tight" />
        </span>
        {bar}
      </div>
    )
  }
  if (tile) {
    return (
      <div
        className="min-w-0 rounded-lg px-2 py-1 leading-[18px]"
        style={{ background: look.dark ? 'color-mix(in srgb, currentColor 12%, transparent)' : `${color}12` }}
      >
        <span className="block truncate">{name}</span>
        <span className="block">
          <Figure line={line} value={v} look={look} className="text-sm" />
        </span>
        {bar}
      </div>
    )
  }
  return (
    <div className="py-0.5 leading-5">
      <div className="flex items-baseline justify-between gap-3">
        {name}
        <span className="min-w-0 max-w-[65%] text-right">
          <Figure line={line} value={v} look={look} className="text-[13px]" />
        </span>
      </div>
      {bar}
    </div>
  )
}

const gridOf = (columns) => {
  const n = Math.max(1, Math.min(4, Number(columns) || 2))
  // As many as were asked for while each still has room to be read.
  return { gridTemplateColumns: `repeat(auto-fit, minmax(max(96px, calc(${100 / n}% - 10px)), 1fr))` }
}

/** Ruled boxes: the name small at the top of each, as on a printed form. */
function FieldBoxes({ section, lines, values, look }) {
  return (
    <div className="flex flex-wrap overflow-hidden rounded-lg border-l border-t" style={{ borderColor: RULE }}>
      {lines.map((line) => (
        <div
          key={line.id}
          className="min-w-0 border-b border-r px-2 py-1 leading-4"
          // Wrapping rather than a grid: an odd box out fills its row, so the
          // rules always close.
          style={{ borderColor: RULE, flex: `1 1 max(96px, calc(${100 / Math.max(1, Math.min(4, Number(section.columns) || 2))}% - 1px))` }}
        >
          <span className={`widget-label block truncate text-[10px] ${mutedOf(look)}`} title={line.label}>
            {line.icon && <span className="mr-1">{line.icon}</span>}
            {line.label}
          </span>
          <Figure line={line} value={values[line.id]} look={look} className={line.big ? 'text-base' : 'text-xs'} />
        </div>
      ))}
    </div>
  )
}

/** The total at the foot of a price list or a table. */
function TotalRow({ section, values, look, color }) {
  const line = totalLine(section)
  if (!line) return null
  return (
    <div
      className="flex items-baseline justify-between gap-3 px-2 py-1.5 leading-5"
      style={{ background: look.dark ? 'color-mix(in srgb, currentColor 14%, transparent)' : `${color}14` }}
    >
      <span className={`widget-label text-[11px] font-semibold ${strongOf(look)}`}>{line.label}</span>
      <Figure line={line} value={values[line.id]} look={look} className="text-sm" />
    </div>
  )
}

function PriceList({ section, lines, values, look, color }) {
  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: RULE }}>
      {lines.map((line, i) => {
        const v = values[line.id] || { text: '—' }
        const less = line.sign === '-'
        return (
          <div key={line.id} className="flex items-baseline gap-2 border-b px-2 py-1 leading-5" style={{ borderColor: RULE }}>
            <span className={`w-4 shrink-0 text-right text-[10px] tabular-nums ${mutedOf(look)}`}>{i + 1}</span>
            <span className={`widget-label min-w-0 flex-1 truncate text-xs ${strongOf(look)}`} title={line.label}>
              {line.icon} {line.label}
            </span>
            <span
              className={`widget-value shrink-0 text-xs font-semibold tabular-nums ${less && !look.dark ? 'text-rose-600' : strongOf(look)}`}
              title={v.problem || v.text}
            >
              {v.problem && <AlertCircle size={12} className="mr-1 inline text-amber-500" aria-label={v.problem} />}
              {less && v.raw ? '− ' : ''}
              {v.text}
            </span>
          </div>
        )
      })}
      <TotalRow section={section} values={values} look={look} color={color} />
    </div>
  )
}

function Ledger({ section, source, card, dateOrder, look, color }) {
  const table = useMemo(() => ledgerTable(section, source, card.key, dateOrder), [section, source, card.key, dateOrder])
  const cols = (section.cols || []).filter((c) => c.column)
  if (table.problem) {
    return (
      <p className={`flex items-center gap-1 text-[11px] ${mutedOf(look)}`}>
        <AlertCircle size={12} className="text-amber-500" /> {table.problem}
      </p>
    )
  }
  if (!cols.length) return <p className={`text-[11px] ${mutedOf(look)}`}>Pick the columns of this table</p>
  const number = (c) => c.show && c.show !== 'text' && c.show !== 'date'
  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: RULE }}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px] leading-4">
          <thead>
            <tr style={{ background: look.dark ? 'color-mix(in srgb, currentColor 10%, transparent)' : `${color}0f` }}>
              {cols.map((c) => (
                <th key={c.id} scope="col" className={`whitespace-nowrap px-2 py-1 font-semibold ${number(c) ? 'text-right' : 'text-left'} ${mutedOf(look)}`}>
                  {c.label || c.column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.length === 0 && (
              <tr>
                <td colSpan={cols.length} className={`px-2 py-2 text-center ${mutedOf(look)}`}>
                  Nothing yet
                </td>
              </tr>
            )}
            {table.rows.map((row, i) => (
              <tr key={i} className="border-t" style={{ borderColor: RULE }}>
                {row.map((cell, j) => (
                  <td
                    key={cols[j].id}
                    className={`px-2 py-1 ${number(cols[j]) ? 'whitespace-nowrap text-right font-semibold tabular-nums' : cols[j].show === 'date' ? 'whitespace-nowrap' : ''} ${strongOf(look)}`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.hidden > 0 && (
        <p className={`border-t px-2 py-1 text-[10px] ${mutedOf(look)}`} style={{ borderColor: RULE }}>
          {table.hidden} more not shown — the total counts them all
        </p>
      )}
      <TotalRow section={section} values={card.values} look={look} color={color} />
    </div>
  )
}

function Checklist({ section, lines, values, look }) {
  const done = lines.filter((l) => isTicked(l, values[l.id])).length
  return (
    <div>
      <p className={`mb-1 text-[10px] ${mutedOf(look)}`}>
        {done} of {lines.length} done
      </p>
      <div className="grid gap-x-2 gap-y-1" style={gridOf(section.columns || 3)}>
        {lines.map((line) => {
          const v = values[line.id]
          const on = isTicked(line, v)
          return (
            <span key={line.id} className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4" title={v?.problem || `${line.label}: ${v?.text ?? '—'}`}>
              <span
                className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[4px] border"
                style={on ? { background: '#059669', borderColor: '#059669', color: '#fff' } : { borderColor: 'color-mix(in srgb, currentColor 40%, transparent)' }}
              >
                {on && <Check size={10} strokeWidth={3} />}
              </span>
              <span className={`widget-label truncate ${on ? strongOf(look) : mutedOf(look)}`}>{line.label}</span>
              <span className="sr-only">{on ? 'done' : 'missing'}</span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

function Steps({ lines, values, look, color }) {
  const mark = look.dark ? look.ink : color
  return (
    <ol className="flex flex-wrap gap-y-2">
      {lines.map((line) => {
        const v = values[line.id]
        const on = isTicked(line, v)
        return (
          <li key={line.id} className="relative min-w-[72px] flex-1 pr-1 text-center leading-4">
            <span className="mx-auto mb-1 flex items-center">
              <span className="h-0.5 flex-1" style={{ background: on ? mark : RULE }} />
              <span
                className="grid h-4 w-4 place-items-center rounded-full border-2"
                style={{ borderColor: on ? mark : RULE, background: on ? mark : 'transparent', color: look.dark ? '#0f172a' : inkOn(color) }}
              >
                {on && <Check size={9} strokeWidth={4} />}
              </span>
              <span className="h-0.5 flex-1" style={{ background: on ? mark : RULE }} />
            </span>
            <span className={`widget-label block truncate text-[10px] font-medium ${on ? strongOf(look) : mutedOf(look)}`}>{line.label}</span>
            <span className={`widget-value block truncate text-[10px] ${mutedOf(look)}`} title={v?.problem || v?.text}>
              {v?.problem ? <AlertCircle size={10} className="inline text-amber-500" /> : v?.text || '—'}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function Section({ section, card, data, dateOrder, look, color }) {
  const values = card.values
  const lines = section.hideEmpty ? section.lines.filter((l) => !isEmptyValue(values[l.id])) : section.lines
  const shared = { section, lines, values, look, color }
  const nothing = section.kind !== 'ledger' && section.kind !== 'text' && lines.length === 0
  if (section.kind === 'text' && !section.text) return null

  return (
    <div>
      {section.title && (
        <h3 className={`mb-1 text-[11px] font-semibold ${strongOf(look)}`}>{section.title}</h3>
      )}
      {nothing ? (
        <p className={`py-1 text-[11px] ${mutedOf(look)}`}>—</p>
      ) : section.kind === 'fields' ? (
        <FieldBoxes {...shared} />
      ) : section.kind === 'items' ? (
        <PriceList {...shared} />
      ) : section.kind === 'ledger' ? (
        <Ledger {...shared} source={data.ledgers?.[section.id]} card={card} dateOrder={dateOrder} />
      ) : section.kind === 'checks' ? (
        <Checklist {...shared} />
      ) : section.kind === 'steps' ? (
        <Steps {...shared} />
      ) : section.kind === 'text' ? (
        <p className={`whitespace-pre-line text-[11px] leading-4 ${mutedOf(look)}`}>{section.text}</p>
      ) : (
        <div className={section.kind === 'tiles' ? 'grid grid-cols-2 gap-1.5' : ''}>
          {lines.map((line) => (
            <Line key={line.id} line={line} value={values[line.id]} tile={section.kind === 'tiles'} color={color} look={look} />
          ))}
        </div>
      )}
    </div>
  )
}

/** One side. `flat` is the same side laid out on a page instead of turning. */
function Face({ widget, side, card, data, dateOrder, hidden = false, flat = false, onDrill, style }) {
  const face = faceOf(widget, side)
  const color = faceColor(widget, face)
  const look = faceLook(face.look, color)
  const each = widget.mode === 'each'
  const sections = sectionsOf(widget, side)
  const bare = sections.every((s) => s.kind !== 'ledger' && s.kind !== 'text' && !s.lines.length)
  const headMuted = look.band ? 'opacity-85' : mutedOf(look)

  return (
    <section
      className={`${flat ? 'flip-flat relative' : 'flip-face'} flex flex-col overflow-clip rounded-xl border`}
      style={{ ...look.style, ...style }}
      aria-hidden={hidden}
      // React 18 writes an unknown boolean as nothing; the empty string is
      // what turns `inert` on, so nothing on the far side can be tabbed to.
      inert={hidden ? '' : undefined}
    >
      <header
        className={`shrink-0 px-3 ${look.band ? 'py-2' : 'pb-1.5 pt-3'} ${flat ? '' : 'pr-16'}`}
        style={look.band}
      >
        <p className={`flex items-center gap-1.5 text-[13px] font-semibold ${look.band ? '' : strongOf(look)}`}>
          {face.icon && <span className="widget-icon shrink-0">{face.icon}</span>}
          <span className="truncate" title={each ? card.name : face.title}>
            {each ? card.name : face.title}
          </span>
        </p>
        {each && (
          <p className={`widget-caption truncate text-[10px] ${headMuted}`}>
            {[card.value !== card.name && card.value, face.title].filter(Boolean).join(' · ')}
          </p>
        )}
      </header>

      <div className={`flip-scroll min-h-0 flex-1 px-3 ${look.band ? 'pt-2' : ''} ${flat ? '' : 'overflow-y-auto'}`}>
        {bare ? (
          <p className={`py-6 text-center text-xs ${mutedOf(look)}`}>Nothing on this side yet</p>
        ) : (
          <div className="space-y-2.5 pb-1">
            {sections.map((section) => (
              <Section
                key={section.id}
                section={section}
                card={card}
                data={data}
                dateOrder={dateOrder}
                look={look}
                color={color}
              />
            ))}
          </div>
        )}
      </div>

      {(card.status || onDrill) && (
        <footer className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2.5 pt-1.5">
          <span className="min-w-0">
            {card.status && !widget.showStamp && <StatusPill status={card.status} dark={look.dark} />}
            {card.status && widget.showStamp && (
              <span className="flip-stamp" style={{ color: look.dark ? look.ink : toneColor(card.status.tone) }}>
                {card.status.label}
              </span>
            )}
          </span>
          {onDrill && (
            <button
              type="button"
              onClick={onDrill}
              className={`no-print inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium hover:underline ${mutedOf(look)}`}
              title={`Show only ${card.name} on this page. Click again to undo.`}
            >
              <Filter size={10} /> Filter page
            </button>
          )}
        </footer>
      )}
    </section>
  )
}

/** Both sides at once, big, and the way to print them. */
function OpenCard({ widget, card, data, dateOrder, onClose }) {
  const close = useRef(null)
  useEffect(() => {
    const was = document.activeElement
    close.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('flip-printing')
      was?.focus?.()
    }
  }, [onClose])

  const print = () => {
    document.body.classList.add('flip-printing')
    window.addEventListener('afterprint', () => document.body.classList.remove('flip-printing'), { once: true })
    window.print()
  }
  const button = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50'

  return createPortal(
    <div
      className="flip-open fixed inset-0 z-[1300] overflow-y-auto bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={card.name || widget.title}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flip-sheet mx-auto max-w-5xl rounded-2xl p-3 shadow-2xl sm:p-4">
        <div className="no-print mb-3 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-semibold text-slate-800">{card.name || widget.title}</p>
          <span className="flex shrink-0 gap-1.5">
            <button type="button" className={button} onClick={print}>
              <Printer size={13} /> Print
            </button>
            <button type="button" ref={close} className={button} onClick={onClose} aria-label="Close">
              <X size={13} />
            </button>
          </span>
        </div>
        <div className="flip-both grid items-start gap-3 lg:grid-cols-2">
          {FACES.map((side) => (
            <Face key={side} widget={widget} side={side} card={card} data={data} dateOrder={dateOrder} flat />
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}

const stillPlease = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

function FlipCard({ widget, card, data, dateOrder, everyone, height, onCrossFilter, onOpen }) {
  const start = widget.startFace === 'back' ? 'back' : 'front'
  const [side, setSide] = useState(everyone?.side || start)
  const paused = useRef(false)

  // "Flip all", and the admin changing which side it starts on.
  useEffect(() => setSide(everyone?.side || start), [everyone, start])

  const seconds = autoSecondsOf(widget)
  useEffect(() => {
    if (!seconds || stillPlease()) return undefined
    const t = setInterval(() => {
      if (!paused.current && !document.hidden) setSide(other)
    }, seconds * 1000)
    return () => clearInterval(t)
  }, [seconds])

  const trigger = widget.trigger || 'click'
  const vertical = widget.direction === 'vertical'
  const axis = vertical ? 'rotateX' : 'rotateY'
  const showing = faceOf(widget, side)
  const shownLook = faceLook(showing.look, faceColor(widget, showing))
  const ink = shownLook.band?.color || shownLook.ink
  const next = faceOf(widget, other(side))

  // A press on a button, or the end of selecting some text, is not a flip.
  const onClick = (e) => {
    if (e.target.closest('button, a')) return
    if (window.getSelection?.()?.toString()) return
    setSide(other)
  }
  // A finger has no hover to leave, so on a touch screen "point at the
  // card" is a tap.
  const mouse = (fn) => (e) => e.pointerType === 'mouse' && fn()
  const handlers =
    trigger === 'click'
      ? { onClick }
      : trigger === 'hover'
        ? { onPointerUp: (e) => e.pointerType !== 'mouse' && onClick(e) }
        : {}

  const onDrill =
    onCrossFilter && widget.mode === 'each' && widget.allowDrill !== false
      ? () => onCrossFilter(cardCrossFilter(widget, card))
      : null

  return (
    <div
      className={`flip-scene ${trigger === 'click' ? 'cursor-pointer' : ''}`}
      style={{ height }}
      {...handlers}
      onPointerEnter={mouse(() => {
        paused.current = true
        if (trigger === 'hover') setSide(other(start))
      })}
      onPointerLeave={mouse(() => {
        paused.current = false
        if (trigger === 'hover') setSide(start)
      })}
      onFocus={() => (paused.current = true)}
      onBlur={() => (paused.current = false)}
    >
      <div
        className="flip-inner"
        style={{ transitionDuration: `${flipMs(widget.speed)}ms`, transform: `${axis}(${side === 'back' ? 180 : 0}deg)` }}
      >
        {FACES.map((s) => (
          <Face
            key={s}
            widget={widget}
            side={s}
            card={card}
            data={data}
            dateOrder={dateOrder}
            hidden={s !== side}
            onDrill={onDrill}
            style={s === 'back' ? { transform: `${axis}(180deg)` } : undefined}
          />
        ))}
      </div>

      {/* Outside both faces: the button that turns the card over must not
          go round with it, or the keyboard loses its place on every flip. */}
      <span className={`flip-buttons no-print ${ink ? '' : 'text-slate-500'}`} style={ink ? { color: ink } : undefined}>
        {onOpen && (
          <button
            type="button"
            onClick={() => onOpen(card)}
            className="flip-button"
            aria-label={`Open both sides${card.name ? ` of ${card.name}` : ''}`}
            title="Open both sides, or print"
          >
            <Maximize2 size={12} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setSide(other)}
          className="flip-button"
          aria-label={`Turn over${card.name ? ` ${card.name}` : ''} to see ${next.title || other(side)}`}
          title={`See ${next.title || other(side)}`}
        >
          <RefreshCw size={13} />
        </button>
      </span>
    </div>
  )
}

/** Every status with its count; one click shows only those cards. */
function StatusChips({ statuses, counts, total, active, onPick }) {
  const chip = (id, label, count, c) => {
    const on = active === id
    return (
      <button
        key={id || 'all'}
        type="button"
        aria-pressed={on}
        onClick={() => onPick(on ? '' : id)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
          on ? '' : 'border-slate-200 text-slate-600 hover:border-slate-300'
        }`}
        style={on ? { background: c, borderColor: c, color: '#fff' } : undefined}
      >
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? '#fff' : c }} />
        {label}
        <span className="tabular-nums opacity-70">{count.toLocaleString('en-IN')}</span>
      </button>
    )
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show one status">
      {chip('', 'All', total, '#475569')}
      {statuses
        .filter((s) => counts[s.id] || s.id === active)
        .map((s) => chip(s.id, s.label, counts[s.id] || 0, toneColor(s.tone)))}
    </div>
  )
}

export default function FlipCardWidget({ widget, rows, unfilteredRows, rowsByTab, rawRowsByTab, tabError, dateOrder, onCrossFilter }) {
  const own = widget.ignoreFilters ? unfilteredRows : rows
  const tabs = widget.ignoreFilters ? rawRowsByTab : rowsByTab
  // Not merely the rows: "8 days ago" has to turn into 9 by itself.
  const today = new Date().toDateString()
  const data = useMemo(
    () => flipCards(widget, { rows: own, rowsByTab: tabs, dateOrder, now: new Date(today) }),
    [widget, own, tabs, dateOrder, today]
  )

  const each = widget.mode === 'each'
  const browse = each && widget.view === 'browse'
  const size = flipSize(widget)
  const statuses = widget.statuses || []

  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState('')
  const [sort, setSort] = useState(null)
  const [pages, setPages] = useState(1)
  const [everyone, setEveryone] = useState(null)
  const [openKey, setOpenKey] = useState(null)
  const [currentKey, setCurrentKey] = useState(null)
  const closeCard = useCallback(() => setOpenKey(null), [])

  // A status an admin has since deleted is not a filter any more.
  const status = statuses.some((s) => s.id === picked) ? picked : ''
  const sortLine = sort ? sort.line : widget.sortLine || ''
  const sortDir = sort ? sort.dir : widget.sortDir || 'desc'

  const shown = useMemo(
    () => (each ? arrangeCards(data.cards, { status, query, sortLine, sortDir }) : data.cards),
    [each, data.cards, status, query, sortLine, sortDir]
  )
  // A new question starts at its first page.
  useEffect(() => setPages(1), [status, query, sortLine, sortDir])

  // One at a time: whichever was being read, for as long as it is still in
  // the list; otherwise the first.
  const at = browse ? Math.max(0, shown.findIndex((c) => c.key === currentKey)) : 0
  const current = browse ? shown[at] : null
  const step = (by) => shown.length && setCurrentKey(shown[(at + by + shown.length) % shown.length].key)

  const visible = !each ? shown : browse ? (current ? [current] : []) : shown.slice(0, pages * size.page)
  // By key, so an open card follows its data as it refreshes.
  const opened = openKey === null ? null : data.cards.find((c) => c.key === openKey)
  const onOpen = widget.allowOpen === false ? null : (card) => setOpenKey(card.key)
  const cardProps = { widget, data, dateOrder, onOpen }
  const start = widget.startFace === 'back' ? 'back' : 'front'
  const allSide = everyone?.side || start
  const number = (n) => n.toLocaleString('en-IN')

  return (
    <div className="card flex h-full flex-col">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="widget-title">
            <span className="widget-icon">🃏</span> {widget.title}
          </h2>
          <p className="widget-caption text-[11px] text-slate-400">
            {each && !data.need
              ? `${number(shown.length)}${shown.length === data.cards.length ? '' : ` of ${number(data.cards.length)}`} cards`
              : widget.tab}
            {widget.ignoreFilters && ' · unfiltered'}
            {data.unnamed > 0 && ` · ${number(data.unnamed)} rows have no ${widget.groupBy}`}
          </p>
        </div>
        {each && !browse && data.cards.length > 1 && (
          <button
            type="button"
            onClick={() => setEveryone({ side: other(allSide) })}
            className="no-print inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw size={11} /> Flip all
          </button>
        )}
      </div>

      {tabError ? (
        <p className="py-10 text-center text-sm text-rose-500">Tab “{widget.tab}” could not be read</p>
      ) : data.need ? (
        <p className="empty-state">{data.need}</p>
      ) : !each ? (
        <div className="flex min-h-0 flex-1 flex-col" style={{ minHeight: 140 }}>
          <FlipCard {...cardProps} card={data.cards[0]} height="100%" />
        </div>
      ) : (
        <>
          <div className="no-print mb-2.5 flex flex-col gap-2">
            {widget.showStatusFilter !== false && statuses.length > 0 && (
              <StatusChips statuses={statuses} counts={data.counts} total={data.cards.length} active={status} onPick={setPicked} />
            )}
            {widget.showSearch !== false && data.cards.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="relative min-w-[9rem] flex-1">
                  <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search cards…"
                    aria-label="Search cards"
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-7 pr-7 text-xs text-slate-700"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                      aria-label="Clear search"
                    >
                      <X size={12} />
                    </button>
                  )}
                </label>
                <select
                  value={sortLine}
                  onChange={(e) => setSort({ line: e.target.value, dir: e.target.value === '__name' ? 'asc' : sortDir })}
                  aria-label="Sort cards by"
                  className="max-w-[11rem] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
                >
                  <option value="">Sheet order</option>
                  <option value="__name">Name</option>
                  {allLines(widget).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!sortLine}
                  onClick={() => setSort({ line: sortLine, dir: sortDir === 'asc' ? 'desc' : 'asc' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] text-slate-600 disabled:opacity-40"
                  title="Change the order"
                >
                  <ArrowDownUp size={12} /> {sortDir === 'asc' ? 'Low first' : 'High first'}
                </button>
              </div>
            )}

            {/* Typing a name offers the cards it could be. */}
            {browse && query.trim() && shown.length > 1 && (
              <div className="flex flex-wrap gap-1" aria-label="Matching cards">
                {shown.slice(0, 8).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCurrentKey(c.key)}
                    aria-pressed={c.key === current?.key}
                    className={`max-w-[14rem] truncate rounded-lg border px-2 py-1 text-[11px] ${
                      c.key === current?.key ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {c.name}
                    {c.value !== c.name && <span className="ml-1 opacity-60">{c.value}</span>}
                  </button>
                ))}
                {shown.length > 8 && <span className="self-center text-[11px] text-slate-400">+{number(shown.length - 8)} more</span>}
              </div>
            )}
          </div>

          {visible.length === 0 ? (
            <div className="empty-state">
              {data.cards.length ? 'No cards match' : 'Nothing to show yet'}
              {(query || status) && (
                <button
                  type="button"
                  className="mt-1 text-xs text-indigo-600 underline"
                  onClick={() => {
                    setQuery('')
                    setPicked('')
                  }}
                >
                  Show all cards
                </button>
              )}
            </div>
          ) : browse ? (
            <div
              className="flex min-h-0 flex-1 flex-col"
              style={{ minHeight: size.height }}
              onKeyDown={(e) => {
                if (e.target.closest('input, select, textarea')) return
                if (e.key === 'ArrowLeft') step(-1)
                if (e.key === 'ArrowRight') step(1)
              }}
            >
              {/* A new card starts on its first side. */}
              <FlipCard key={current.key} {...cardProps} card={current} height="100%" onCrossFilter={onCrossFilter} />
              <div className="no-print mt-2 flex shrink-0 items-center justify-between gap-2">
                <button type="button" onClick={() => step(-1)} disabled={shown.length < 2} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                  <ChevronLeft size={13} /> Previous
                </button>
                <span className="text-[11px] tabular-nums text-slate-500" aria-live="polite">
                  {number(at + 1)} of {number(shown.length)}
                </span>
                <button type="button" onClick={() => step(1)} disabled={shown.length < 2} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                  Next <ChevronRight size={13} />
                </button>
              </div>
            </div>
          ) : (
            <div
              className="grid gap-3"
              style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${size.width}px), 1fr))` }}
            >
              {visible.map((card) => (
                <FlipCard
                  key={card.key}
                  {...cardProps}
                  card={card}
                  everyone={everyone}
                  height={size.height}
                  onCrossFilter={onCrossFilter}
                />
              ))}
            </div>
          )}

          {!browse && visible.length < shown.length && (
            <button
              type="button"
              onClick={() => setPages((p) => p + 1)}
              className="no-print mx-auto mt-3 shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Show {number(Math.min(size.page, shown.length - visible.length))} more of {number(shown.length - visible.length)}
            </button>
          )}
        </>
      )}

      {opened && <OpenCard widget={widget} card={opened} data={data} dateOrder={dateOrder} onClose={closeCard} />}
    </div>
  )
}
