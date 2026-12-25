import { useEffect, useState, type CSSProperties } from 'react'

// The desktop window's title bar, in the colour of the app's own top bar
// (electron/titleBar.cjs hides the system's). The window is dragged by it; the
// close, minimise and zoom buttons over it are the system's own. Not in full
// screen, where there are no buttons to make room for.
//
// `overDocument`: the dark tools bar is under it; otherwise the start screen's
// bar, whose colour is read off the page rather than copied from the SDK.

const HEIGHT = /Mac/.test(navigator.platform) ? 28 : 32

function toHex(css: string): string | null {
  const m = css.match(/[\d.]+/g)
  if (!m || m.length < 3 || (m[3] !== undefined && Number(m[3]) === 0)) return null
  return `#${m.slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('')}`
}

/** Any CSS colour as sRGB: Tailwind's are oklch, which a computed style keeps. */
function srgb(css: string): string | null {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.fillStyle = css
  ctx.fillRect(0, 0, 1, 1)
  return toHex(`rgba(${[...ctx.getImageData(0, 0, 1, 1).data].join(',')})`)
}

/** The colour of a bar: the first thing in it painted right across the window. */
function barColour(selector: string): string | null {
  const bar = document.querySelector(selector)
  if (!bar) return null
  for (const el of [bar, ...bar.querySelectorAll('*')]) {
    if (el.getBoundingClientRect().width < window.innerWidth * 0.95) continue
    const colour = srgb(getComputedStyle(el).backgroundColor)
    if (colour) return colour
  }
  return null
}

export default function DesktopTitleBar({ overDocument, theme, title }: { overDocument: boolean; theme: string; title: string | null }) {
  const bridge = window.desktop?.titleBar
  const [full, setFull] = useState(false)
  const [colour, setColour] = useState<string | null>(null)

  useEffect(() => bridge?.onFullScreen(setFull), [bridge])

  useEffect(() => {
    if (!bridge) return
    // After the bar below has painted in the new theme.
    const frame = requestAnimationFrame(() => {
      const next = barColour(overDocument ? '[data-document-bar]' : '[data-start-bar]')
      if (!next) return
      setColour(next)
      bridge.setColour(next)
    })
    return () => cancelAnimationFrame(frame)
  }, [bridge, overDocument, theme])

  // What is fixed to the window's top edge starts under the strip.
  const height = bridge && !full ? HEIGHT : 0
  useEffect(() => {
    document.documentElement.style.setProperty('--title-bar', `${height}px`)
  }, [height])

  if (!height) return null
  const dark = overDocument || theme === 'dark'
  return (
    <div
      data-title-bar
      className={`shrink-0 flex items-center justify-center px-36 text-xs font-medium select-none ${dark ? 'text-white/70' : 'text-black/60'}`}
      style={{ height, background: colour ?? (dark ? '#0f172a' : '#ffffff'), WebkitAppRegion: 'drag' } as CSSProperties}
    >
      <span className="truncate">{title}</span>
    </div>
  )
}
