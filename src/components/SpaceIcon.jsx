import { LayoutGrid } from 'lucide-react'
import { spaceMark } from '../lib/spaces'
import { iconFitOf } from '../lib/spaceTile'
import { useImageFallback } from '../hooks/useImageFallback'

// ---------------------------------------------------------------------
// A dashboard's app icon, wherever it is drawn
// ---------------------------------------------------------------------
// An image if an admin gave it one, the emoji if they typed one, the app's
// own glyph if neither -- see `spaceMark`.
//
// ONE component for all four places it appears (the tiles, the sidebar
// switcher's button and its rows, and the admin panel), and that is the
// whole reason it exists rather than four `<img>` tags. A Drive link is not
// a URL you can put in `src` and expect a picture:
//
//   NO SINGLE DRIVE ENDPOINT SERVES EVERY FILE. A link yields several
//   candidates and they have to be walked on error -- which is what
//   `useImageFallback` does, and what four hand-written tags did not.
//
//   GOOGLE REFUSES A REQUEST CARRYING A REFERRER it does not know, which
//   is every deployment of this dashboard. Without `no-referrer` a
//   perfectly public file answers 403, and the icon silently never
//   appears. That was the other half of "the image does not load".
//
// Both are written down in useImageFallback's own comment, and both were
// missed by the tiles -- which is exactly the second copy of the retry
// loop that comment warned about.

/**
 * `size` is the glyph's size in pixels; the box itself is whatever
 * `className` says, so one component serves a 20px row and a 64px tile.
 *
 * `ground` draws the gradient square behind an emoji or the glyph. An image
 * covers it, so a wall of these reads as one set of icons rather than as
 * some pictures and some coloured squares.
 */
export default function SpaceIcon({ space, className = '', size = 16, ground = true, request = 128, fit }) {
  const mark = spaceMark(space)
  // Filling is what makes a wall of these read as app icons; a wide
  // wordmark needs the whole of itself and gets cropped to its middle
  // third by it. Which one is a property of the FILE -- see iconFitOf.
  const how = fit || iconFitOf(space)
  const img = useImageFallback(mark.kind === 'image' ? mark.value : '', request)

  const box = `flex shrink-0 items-center justify-center overflow-hidden ${className}`

  // Every endpoint refused. Falling back to the emoji, and then to the
  // glyph, is better than the broken-image square a bare <img> leaves --
  // and it is what an admin who has typed a link that does not work needs
  // to see, because an empty box looks like the field was never filled in.
  if (mark.kind === 'image' && img.url && !img.exhausted) {
    return (
      <span className={box}>
        <img
          key={img.url}
          src={img.url}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          loading="lazy"
          onError={img.onError}
          className={`h-full w-full ${how === 'contain' ? 'object-contain p-1.5' : 'object-cover'}`}
        />
      </span>
    )
  }

  // A link that answered nothing falls back to the emoji BEHIND it, not
  // past it: `spaceMark` hides the emoji while there is an image, and an
  // admin who typed both meant the emoji to be the one without the other.
  const emoji = mark.kind === 'emoji' ? mark.value : String(space?.icon || '').trim()

  return (
    <span className={`${box} ${ground ? 'bg-gradient-to-br from-indigo-500 to-sky-400 text-white shadow-sm' : ''}`}>
      {emoji ? (
        <span style={{ fontSize: size }} className="leading-none">
          {emoji}
        </span>
      ) : (
        <LayoutGrid size={size} />
      )}
    </span>
  )
}
