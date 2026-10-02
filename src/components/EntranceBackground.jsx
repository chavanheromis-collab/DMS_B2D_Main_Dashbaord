import { useState } from 'react'
import { backgroundOf, imageStyle, overlayStyle } from '../lib/entranceBackground'
import { useImageFallback } from '../hooks/useImageFallback'

/**
 * The picture behind an entrance, and the veil over it.
 *
 * Drawn as the FIRST thing inside the entrance, so the glows, the grid and
 * the name all sit on top of it. An <img> rather than a CSS background: a
 * Google Drive link has to walk several addresses and must be fetched
 * without a referrer, and only an image element can do either -- see
 * hooks/useImageFallback.js. A link that answers nothing draws nothing,
 * and the entrance is its plain colour, exactly as before.
 *
 * `ground` is the entrance's own colour, which the veil is made of, so a
 * darkened photo is darkened INTO the entrance rather than towards grey.
 */
export default function EntranceBackground({ source, ground }) {
  const bg = backgroundOf(source)
  // A screen-wide picture asks for a screen-wide file.
  const img = useImageFallback(bg?.url || '', 1920)
  // A screen-wide photograph takes a moment, and it used to POP in over the
  // plain ground seconds into the entrance. It fades up instead.
  const [loadedUrl, setLoadedUrl] = useState('')
  if (!bg) return null
  const veil = overlayStyle(bg, ground)
  return (
    <>
      {img.url && !img.exhausted && (
        <img
          key={img.url}
          src={img.url}
          alt=""
          aria-hidden
          referrerPolicy="no-referrer"
          decoding="async"
          onError={img.onError}
          onLoad={() => setLoadedUrl(img.url)}
          className={`pointer-events-none absolute inset-0 h-full w-full select-none ${
            bg.motion ? 'entrance-bg-drift' : ''
          }`}
          style={{
            ...imageStyle(bg),
            // Its own opacity setting, reached gradually once it is here.
            opacity: loadedUrl === img.url ? imageStyle(bg)?.opacity ?? 1 : 0,
            transition: 'opacity 700ms ease',
          }}
        />
      )}
      {veil && <div aria-hidden className="pointer-events-none absolute inset-0" style={veil} />}
    </>
  )
}
