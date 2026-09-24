import { useRef } from 'react'
import { reuseUnchanged } from '../lib/stableList'

/**
 * A list whose unchanged items keep their identity from render to render --
 * and which is the very same list when nothing in it changed. See
 * lib/stableList.js for why a page of widgets needs it.
 *
 * Written to a ref during render on purpose: the answer depends only on the
 * list handed in and the last answer, so rendering twice (StrictMode) gives
 * the same result both times.
 */
export function useStableList(list) {
  const last = useRef(null)
  const next = reuseUnchanged(last.current, list)
  last.current = next
  return next
}
