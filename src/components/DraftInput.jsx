import { useEffect, useRef, useState } from 'react'

/**
 * A text box that saves itself -- without fighting the person typing.
 *
 * A box whose value came straight from the database and saved on every
 * keystroke had two faults: each character was a write, and the value
 * shown was whatever the database last echoed back. Type quickly, or
 * delete quickly, and an echo from a few characters ago landed on top of
 * what was just typed -- deleted text came back.
 *
 * So what is typed is held HERE while the box has focus, and is saved
 * after a short pause and again when the box is left. The database value
 * only replaces it when nobody is typing in it -- which is how a
 * colleague's rename still shows up.
 *
 * `format` shapes what is typed (trim a link, keep an emoji to two
 * characters) as it is typed. `onCommit` receives the final text; it is
 * always the LATEST one handed in, so a save never uses a stale copy of
 * the record it belongs to.
 */
export default function DraftInput({ value, onCommit, format, delay = 500, ...props }) {
  const [text, setText] = useState(value ?? '')
  const focused = useRef(false)
  const timer = useRef(null)
  const saved = useRef(value ?? '')
  const latest = useRef({ text, onCommit })
  latest.current = { text, onCommit }

  // The database's value, whenever this box is not being typed in.
  useEffect(() => {
    saved.current = value ?? ''
    if (!focused.current) setText(value ?? '')
  }, [value])

  function commit() {
    clearTimeout(timer.current)
    const next = latest.current.text
    if (next === saved.current) return
    saved.current = next
    latest.current.onCommit?.(next)
  }

  // An edit still waiting in its timer when the box goes away is saved,
  // not lost.
  useEffect(() => () => commit(), [])

  return (
    <input
      {...props}
      value={text}
      onFocus={(e) => {
        focused.current = true
        props.onFocus?.(e)
      }}
      onChange={(e) => {
        const next = format ? format(e.target.value) : e.target.value
        setText(next)
        latest.current.text = next
        clearTimeout(timer.current)
        timer.current = setTimeout(commit, delay)
      }}
      onBlur={(e) => {
        focused.current = false
        commit()
        props.onBlur?.(e)
      }}
    />
  )
}
