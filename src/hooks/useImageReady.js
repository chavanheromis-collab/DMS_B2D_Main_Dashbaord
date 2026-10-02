import { useEffect, useRef, useState } from 'react'

/**
 * Has this image arrived -- and how big is it?
 *
 * The entrance used to mount its logos the moment it was shown, and a
 * Google Drive file takes its time: each logo sat at zero height, then
 * opened up and shoved the name and the cards down the screen. Fetched here
 * first, through the SAME address the <img> will use (so the image is in
 * the cache when it mounts), the entrance can wait for it -- and once its
 * size is known the <img> is given it, so it takes its room before it has
 * painted even if the browser fetches it again.
 *
 * `img` is what useImageFallback returns. A refusal walks that hook on to
 * its next address exactly as the <img> would, so the two never disagree
 * about which one works.
 *
 * Answers `{ ready, width, height }`. Ready is true for nothing to load
 * (no link, or every address refused) -- there is nothing to wait for.
 */
export function useImageReady(img) {
  const [loaded, setLoaded] = useState(null)
  // The fallback's onError is a fresh function every render; the latest is
  // the one to call, without restarting the fetch on every render.
  const onError = useRef(img?.onError)
  onError.current = img?.onError

  const url = img?.url || ''
  const exhausted = Boolean(img?.exhausted)

  useEffect(() => {
    if (!url || exhausted || typeof Image === 'undefined') return undefined
    let live = true
    const probe = new Image()
    // Google refuses image requests carrying an unknown referrer -- the same
    // reason every <img> in the entrance sets it.
    probe.referrerPolicy = 'no-referrer'
    probe.decoding = 'async'
    probe.onload = () => {
      if (live) setLoaded({ url, width: probe.naturalWidth, height: probe.naturalHeight })
    }
    probe.onerror = () => {
      if (live) onError.current?.()
    }
    probe.src = url
    return () => {
      live = false
    }
  }, [url, exhausted])

  if (!url || exhausted) return { ready: true, width: 0, height: 0 }
  if (loaded?.url === url) return { ready: true, width: loaded.width, height: loaded.height }
  return { ready: false, width: 0, height: 0 }
}
