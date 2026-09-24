import { useEffect, useMemo, useRef, useState } from 'react'
import { applySuggestion, signatureParts, suggestionsAt } from '../../lib/conditionFormula'
import { useTypingBuffer } from '../../hooks/useTypingBuffer'

// ---------------------------------------------------------------------
// A formula box that offers the next word
// ---------------------------------------------------------------------
// The calculated-column box was a bare text field: every column name
// spelled from memory, every function looked up somewhere else, and the
// order of IF's three parts a guess. The condition editor already did
// better -- this is the same help, for a formula that makes a VALUE:
//
//   AFTER "["   the tab's columns, matched as you type.
//   ON A WORD   functions and columns that start with it.
//   INSIDE A    the function's parts, with the one being written picked
//   CALL        out, so IF(test, then, else) is never written backwards.
//
// One suggestion engine for both (lib/conditionFormula.js), so the two
// boxes cannot come to disagree about what a function is called. What is
// left out is what only a condition needs: the yes/no check and the
// click-to-build rules. A calculated column has its own check and preview
// right beside it.

export default function FormulaSuggestBox({
  value,
  onChange,
  columns = [],
  // Whole-table functions (TOTAL, AVERAGEALL...). A calculated column may
  // use them; a condition may not. See suggestionsAt.
  aggregates = false,
  placeholder = '[Sale] - [Cost]',
  className = '',
  ariaLabel = 'Formula',
}) {
  // Buffered like every admin text box: the owner recompiles and previews
  // on each change, and doing that per letter is how a box lags the typing.
  const [text, onType, flush] = useTypingBuffer(value || '', onChange)
  const ref = useRef(null)
  const pendingCursor = useRef(null)
  const [cursor, setCursor] = useState(null)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [active, setActive] = useState(0)

  const suggest = useMemo(
    () => suggestionsAt(text, cursor ?? text.length, columns, { aggregates }),
    [text, cursor, columns, aggregates]
  )
  const open = focused && !dismissed && suggest.items.length > 0
  const signature = suggest.signature ? signatureParts(suggest.signature.hint, suggest.signature.argIndex) : null

  // A new list starts at its top.
  useEffect(() => {
    setActive(0)
  }, [suggest.replaceFrom, suggest.items.length])

  // After a suggestion is taken, the cursor goes where the writing
  // continues -- not to the end of the box.
  useEffect(() => {
    if (pendingCursor.current === null || !ref.current) return
    const at = pendingCursor.current
    pendingCursor.current = null
    ref.current.focus()
    ref.current.setSelectionRange(at, at)
    setCursor(at)
  })

  const trackCursor = () => setCursor(ref.current ? ref.current.selectionStart : null)

  function accept(item) {
    if (!item) return
    const { text: next, cursor: at } = applySuggestion(text, item, suggest)
    onType(next)
    pendingCursor.current = at
    setDismissed(false)
  }

  function onKeyDown(e) {
    if (!open) return
    const count = suggest.items.length
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % count)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i - 1 + count) % count)
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      accept(suggest.items[Math.min(active, count - 1)])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setDismissed(true)
    }
  }

  return (
    <div className={`relative ${className}`}>
      <input
        ref={ref}
        value={text}
        spellCheck={false}
        autoComplete="off"
        placeholder={placeholder}
        onChange={(e) => {
          onType(e.target.value)
          setCursor(e.target.selectionStart)
          setDismissed(false)
        }}
        onKeyDown={onKeyDown}
        onKeyUp={trackCursor}
        onClick={trackCursor}
        onSelect={trackCursor}
        onFocus={() => {
          setFocused(true)
          trackCursor()
        }}
        onBlur={() => {
          setFocused(false)
          flush()
        }}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px] outline-none focus:border-indigo-400"
      />

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
        >
          {suggest.items.map((item, i) => (
            <li key={`${item.kind}-${item.label}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                // mousedown, not click: the box's blur would close the list
                // before a click could land on it.
                onMouseDown={(e) => {
                  e.preventDefault()
                  accept(item)
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-baseline gap-2 px-2 py-1 text-left ${
                  i === active ? 'bg-indigo-50' : 'hover:bg-slate-50'
                }`}
              >
                <span
                  className={`shrink-0 rounded px-1 text-[9px] font-bold uppercase ${
                    item.kind === 'function' ? 'bg-violet-100 text-violet-700' : 'bg-sky-100 text-sky-700'
                  }`}
                >
                  {item.kind === 'function' ? 'ƒ' : 'col'}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-800">{item.label}</span>
                {item.kind === 'function' && (
                  <span className="min-w-0 truncate text-[10px] text-slate-400">{item.detail}</span>
                )}
              </button>
            </li>
          ))}
          <li className="mt-0.5 border-t border-slate-100 px-2 pt-1 text-[9px] text-slate-400">
            ↑ ↓ to choose · Enter or Tab to insert · Esc to close
          </li>
        </ul>
      )}

      {signature && signature.name && (
        <p className="mt-1 font-mono text-[10px] text-slate-500">
          <span className="font-semibold text-violet-700">{signature.name}</span>(
          {signature.args.map((arg, i) => (
            <span key={i}>
              {i > 0 && ', '}
              <span className={i === signature.current ? 'rounded bg-violet-100 px-0.5 font-bold text-violet-800' : ''}>
                {arg}
              </span>
            </span>
          ))}
          )
          {signature.note && <span className="ml-1.5 font-sans text-slate-400">— {signature.note}</span>}
        </p>
      )}
    </div>
  )
}
