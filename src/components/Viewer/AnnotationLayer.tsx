import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { FILL_WARNING_KEY } from '../../lib/resetDefaults'
import { createPortal } from 'react-dom'
import { CycleDots, GrowingTextarea } from '@unisim/sdk'
import {
  Stage,
  Layer,
  Line,
  Rect,
  Ellipse,
  Shape,
  Text,
  Group,
  Image as KonvaImage,
  Transformer
} from 'react-konva'
import type Konva from 'konva'
import { useAnnotationStore } from '../../stores/annotationStore'
import { usePdfStore } from '../../stores/pdfStore'
import { copiesForEveryPage, copiesOnOtherPages, type PageSize } from '../../lib/everyPage'
import { useSignatureStore } from '../../stores/signatureStore'
import { stackUnder, type SigLine } from '../../lib/sigLines'
import { useCoarsePointer } from '../../hooks/useCoarsePointer'
import { useImage } from '../../lib/useImage'
import { budgetedPageCount, layerPixelRatio, pagePixelBudget } from '../../lib/renderBudget'
import { RedactIcon } from '../icons/RedactIcon'
import { SIGNATURE_INK, formatSigningDate } from '../../lib/signature'
import {
  composeSignature,
  sigHasLabels,
  DEFAULT_LABEL_SCALE,
  DEFAULT_SIG_ALIGN,
  detailBlockSeed,
  splitDetailBlock,
  joinDetailBlock,
  dateLineSeed
} from '../../lib/composeSignature'
import { inkColorFor, renderInkSignature } from '../../lib/renderInk'
import { renderTypedSignature } from '../../lib/renderTyped'
import { requestWordSelect, pageTextFor, textUnder, extendWordSelectionTo, endWordSelectionDrag } from '../../lib/wordSelect'
import { isPaleFill, redactFillHex } from '../../lib/redactGate'
import { FONT_CSS } from '../../lib/fonts'
import { effectiveRuns, runFontStyle, runHasStyle, runUnderlined, runsToPlainText, runsToHtml, parseRunsFromDom, mergeRuns } from '../../lib/textRuns'
import { userLinkHref } from '../../lib/links'
import { centreOnTap, tapRedactBox } from '../../lib/tapPlacement'
import { isRedactableShape, redactionFromShape, topShapeAt, type RedactableShape } from '../../lib/redactShape'
import { LINE_HEIGHT, NOTE_FOLDED_SIZE, NOTE_INK, layoutText, noteLayout, notePaper, textBoxSize } from '../../lib/textLayout'
import { useToolPrefs } from '../../stores/toolPrefsStore'
import { SIG_DETAIL_SIZE, SIG_LABEL_SIZE, estimateTextWidth, sigFieldLayout, sigLabelColumn } from '../../lib/sigFieldLayout'
import type { Annotation, DrawAnnotation, ImageAnnotation, ImageBorder, SignatureData, SignatureFieldAnnotation, SigAlign, TextAnnotation, Tool, TextRun } from '../../types/annotations'
import type { QrPlacement } from '../../lib/qr/design'
import { getT, useT } from '../../i18n'
import { askText, notice } from '../../lib/notice'
import type { PDFDocumentProxy } from '../../lib/pdfjs'
import { btnPrimary, btnQuiet } from '../buttons'

// On-screen font stacks, keyed by family id (shared with the toolbar + export).
const FONT_STACK = FONT_CSS

// Konva `name` of the inner group holding a text annotation's run nodes, so a
// live resize can counter-scale just the letters.
const TEXT_RUNS_GROUP = 'text-runs'

const HIGHLIGHT_OPACITY = 0.4
// The highlighter's size slider on a highlight's pill, in display pixels.
const HIGHLIGHT_MIN_PX = 6
const HIGHLIGHT_MAX_PX = 40

// A new sticky note's width and type size, in display pixels (like every
// placement: the same on screen at any zoom, capped by fitPlacement).
const NOTE_SIZE_PX = 180
// …but never more than this share of the page's width (a phone's zoom).
const NOTE_MAX_PAGE_SHARE = 0.3
const NOTE_FONT_PX = 14

// The marks "Don't confirm annotations" (Tune this app) puts down without
// selecting them — see `place`. Text is left out (it has to be typed into), as
// are the boxes, pictures and signatures that are placed and then adjusted.
const NO_CONFIRM_TOOLS = new Set<Tool>(['draw', 'highlight', 'line', 'rect', 'ellipse', 'tick', 'cross'])
// The freehand tools "Stay on the last tool" keeps armed over other marks: a
// press on one draws across it rather than selecting it.
const DRAW_THROUGH_TOOLS = new Set<Tool>(['draw', 'highlight'])

// Remembers the user's "don't show again" choice for the fill-vs-redact
// warning. A filled box/circle only paints over content — the text beneath
// stays selectable/extractable — so we nudge the user toward redaction once.
function fillWarningDismissed(): boolean {
  try {
    return localStorage.getItem(FILL_WARNING_KEY) === '1'
  } catch {
    return false
  }
}
function dismissFillWarning() {
  try {
    localStorage.setItem(FILL_WARNING_KEY, '1')
  } catch {
    // Ignore storage failures (private mode etc.) — we just keep warning.
  }
}

function getAnnotationIdFromTarget(target: Konva.Node | null): string | null {
  let node: Konva.Node | null = target
  while (node) {
    const id = node.id()
    if (id) return id
    node = node.getParent()
  }
  return null
}

// True if the click landed on Konva's Transformer (any anchor, rotation
// knob, or its bounding-box border). Used to skip our pointerdown logic so
// the Transformer can run the resize/rotate gesture unmolested.
function isTransformerTarget(target: Konva.Node | null): boolean {
  let node: Konva.Node | null = target
  while (node) {
    if (node.getClassName() === 'Transformer') return true
    node = node.getParent()
  }
  return false
}

function getAnnotationBBox(a: Annotation): { x: number; y: number; width: number; height: number } {
  switch (a.type) {
    case 'text': {
      const box = textBoxSize(a)
      // An unwrapped text gets a little slack so a short word is still an easy
      // grab; a wrapped one is the box the user dragged, exactly.
      const w = a.wrapWidth && a.wrapWidth > 0 ? a.wrapWidth : Math.max(24, box.width + 8)
      return { x: a.x - 2, y: a.y - 2, width: w + 4, height: box.height + 4 }
    }
    case 'rect':
    case 'ellipse':
    case 'redact':
    case 'sigfield':
      return { x: a.x - 2, y: a.y - 2, width: a.width + 4, height: a.height + 4 }
    case 'tick':
    case 'cross':
      return { x: a.x - 4, y: a.y - 4, width: a.size + 8, height: a.size + 8 }
    case 'image':
      return { x: a.x - 2, y: a.y - 2, width: a.width + 4, height: a.height + 4 }
    case 'draw': {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (let i = 0; i < a.points.length; i += 2) {
        const x = a.points[i], y = a.points[i + 1]
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      const pad = (a.strokeWidth ?? 2) + 6
      return { x: minX - pad, y: minY - pad, width: (maxX - minX) + pad * 2, height: (maxY - minY) + pad * 2 }
    }
  }
}

// Tools that drop a new object and then stay armed, so the next click on empty
// page space places another one (ticking a column of checkboxes in a row).
// Because the fresh object is auto-selected, these are exactly the cases where
// the confirm affordance is worth showing next to Delete: it's the way out of
// the loop, back to Select, without hunting for the toolbar. 'select',
// 'marquee', 'hand', 'selecttext' and 'form' place nothing, so a selection made
// with them has nothing to confirm.
const PLACEMENT_TOOLS = new Set<Tool>([
  'text',
  'draw',
  'highlight',
  'rect',
  'ellipse',
  'redact',
  'tick',
  'cross',
  'line',
  'image',
  'signature',
  'sigfield'
])

// A newly placed object is sized in display pixels (`N / scale`) so it looks
// the same on screen at any zoom. Zoomed right out that stops making sense: at
// 25% a 160px-wide signature is 640pt on a 595pt-wide A4 page — wider than the
// sheet it lands on. Cap a placement at half the page in either direction,
// scaling both sides together so the aspect ratio survives.
const MAX_PLACEMENT_FRACTION = 0.5

// A line dropped by a single tap rather than swept out by a drag is this long,
// in display pixels (so it looks the same at any zoom). Long enough to read as
// a deliberate line and to leave the two endpoint grabbers clearly apart, short
// enough to sit inside a table cell or a form field without being re-dragged.
const TAP_LINE_LENGTH_PX = 140

// The same idea for the Box and Circle tools (James, 2026-09-05: "if single
// tapping show a generic circle they can modify / Rectangle too"). Display
// pixels again, capped against the page by fitPlacement like every other
// tapped placement. The circle is SQUARE — a tapped "circle" that arrived as
// an oval would read as a bug, and the Transformer can be dragged into an oval
// in one gesture if that is what was wanted.
const TAP_RECT_SIZE_PX = { width: 180, height: 120 }
const TAP_CIRCLE_SIZE_PX = 140

// How long a finger must sit still on the page before the Select-area tool
// takes the gesture over and starts drawing its box.
//
// ⚠️ WHY A HOLD AT ALL. Select area needs a one-finger drag; so does scrolling
// through the document, and a page can only give that gesture to one of them.
// It used to be given to the box outright (`touch-action: none` on the Stage),
// which meant that picking Select area on a phone froze the document: every
// swipe drew an empty box instead of scrolling, an empty sweep leaves the tool
// armed for another try, and so there was no way to reach page 4 — or to get
// out — short of going back to the toolbar and choosing a different tool. That
// is the same mistake the one-shot placement tools made (see `dragDrawTool`
// below), and it has the same shape of answer: hand the plain swipe back to
// the document and ask for something a swipe is not.
//
// A press-and-hold is that something, and it is what a phone already means by
// "start selecting" everywhere else. 350ms is the usual platform long-press
// (Android's is 400ms, iOS's ~500ms for menus but shorter for drag) — long
// enough that the start of a flick never trips it, short enough not to feel
// stuck. A hold that has fired is announced on the page (`marqueeAnchor`), so
// the gesture is not invisible while it waits.
//
// The same hold works with the plain Select tool (and Text, which is what the
// phone's Fill hands you) since 2026-10-19 — James on the iPhone: "On mobile
// need a tap and drag to select multiple annotations". On a mouse, Select
// already box-selected on a plain drag; a finger had no way to at all, short
// of finding Select area, which the phone doesn't offer. A plain swipe still
// scrolls and a tap still deselects, so nothing a finger did before changes.
const MARQUEE_HOLD_MS = 350

// Redact answers a tap too, since 2026-09-14 (James: "Tap drops a box") — it
// was the last drag tool still throwing a tap away. Its default is NOT here: a
// redaction covers the document's text, so it is sized in page points rather
// than display pixels. See TAP_REDACT_SIZE_PT in lib/tapPlacement.ts.

// The caption every redaction box wears, and where it goes.
//
// INSIDE the block when there is room for it, ABOVE the block when there is not
// (James, 2026-09-08: "after search and redact it should also show the 'this
// will be redacted...' on top"). Find and redact draws its boxes the width of
// the matched word — a name, a number — which is nowhere near the ~118pt the
// caption needs, so every box the app drew for you used to be the one kind with
// no caption at all. That is exactly backwards: a box you drew yourself, you
// know the meaning of; a dozen boxes that appeared across the document after a
// search are the ones that have to say what they are.
//
// Why it matters at all: a black rectangle is indistinguishable from a filled
// shape, and the difference is the whole point — one hides pixels, the other
// deletes the text underneath on export.
//
// The wording itself is `annotate.redact.hint`, passed in as `text` so the
// outside-the-box width is measured on the language actually on screen.
//
// An elliptical redaction measures "room inside" on the rectangle inscribed in
// its ellipse, so the caption never pokes out past the curve.
function redactHintGeom(
  box: { x: number; y: number; width: number; height: number },
  pale: boolean,
  text: string,
  ellipse = false
) {
  const k = ellipse ? Math.SQRT1_2 : 1
  const inner = {
    x: box.x + (box.width * (1 - k)) / 2,
    y: box.y + (box.height * (1 - k)) / 2,
    width: box.width * k,
    height: box.height * k
  }
  if (inner.width >= 118 && inner.height >= 14) {
    return {
      x: inner.x + 4,
      y: inner.y,
      width: Math.max(0, inner.width - 8),
      height: inner.height,
      fontSize: Math.min(11, inner.height * 0.5),
      fill: pale ? '#475569' : '#ffffff',
      align: 'center' as const,
      verticalAlign: 'middle' as const
    }
  }
  const fontSize = 10
  // Above the box — unless the box is at the very top of the page, where there
  // is nothing above it to write on and the caption goes underneath instead.
  const above = box.y >= fontSize + 3
  return {
    x: box.x,
    y: above ? box.y - fontSize - 3 : box.y + box.height + 3,
    width: text.length * fontSize * 0.55,
    height: fontSize + 2,
    fontSize,
    // Out on the page rather than on the block, so it takes a colour that reads
    // against paper whatever the block is filled with — and a warning red,
    // because out here it is a note about something not yet done.
    fill: '#b91c1c',
    align: 'left' as const,
    verticalAlign: 'top' as const
  }
}

// An ellipse filling its top-left-anchored box. An elliptical redaction is
// drawn with this rather than a Konva Ellipse so it keeps the redaction box's
// model — positioned by its corner, sized by width()/height() — and every drag,
// resize and caption path written for the rectangle works on it unchanged.
// Konva hit-tests the same path, so only the ellipse itself is grabbable.
function ellipseInBox(ctx: Konva.Context, shape: Konva.Shape) {
  const rx = shape.width() / 2
  const ry = shape.height() / 2
  ctx.beginPath()
  ctx.ellipse(rx, ry, rx, ry, 0, 0, Math.PI * 2)
  ctx.closePath()
  ctx.fillStrokeShape(shape)
}

/**
 * A pill floated under a mark, kept inside the page: it starts at the mark's
 * left edge and is moved in when that would take it past the page's right
 * edge. One wider than the page wraps onto a second row rather than running
 * off the screen (a phone: James, 2026-10-18).
 *
 * It flips ABOVE the mark when below would run past the page's bottom or end
 * up under something covering the page, such as the phone's tool bar or the
 * Mark up sheet (James, 2026-10-19: "you can't access toolbar if too low").
 * Above, it clears the Delete / ✓ buttons, which sit just above the mark's
 * top corner. If above doesn't fit either, it stays below.
 */
function PagePill({ left, top, markTop, pageWidth, pageHeight, className, children }: {
  left: number
  /** Where the pill goes under the mark. */
  top: number
  /** The mark's top edge, for the flip above it. */
  markTop: number
  pageWidth: number
  pageHeight: number
  className: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [x, setX] = useState(left)
  const [y, setY] = useState(top)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const nx = Math.max(4, Math.min(left, pageWidth - w - 4))
    setX(nx)
    const above = markTop - PILL_CLEAR_OF_BUTTONS - h
    setY(above >= 4 && pillBelowIsBlocked(el, nx, top, w, h, pageHeight) ? above : top)
  })
  return (
    <div
      ref={ref}
      onMouseDown={(e) => e.stopPropagation()}
      style={{ position: 'absolute', left: x, top: y, zIndex: 21, maxWidth: Math.max(160, pageWidth - 8) }}
      className={`inline-flex flex-wrap rounded-[20px] whitespace-nowrap ${className}`}
    >
      {children}
    </div>
  )
}

// Delete / ✓ sit from 8px above the mark's top to a button's height below it
// (`top = bbox.y * scale - 8`); a pill flipped above ends this far over the
// mark's top so it doesn't cover them.
const PILL_CLEAR_OF_BUTTONS = 14

/**
 * True when a pill at (x, top) under its mark would run past the page's bottom,
 * off the bottom of the screen, or under something that isn't the page's own
 * scroller (the tool bar, a sheet). It tests the BELOW spot whichever spot the
 * pill is in now, so the answer doesn't flip-flop as the pill moves.
 */
function pillBelowIsBlocked(el: HTMLElement, x: number, top: number, w: number, h: number, pageHeight: number): boolean {
  if (top + h > pageHeight - 4) return true
  const layer = el.offsetParent as HTMLElement | null
  if (!layer) return false
  let scroller: HTMLElement | null = layer
  while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
  const box = layer.getBoundingClientRect()
  const bottom = box.top + top + h - 2
  if (bottom > window.innerHeight) return true
  if (!scroller || typeof document.elementFromPoint !== 'function') return false
  return [box.left + x + 6, box.left + x + w / 2, box.left + x + w - 6].some((px) => {
    const hit = document.elementFromPoint(px, bottom)
    return !!hit && !scroller.contains(hit)
  })
}

// A freehand redaction ('stroke'): its path, stored as fractions of the box,
// drawn into the box at whatever size it now is.
// ⚠️ Stroked by hand rather than through the node's `stroke` attributes:
// Konva adds a stroked node's line width all round its bounds, so the
// selection box stood a whole stroke-width clear of the ink. The hit canvas
// draws the same path in the node's hit colour, so only the ink takes presses.
function traceRedactStroke(ctx: Konva.Context, shape: Konva.Shape, style: string) {
  const pts = (shape.getAttr('redactPoints') as number[] | undefined) ?? []
  const w = shape.width()
  const h = shape.height()
  ctx.beginPath()
  for (let i = 0; i + 1 < pts.length; i += 2) {
    if (i === 0) ctx.moveTo(pts[0] * w, pts[1] * h)
    else ctx.lineTo(pts[i] * w, pts[i + 1] * h)
  }
  // A single point still shows as a dot.
  if (pts.length === 2) ctx.lineTo(pts[0] * w + 0.01, pts[1] * h)
  ctx.setAttr('strokeStyle', style)
  ctx.setAttr('lineWidth', (shape.getAttr('redactLine') as number | undefined) ?? 1)
  ctx.setAttr('lineCap', 'round')
  ctx.setAttr('lineJoin', 'round')
  ctx.stroke()
}

function strokeInBox(ctx: Konva.Context, shape: Konva.Shape) {
  traceRedactStroke(ctx, shape, shape.getAttr('redactInk') as string)
}

function strokeInBoxHit(ctx: Konva.Context, shape: Konva.Shape) {
  traceRedactStroke(ctx, shape, shape.colorKey)
}

/** How far a freehand stroke reaches, corner to corner of its bounds. */
function strokeExtent(pts: number[]): number {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (let i = 0; i + 1 < pts.length; i += 2) {
    minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i])
    minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1])
  }
  return Math.hypot(maxX - minX, maxY - minY)
}

/** The box (stroke bounds plus half its width) and fractional path of a freehand redaction. */
function redactStrokeBox(pts: number[], width: number) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (let i = 0; i + 1 < pts.length; i += 2) {
    minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i])
    minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1])
  }
  const x = minX - width / 2
  const y = minY - width / 2
  const w = maxX - minX + width
  const h = maxY - minY + width
  const points: number[] = []
  for (let i = 0; i + 1 < pts.length; i += 2) points.push((pts[i] - x) / w, (pts[i + 1] - y) / h)
  return { x, y, width: w, height: h, shape: 'stroke' as const, points, strokeWidth: width }
}

/** A tapped freehand redaction: a short level stroke centred on the tap, kept on the page. */
function tapRedactStroke(x: number, y: number, pageW: number): number[] {
  const half = Math.min(pageW * 0.12, 60)
  const cx = Math.min(Math.max(x, half), Math.max(pageW - half, half))
  return [cx - half, y, cx + half, y]
}

function fitPlacement(
  w: number,
  h: number,
  pageW: number,
  pageH: number
): { width: number; height: number } {
  const k = Math.min(
    1,
    w > 0 ? (pageW * MAX_PLACEMENT_FRACTION) / w : 1,
    h > 0 ? (pageH * MAX_PLACEMENT_FRACTION) / h : 1
  )
  return { width: w * k, height: h * k }
}

// Where a Konva node sits when it is faithfully showing the model's position —
// the inverse of nodeMovePatch. Used to put a node back after a drag is
// cancelled (a pinch starting mid-drag), so the shape returns to where the user
// left it instead of committing a move they never meant to make.
function nodeHomePosition(a: Annotation): { x: number; y: number } {
  // A pen stroke carries its position in `points`, so its node sits at origin.
  if (a.type === 'draw') return { x: 0, y: 0 }
  // Konva Ellipse is positioned by its centre; we store the top-left bbox.
  if (a.type === 'ellipse') return { x: a.x + a.width / 2, y: a.y + a.height / 2 }
  return { x: a.x, y: a.y }
}

// Highlighter strokes are free-draw lines that carry an opacity (pencil
// strokes leave it undefined). They are intentionally left out of marquee
// multi-select — the user can still grab them individually.
function isHighlighter(a: Annotation): boolean {
  return a.type === 'draw' && a.opacity !== undefined
}

// A straight line drawn with the line tool: a two-point free-draw stroke tagged
// with shape === 'line'. These get endpoint grabbers + a contextual panel. Kept
// as a plain boolean (not a type predicate) so negating it doesn't narrow a
// DrawAnnotation down to `never` at the call sites.
function isLine(a: Annotation): boolean {
  return a.type === 'draw' && a.shape === 'line' && a.points.length >= 4
}

// The colour shortcut carried by the contextual pills (James, 2026-09-05: "The
// stroke popup also should show a couple of colours with it e.g. black, white,
// colour wheel — doesn't have to be the full set that shows in the colour
// popup"). Two swatches and a wheel, not the toolbar's nine: the pill floats
// against the annotation itself and has to stay small enough not to cover it,
// and the full palette is one tap away in the toolbar for anyone who wants it.
//
// `setColor` is the store's own action, which repaints the SELECTED annotation
// and sets the default for the next one in a single history step — so the pill
// needs no update() of its own, and works the same as the toolbar swatches.
const PILL_COLORS: { hex: string; name: 'annotate.color.black' | 'annotate.color.white' }[] = [
  { hex: '#000000', name: 'annotate.color.black' },
  { hex: '#ffffff', name: 'annotate.color.white' }
]

function ColorCluster({
  color,
  setColor,
  swatches
}: {
  color: string
  setColor: (c: string) => void
  // In place of black / white: a sticky note offers the highlighter's two
  // colour shortcuts (black would make a grey card), named by their hex.
  swatches?: string[]
}) {
  const t = useT()
  const shown = swatches ? swatches.map((hex) => ({ hex, label: hex.toUpperCase() })) : PILL_COLORS.map((c) => ({ hex: c.hex, label: t(c.name) }))
  // The wheel shows as "chosen" whenever the colour in play is not one of the
  // two swatches, so the cluster always says which of the three is live.
  const isCustom = !shown.some((c) => c.hex === color)
  return (
    <>
      {shown.map((c) => (
        <button
          key={c.hex}
          type="button"
          title={c.label}
          aria-label={c.label}
          // For tests: the toolbar's swatches carry the same names.
          data-pill-swatch=""
          // The text pill is rendered while a text box may be being edited, so
          // the same "don't blur the editor" guard the style buttons use.
          onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
          onClick={(e) => { e.stopPropagation(); setColor(c.hex) }}
          className={`w-6 h-6 rounded-full border-2 flex-shrink-0 transition-transform ${
            color === c.hex ? 'border-orange-600 scale-110' : 'border-slate-300 hover:scale-105'
          }`}
          style={{ backgroundColor: c.hex }}
        />
      ))}
      <label
        title={t('annotate.color.more')}
        onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
        onClick={(e) => e.stopPropagation()}
        className={`w-6 h-6 rounded-full cursor-pointer border-2 flex-shrink-0 overflow-hidden transition-transform ${
          isCustom ? 'border-orange-600 scale-110' : 'border-slate-300 hover:scale-105'
        }`}
        style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
      >
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="sr-only"
        />
      </label>
    </>
  )
}

// True if the click landed on one of our line endpoint grabbers, so the Stage
// pointerdown handler can leave the grabber's own drag gesture alone (same idea
// as isTransformerTarget).
function isLineAnchorTarget(target: Konva.Node | null): boolean {
  let node: Konva.Node | null = target
  while (node) {
    if (node.name() === 'lineAnchor') return true
    node = node.getParent()
  }
  return false
}

// Constrain a line's end point to the nearest 45° axis (horizontal, vertical
// or diagonal) while keeping its length. Used to draw "rigid" lines when the
// line-snap option is on or Shift is held.
function snapLineEnd(x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  if (dist === 0) return { x: x2, y: y2 }
  const step = Math.PI / 4
  const angle = Math.round(Math.atan2(dy, dx) / step) * step
  return { x: x1 + Math.cos(angle) * dist, y: y1 + Math.sin(angle) * dist }
}

function rectsIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

interface Props {
  pageIndex: number
  width: number
  height: number
  scale: number
}

function isResizable(a: Annotation): boolean {
  // Locked signature-request boxes (re-detected from an exported PDF) can't be
  // resized — their outline is baked into the page.
  if (a.type === 'sigfield') return !a.locked
  // A folded note is an icon: there's no card to resize until it's opened.
  if (a.type === 'text' && a.noteFolded) return false
  return (
    a.type === 'image' ||
    a.type === 'rect' ||
    a.type === 'ellipse' ||
    a.type === 'redact' ||
    a.type === 'text' ||
    a.type === 'tick' ||
    a.type === 'cross'
  )
}

// Text gets side handles as well as corners: the corners scale the font (kept
// proportional), the sides set the width the text wraps to. Everything else
// resizes from its corners only.
function anchorsFor(a: Annotation | null): string[] {
  const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
  return a?.type === 'text' ? [...corners, 'middle-left', 'middle-right'] : corners
}

function isTransformable(a: Annotation): boolean {
  // Everything except free-draw works well with Konva's Transformer.
  return a.type !== 'draw'
}

// Cursor-following preview of the active signature shown while the signature
// tool is armed. Rendered at full opacity so it reads as the signature itself
// following the mouse, ready to be dropped on click. Non-interactive so it
// never swallows pointer events from the underlying Stage.
function SignatureGhost({
  src,
  x,
  y,
  width,
  height
}: {
  src: string
  x: number
  y: number
  width: number
  height: number
}) {
  const img = useImage(src)
  if (!img) return null
  return (
    <KonvaImage
      listening={false}
      image={img}
      x={x}
      y={y}
      width={width}
      height={height}
    />
  )
}

// The picture twin of SignatureGhost — a QR code or an uploaded image
// following the cursor while the image tool is armed.
//
// It sizes itself rather than being told, because a signature knows its own
// dimensions (the pad measured them) and an armed picture does not: all the
// layer holds is a `src`. So the fit runs in here, off the loaded image's
// natural size, using the same numbers as the drop in `onPointerDown` — what
// you see under the cursor is what lands.
function ImageGhost({
  src,
  x,
  y,
  scale,
  pageW,
  pageH
}: {
  src: string
  x: number
  y: number
  scale: number
  pageW: number
  pageH: number
}) {
  const img = useImage(src)
  if (!img) return null
  const ratio = img.naturalHeight / img.naturalWidth
  const fit = fitPlacement(200 / scale, (200 / scale) * ratio, pageW, pageH)
  return (
    <KonvaImage
      listening={false}
      image={img}
      x={x - fit.width / 2}
      y={y - fit.height / 2}
      width={fit.width}
      height={fit.height}
    />
  )
}

function SignatureImage({
  a,
  shapeRef,
  draggable,
  onClick,
  onDblClick,
  onDragStart,
  onDragMove,
  onDragEnd,
  onTransformEnd
}: {
  a: ImageAnnotation
  shapeRef: (n: Konva.Node | null) => void
  draggable: boolean
  onClick: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  onDblClick: () => void
  onDragStart: () => void
  onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => void
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void
  onTransformEnd: (e: Konva.KonvaEventObject<Event>) => void
}) {
  const img = useImage(a.src)
  if (!img) return null
  // Optional border (owner ask, 2026-09-04). Konva.Image is a Shape, so it
  // strokes its own width x height box — no wrapping Group, which matters
  // because the Transformer attaches to this node by ref and a Group would
  // change what "the selected thing" is for every existing drag/resize path.
  //
  // ⚠️ `strokeScaleEnabled={false}` is deliberate. Resizing a Konva node
  // applies a SCALE rather than changing width/height, so a scaled stroke means
  // a picture dragged wide shows a border thicker on two sides than the other
  // two — and it would then bake that way, because the export writes one
  // border width. Off, the on-screen stroke matches what pdf-lib draws.
  const border = a.border
  return (
    <KonvaImage
      ref={shapeRef}
      id={a.id}
      image={img}
      x={a.x}
      y={a.y}
      rotation={a.rotation ?? 0}
      width={a.width}
      height={a.height}
      stroke={border && border.width > 0 ? border.color : undefined}
      strokeWidth={border && border.width > 0 ? border.width : 0}
      strokeScaleEnabled={false}
      dash={border && border.style === 'dashed'
        ? [border.width * 3, border.width * 2]
        : undefined}
      draggable={draggable}
      onClick={onClick}
      onTap={onClick}
      onDblClick={onDblClick}
      onDblTap={onDblClick}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onTransformEnd={onTransformEnd}
    />
  )
}

// Contain a source image (natural size srcW×srcH) inside a box, leaving a small
// margin, and return the offset + size of the fitted image within the box.
function containRect(
  boxW: number,
  boxH: number,
  srcW: number,
  srcH: number,
  marginFrac = 0.08
): { x: number; y: number; width: number; height: number } {
  const availW = Math.max(1, boxW * (1 - marginFrac * 2))
  const availH = Math.max(1, boxH * (1 - marginFrac * 2))
  const ratio = srcW > 0 && srcH > 0 ? srcW / srcH : 1
  let w = availW
  let h = w / ratio
  if (h > availH) {
    h = availH
    w = h * ratio
  }
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, width: w, height: h }
}

// Read the editable signature payload from a placed signature (a dropped
// library signature / stamp / image, or a signed request box), if any.
function sigDataOf(a: Annotation): SignatureData | null {
  if (a.type === 'image') return a.sig ?? null
  if (a.type === 'sigfield') return a.signed?.data ?? null
  return null
}

// The editable payload for an image, synthesising one on first edit for images
// placed before this existed (or plain imported pictures / stamps): the current
// rendered image becomes the untouched "ink" and labels compose on top of it.
function ensureImageSigData(a: ImageAnnotation): SignatureData {
  return (
    a.sig ?? {
      ink: a.src,
      inkWidth: a.width,
      inkHeight: a.height,
      showName: false,
      showDate: false,
      align: DEFAULT_SIG_ALIGN,
      labelScale: DEFAULT_LABEL_SCALE,
      color: SIGNATURE_INK
    }
  )
}

// Whether an annotation is a signature that can be double-tapped to edit its
// name/date options: any placed image (drawn signature, stamp or picture) or a
// request box that's been signed in-app (has re-editable data).
function isEditableSignature(a: Annotation | undefined): boolean {
  if (!a) return false
  if (a.type === 'image') return true
  if (a.type === 'sigfield') return !!a.signed?.data
  return false
}

// A "Request signature" box. Unsigned it's a dashed placeholder, with the
// "Please sign here" label above it and the Name: / Date: fields under it when
// the sender asked for them (lib/sigFieldLayout — the export draws the same);
// signed it shows the baked signature image contained inside the box. The whole box is clickable —
// the click handler on the group opens the pad to sign it.
// The label and Name: / Date: words: dark ink, not the box's orange — they
// stay on the page after it is signed, so they should read as the document's.
const SIG_EXTRAS_INK = '#334155'
const SIG_FIELD_BORDER = '#94a3b8'

function SigField({
  a,
  scale,
  common,
  armed,
  onDblClick,
  extrasRef,
  onLiveGeometry
}: {
  a: SignatureFieldAnnotation
  scale: number
  // The shared shape props (id, draggable, event handlers, ref) spread onto the
  // group so it selects / drags / transforms like every other annotation.
  common: React.ComponentProps<typeof Group>
  // Selected but not yet "armed to sign" — show the "Click again to sign" hint
  // (the first click selects so the box can be dragged/placed; the second signs).
  armed: boolean
  // Double-tap a signed box to edit its name/date options (never redraws ink).
  onDblClick: () => void
  // The label and Name: / Date: rows are a SIBLING of the box's group, not a
  // child: inside it they made the selection frame and its resize handles wrap
  // them too. So the parent moves them along with the box mid-gesture
  // (syncSigExtras) and needs their node.
  extrasRef: (node: Konva.Group | null) => void
  onLiveGeometry: (node: Konva.Node) => void
}) {
  const t = useT()
  const img = useImage(a.signed?.src ?? '')
  const captionRef = useRef<Konva.Text>(null)
  const hintRef = useRef<Konva.Group>(null)
  const stroke = 1.5 / scale
  const radius = 4 / scale
  const parts: string[] = []
  if (a.requireName) parts.push(t('annotate.sigfield.name'))
  if (a.requireDate) parts.push(t('annotate.sigfield.date'))
  if (a.requireLive) parts.push(t('annotate.sigfield.live'))
  const caption = [t('annotate.sigfield.sign_here'), ...parts].join(' • ')
  // Fixed, small caption size — deliberately NOT derived from the box height, so
  // resizing the box never rescales (and blurs) the text. Clamped down only so
  // it can't dwarf a very small box.
  const fs = Math.min(12 / scale, a.height * 0.5, a.width * 0.14)
  // Inset the caption from the box's top-left corner.
  const pad = Math.min(8 / scale, a.height * 0.12, a.width * 0.06)
  const fit = a.signed ? containRect(a.width, a.height, a.signed.width, a.signed.height) : null
  // Locked boxes come from an exported PDF whose outline is already baked into
  // the page, so the overlay is just an invisible click-to-sign hit area — no
  // border/caption to avoid doubling up on the baked one. Unlocked boxes are
  // live editing overlays and draw the dashed box + caption themselves.
  const locked = !!a.locked
  // ...except a box read from ANOTHER app's signature field: its appearance is
  // usually blank, so with nothing drawn here there would be nothing to see
  // or tap. It draws the dashed box and caption itself, locked or not.
  const decorated = !a.signed && (!locked || a.fieldLook === 'other')
  // The old in-box caption is now only for another app's field, as a cue that
  // never reaches the file. A box made here shows what it will export: the
  // outline, plus the label and fields the sender chose.
  const inBoxCaption = decorated && locked
  const extras = !a.signed && !locked
  const nameText = t('lib.sig_field_name')
  const dateText = t('lib.sig_field_date')
  // Laid out on the PAGE (whether there is room above depends on where the box
  // is), then drawn relative to the box's corner, where this group sits.
  const layout = extras
    ? sigFieldLayout(
        { x: a.x, y: a.y, width: a.width, height: a.height },
        {
          label: !!a.label,
          details: !!a.details,
          labelColumn: sigLabelColumn([nameText, dateText].map((s) => estimateTextWidth(s, SIG_DETAIL_SIZE)))
        }
      )
    : null

  // The Transformer scales the whole group live while resizing, which would
  // stretch/blur the caption AND the "Click again to sign" hint. Counter-scale
  // both each frame so they hold a constant on-screen size; onTransformEnd
  // resets the group scale to 1 and clears these inverses so the committed
  // render is crisp. The caption is anchored top-left, the hint at the box
  // centre — both counter-scale around their own origin, so a centre-anchored
  // hint stays pinned to the (live-scaling) box centre.
  function onTransform(e: Konva.KonvaEventObject<Event>) {
    const node = e.target
    const sx = node.scaleX() || 1
    const sy = node.scaleY() || 1
    const inv = { x: 1 / sx, y: 1 / sy }
    captionRef.current?.scale(inv)
    hintRef.current?.scale(inv)
    onLiveGeometry(node)
    node.getLayer()?.batchDraw()
  }

  // "Click again to sign" hint pill, centred in the box (screen-constant size).
  // The Group sits at the box centre and its children are offset around (0,0),
  // so counter-scaling it during a resize keeps the pill centred and unstretched.
  const hintFs = 12 / scale
  const hintText = t('annotate.sigfield.click_again')
  const hintW = hintText.length * hintFs * 0.52
  const hintH = hintFs * 1.7
  const hintPad = 7 / scale

  return (
    <>
    <Group
      {...common}
      x={a.x}
      y={a.y}
      draggable={!!common.draggable && !locked}
      onDblClick={onDblClick}
      onDblTap={onDblClick}
      onTransform={onTransform}
      onTransformEnd={(e) => {
        captionRef.current?.scale({ x: 1, y: 1 })
        hintRef.current?.scale({ x: 1, y: 1 })
        common.onTransformEnd?.(e)
      }}
    >
      {/* Backing rect — the pointer hit area. A faint fill keeps the whole box
          clickable; the border/caption only render for live (unlocked) boxes. */}
      <Rect
        width={a.width}
        height={a.height}
        cornerRadius={radius}
        // A signed box that came from a flattened/exported PDF (locked) has the
        // "Sign here • Name • Date" caption baked into the page beneath it —
        // paint the box opaque white so the signature replaces it cleanly.
        fill={decorated ? 'rgba(234,88,12,0.06)' : (a.signed && locked ? '#ffffff' : 'rgba(255,255,255,0.01)')}
        stroke={decorated ? '#ea580c' : undefined}
        strokeWidth={decorated ? stroke : 0}
        dash={decorated ? [6 / scale, 4 / scale] : undefined}
      />
      {a.signed && img && fit ? (
        <KonvaImage
          listening={false}
          image={img}
          x={fit.x}
          y={fit.y}
          width={fit.width}
          height={fit.height}
        />
      ) : inBoxCaption ? (
        <Text
          ref={captionRef}
          listening={false}
          x={pad}
          y={pad}
          text={caption}
          align="left"
          verticalAlign="top"
          wrap="none"
          fontStyle="bold"
          fontSize={fs}
          fill="#c2410c"
          fontFamily={FONT_STACK.sans}
        />
      ) : null}
      {armed && !a.signed && (
        <Group ref={hintRef} listening={false} x={a.width / 2} y={a.height / 2}>
          <Rect
            x={-hintW / 2 - hintPad}
            y={-hintH / 2 - hintPad / 2}
            width={hintW + hintPad * 2}
            height={hintH + hintPad}
            cornerRadius={(hintH + hintPad) / 2}
            fill="#ea580c"
            shadowColor="#000000"
            shadowOpacity={0.25}
            shadowBlur={6 / scale}
            shadowOffsetY={1 / scale}
          />
          <Text
            x={-hintW / 2}
            y={-hintH / 2}
            width={hintW}
            height={hintH}
            text={hintText}
            align="center"
            verticalAlign="middle"
            wrap="none"
            fontStyle="bold"
            fontSize={hintFs}
            fill="#ffffff"
            fontFamily={FONT_STACK.sans}
          />
        </Group>
      )}
    </Group>
    {layout && (layout.label || layout.rows.length > 0) && (
      // At the box's corner; the rows ride its bottom edge ("sig-details"),
      // which syncSigExtras moves during a resize.
      <Group ref={extrasRef} listening={false} x={a.x} y={a.y}>
        {layout.label && (
          <Text
            x={layout.label.x - a.x}
            y={layout.label.y - a.y}
            text={t('lib.please_sign_here')}
            wrap="none"
            fontSize={SIG_LABEL_SIZE}
            fill={SIG_EXTRAS_INK}
            fontFamily={FONT_STACK.sans}
          />
        )}
        <Group name="sig-details" y={a.height}>
          {layout.rows.map((r) => (
            <Fragment key={r.key}>
              <Text
                x={r.textX - a.x}
                y={r.textY - a.y - a.height}
                text={r.key === 'name' ? nameText : dateText}
                wrap="none"
                fontSize={SIG_DETAIL_SIZE}
                fill={SIG_EXTRAS_INK}
                fontFamily={FONT_STACK.sans}
              />
              <Rect
                x={r.field.x - a.x}
                y={r.field.y - a.y - a.height}
                width={r.field.width}
                height={r.field.height}
                stroke={SIG_FIELD_BORDER}
                strokeWidth={1}
              />
            </Fragment>
          ))}
        </Group>
      </Group>
    )}
    </>
  )
}


// Set the first time a stylus (pointerType "pen": Apple Pencil, an Android
// stylus) touches any page, for the rest of the session. From then on a finger
// or palm can't draw with the pen or highlighter (see onPointerDown).
let penSeen = false

// With a pen in the hand, a finger is free to move the page (James,
// 2026-11-27, iPad "done properly": draw with the Pencil while a finger
// scrolls and zooms, as Notes and Freeform do). So once a pen has been seen,
// the freehand tools stop reserving every touch (`touch-action: none`) and go
// back to panning, and the pen's own touches are kept from scrolling one at a
// time: WebKit applies `touch-action` to the Pencil like any other touch, and
// what tells them apart is `Touch.touchType === 'stylus'`, which a native
// touchstart can cancel (see the listener in the component).
//
// ⚠️ Not verifiable off a real iPad with a Pencil: a browser has no stylus
// touches. If the Pencil is ever found scrolling the page instead of drawing,
// turn this off and the tools reserve the gesture again, as before.
//
// ⚠️ Only where a touch says what made it (`Touch.touchType`: WebKit on an
// iPad or iPhone). Everywhere else a pen's drag would simply scroll the page
// once the tools stopped reserving the gesture — a Windows pen in Chrome, an
// Android stylus — so there the tools keep it, as they always have.
const PENCIL_FINGER_SCROLL = typeof Touch !== 'undefined' && 'touchType' in Touch.prototype
const penListeners = new Set<() => void>()
function notePenSeen() {
  if (penSeen) return
  penSeen = true
  for (const l of penListeners) l()
}
function subscribePen(l: () => void) {
  penListeners.add(l)
  return () => {
    penListeners.delete(l)
  }
}
const isStylusTouch = (t: Touch) => (t as Touch & { touchType?: string }).touchType === 'stylus'

// Every page's size at scale 1, once per document — "Put on every page" needs
// them all to place the copies, and its button needs them to know whether the
// selected mark is already on every page (James, 2026-10-19). Keyed on the
// document, and on its page count, since pages can be added and taken away.
const pageSizesCache = new WeakMap<PDFDocumentProxy, { pages: number; sizes: Promise<PageSize[]> }>()
function pageSizesOf(doc: PDFDocumentProxy): Promise<PageSize[]> {
  const hit = pageSizesCache.get(doc)
  if (hit && hit.pages === doc.numPages) return hit.sizes
  const sizes = Promise.all(
    Array.from({ length: doc.numPages }, (_, i) =>
      doc.getPage(i + 1).then((p) => {
        const v = p.getViewport({ scale: 1 })
        return { w: v.width, h: v.height }
      })
    )
  )
  pageSizesCache.set(doc, { pages: doc.numPages, sizes })
  return sizes
}

export default function AnnotationLayer({ pageIndex, width, height, scale }: Props) {
  const t = useT()
  const tool = useAnnotationStore((s) => s.tool)
  const color = useAnnotationStore((s) => s.color)
  const strokeWidth = useAnnotationStore((s) => s.strokeWidth)
  const highlightWidth = useAnnotationStore((s) => s.highlightWidth)
  const redactWidth = useAnnotationStore((s) => s.redactWidth)
  const redactStroke = useAnnotationStore((s) => s.redactStroke)
  // Black out drawn like the highlighter (the phone's Mark up sheet).
  const redactFreehand = tool === 'redact' && redactStroke
  const toolSheetOpen = useAnnotationStore((s) => s.toolSheetOpen)
  const setHighlightWidth = useAnnotationStore((s) => s.setHighlightWidth)
  const stayOnTool = useToolPrefs((s) => s.stayOnTool)
  const highlightColours = useToolPrefs((s) => s.highlightColours)
  const lineSnap = useAnnotationStore((s) => s.lineSnap)
  const fontSize = useAnnotationStore((s) => s.fontSize)
  const fontFamily = useAnnotationStore((s) => s.fontFamily)
  const allAnnotations = useAnnotationStore((s) => s.annotations)
  const selectedId = useAnnotationStore((s) => s.selectedId)
  const selectedIds = useAnnotationStore((s) => s.selectedIds)
  const add = useAnnotationStore((s) => s.add)
  const update = useAnnotationStore((s) => s.update)
  const addMany = useAnnotationStore((s) => s.addMany)
  const quietUpdateMany = useAnnotationStore((s) => s.quietUpdateMany)
  const updateMany = useAnnotationStore((s) => s.updateMany)
  const remove = useAnnotationStore((s) => s.remove)
  const replace = useAnnotationStore((s) => s.replace)
  const removeMany = useAnnotationStore((s) => s.removeMany)
  const setSelected = useAnnotationStore((s) => s.setSelected)
  const setSelectedIds = useAnnotationStore((s) => s.setSelectedIds)
  const toggleSelected = useAnnotationStore((s) => s.toggleSelected)
  const setTool = useAnnotationStore((s) => s.setTool)
  const setLineSnap = useAnnotationStore((s) => s.setLineSnap)
  const setStrokeWidth = useAnnotationStore((s) => s.setStrokeWidth)
  const setColor = useAnnotationStore((s) => s.setColor)
  const setDefaultFontSize = useAnnotationStore((s) => s.setDefaultFontSize)
  // Armed picture — an upload or a generated QR — read reactively rather than
  // off `getState()` like the drop does, because the ghost has to re-render as
  // soon as one is armed, not on the click that places it.
  const uploadedImageSrc = useAnnotationStore((s) => s.uploadedImageSrc)

  // Width a text box is being dragged to, while a side handle is down. Held
  // here rather than in the store so a drag doesn't leave a hundred undo steps
  // behind it; the real wrapWidth is written once, on transformend.
  const [liveWrap, setLiveWrap] = useState<{ id: string; width: number } | null>(null)
  // The words of the sticky note being typed on, as typed — see TextEditor's
  // onDraft. Cleared when the editor closes.
  const [noteDraft, setNoteDraft] = useState<{ id: string; runs: TextRun[] } | null>(null)
  // Which Transformer handle is being dragged, latched during the gesture. The
  // Transformer clears its own active anchor as part of finishing, and the
  // scales alone can't tell a side handle from a corner dragged dead flat.
  const activeAnchorRef = useRef('')

  // Two fingers are down on the viewer for a pinch-zoom (see PdfViewer). While
  // this is true the layer starts nothing and finishes nothing — the gesture
  // belongs entirely to the zoom.
  const pinching = usePdfStore((s) => s.pinching)

  // Konva sizes its scene canvas at `devicePixelRatio` by default, and it is
  // the size of the whole page: at 400% on a 3× phone screen that is half a
  // gigabyte of backing store PER PAGE, which is what used to kill the web view
  // mid-pinch. The page's share of the render budget decides how much of that
  // it can afford — the same call `PdfPage` makes for the bitmap underneath, so
  // the two stay in step — and `maxZoomForDocument` stops the zoom before even
  // a CSS-resolution stage would blow the budget.
  //
  // ⚠️ Konva has no `pixelRatio` prop on either Stage or Layer; the scene
  // canvas has to be told imperatively. (Its hit canvas is fixed at 1 and is
  // counted in the budget as such.)
  const stageRef = useRef<Konva.Stage>(null)
  const numPages = usePdfStore((s) => s.numPages)
  // What "Put on every page" just did, said for a moment beside its button.
  const [everyPageSaid, setEveryPageSaid] = useState<{ id: string; text: string } | null>(null)
  // The highlight pill's Size slider, folded behind a button until asked for,
  // so a small highlight's pill is no wider than its colours (James,
  // 2026-10-22: "the pop-up toolbar for a small highlight annotation is
  // huge"). Folds again when another mark is selected.
  const [hlSizeOpen, setHlSizeOpen] = useState(false)
  useEffect(() => setHlSizeOpen(false), [selectedId])
  const pdfDoc = usePdfStore((s) => s.doc)
  const [pageSizes, setPageSizes] = useState<PageSize[] | null>(null)
  useEffect(() => {
    if (!pdfDoc) return
    let live = true
    void pageSizesOf(pdfDoc).then((sizes) => { if (live) setPageSizes(sizes) })
    return () => { live = false }
  }, [pdfDoc, numPages])
  // ⚠️ `budgetedPageCount`, NOT `numPages` — the same divisor `PdfPage` uses
  // for the bitmap underneath. This stage only exists for the band of pages
  // around the reader, so sharing the allowance with the whole document drew
  // every annotation on a long PDF at 1× over a 2× page: crisp text, blurry
  // ink on top of it. See `renderBudget`.
  const pixelRatio = layerPixelRatio(width, height, pagePixelBudget(budgetedPageCount(numPages)))
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    for (const layer of stage.getLayers()) {
      const canvas = layer.getCanvas()
      if (canvas.getPixelRatio() === pixelRatio) continue
      // setPixelRatio re-sizes (and so clears) the backing store, hence the redraw.
      canvas.setPixelRatio(pixelRatio)
      layer.batchDraw()
    }
  }, [pixelRatio, width, height])

  const activeSignature = useSignatureStore((s) => {
    const id = s.activeId
    return id ? s.signatures.find((x) => x.id === id) ?? null : null
  })
  // Name/date pieces awaiting click-placement after a "separate" signature.
  const pendingExtras = useSignatureStore((s) => s.pendingExtras)

  const annotations = allAnnotations.filter((a) => a.pageIndex === pageIndex)

  const drawingRef = useRef(false)
  // The box/circle a Redact-tool gesture began on, if any — redacted on
  // pointerup only if the gesture stayed a tap. See onPointerDown.
  const redactTapTargetRef = useRef<string | null>(null)
  const activePointerIds = useRef(new Set<number>())
  // Set by cancelGesture; makes the dragend handlers discard the move instead
  // of writing it to the store. Cleared when a fresh gesture legitimately
  // starts (a new pointerdown or dragstart) or when the cancelled drag ends.
  const gestureCancelled = useRef(false)
  // ⚠️ WHAT A FINGER'S PRESS CHANGED, SO A PINCH CAN PUT IT BACK (James,
  // 2026-10-19, "see how it jumps on zoom"). A press selects the mark under it
  // straight away (so it can be dragged at once), and a press on bare page in
  // Select deselects. When that press turns out to be the first finger of a
  // pinch, the change stood: on the phone the Mark up sheet grew to show the
  // mark's colour and width (or shrank, deselecting), the document above it
  // got shorter and the pages slid up 33px just as the pinch began, and the
  // mark was left selected afterwards. The selection and tool as they were
  // before this press, while it is the only finger down; `undoPress` restores
  // them, and `pressBecamePinch` keeps the lifting finger's tap from
  // selecting the mark all over again.
  const pressBefore = useRef<{ ids: string[]; tool: Tool } | null>(null)
  const pressBecamePinch = useRef(false)
  function undoPress() {
    const before = pressBefore.current
    pressBefore.current = null
    pressBecamePinch.current = true
    if (!before) return
    const st = useAnnotationStore.getState()
    if (st.tool !== before.tool) setTool(before.tool)
    const now = useAnnotationStore.getState().selectedIds
    if (now.length !== before.ids.length || now.some((id, i) => id !== before.ids[i])) setSelectedIds(before.ids)
  }
  // A placement that is waiting to find out whether this gesture is a tap or a
  // swipe. The one-shot tools (text/tick/cross/signature/image) used to commit
  // on pointerDOWN, so on a phone the box landed the instant a finger touched
  // the page — picking Text and then scrolling left a stray empty text box
  // behind. Now the position is remembered here and only committed if the
  // finger lifts without travelling (see TAP_SLOP_PX).
  //
  // Screen coordinates, not stage coordinates: the slop must mean the same
  // number of physical pixels at every zoom level.
  const pendingTapRef = useRef<
    { x: number; y: number; clientX: number; clientY: number } | null
  >(null)
  const [currentLine, setCurrentLine] = useState<number[] | null>(null)
  // ⚠️ A FREEHAND STROKE (draw / highlight) DOES NOT GO THROUGH THAT STATE
  // POINT BY POINT. It used to: every pointermove did
  // `setCurrentLine([...prev, x, y])`, copying the whole stroke and
  // re-rendering this entire component — every annotation on the page — once
  // per event. An Apple Pencil sends 120–240 of those a second, so a long
  // stroke cost O(n²) copies and fell visibly behind the nib.
  //
  // Now the points accumulate in this ref, the live <Line> node is handed them
  // directly at most once per animation frame (`strokeFrame`), and React hears
  // about the stroke twice: once to mount the live line on pointerdown, once to
  // remove it on pointerup, when the ref's points are committed. The stored
  // annotation is exactly what it was — the same raw points; the smoothing is
  // the line's `tension`, applied at draw time, as before.
  //
  // For the two-point tools (line/rect/ellipse/redact/sigfield) the ref simply
  // mirrors the state, so pointerup reads one place whatever the tool.
  const currentLineRef = useRef<number[] | null>(null)
  const liveStrokeRef = useRef<Konva.Line>(null)
  const strokeFrame = useRef(0)
  function setLine(points: number[] | null) {
    currentLineRef.current = points
    if (strokeFrame.current) {
      cancelAnimationFrame(strokeFrame.current)
      strokeFrame.current = 0
    }
    // A copy for the state, so onPointerMove's in-place appends never mutate what
    // React (and the live line's original `points` prop) is holding.
    setCurrentLine(points && points.slice())
  }
  // An unmount mid-stroke (the page scrolling out of the band) must not leave
  // a frame queued against a node that no longer exists.
  useEffect(() => () => cancelAnimationFrame(strokeFrame.current), [])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  // The placed QR whose background is being re-rendered by the image pill's
  // Transparent toggle, so a second tap can't race the first render.
  const [qrBgBusyId, setQrBgBusyId] = useState<string | null>(null)
  // A signature-request box that's been selected (first click) and is now
  // "armed" — a second click on it opens the signing pad. The ref is the
  // synchronous source of truth for the click handler; the state drives the
  // "Click again to sign" overlay. Cleared whenever the selection moves away.
  const armedSigfieldRef = useRef<string | null>(null)
  const [armedSigfieldId, setArmedSigfieldId] = useState<string | null>(null)
  const armSigfield = (id: string | null) => {
    armedSigfieldRef.current = id
    setArmedSigfieldId(id)
  }
  // Disarm as soon as the selection leaves the armed box (clicked elsewhere,
  // deselected, or another shape selected) so the "Click again to sign" hint
  // never lingers on a box the user has moved on from.
  useEffect(() => {
    if (armedSigfieldRef.current && selectedId !== armedSigfieldRef.current) {
      armSigfield(null)
    }
  }, [selectedId])
  // Live override for the endpoint currently being dragged by a line grabber, so
  // the line follows the handle without committing a history step every frame.
  const [lineDrag, setLineDrag] = useState<{ id: string; index: 0 | 1; x: number; y: number } | null>(null)
  // Id of the rect/ellipse awaiting confirmation before it gets filled — drives
  // the "text is still readable, redact instead?" warning dialog.
  const [fillWarnId, setFillWarnId] = useState<string | null>(null)
  const [fillWarnDontShow, setFillWarnDontShow] = useState(false)
  // Rubber-band selection rectangle. Held in unscaled page coordinates and
  // rendered as a dashed box while dragging. Started immediately by a
  // mouse/pen drag; a FINGER has to press and hold first (see marqueeHoldRef).
  const marqueeRef = useRef<{
    startX: number
    startY: number
    curX: number
    curY: number
    moved: boolean
    /** Started by a finger's press-and-hold, so highlighter strokes count too (see onPointerUp). */
    touch?: boolean
  } | null>(null)
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  // A finger down on the page with the Select-area tool, waiting to find out
  // whether it is a swipe (scroll the document) or a press-and-hold (draw the
  // box). See MARQUEE_HOLD_MS and the touchmove listener below for why the
  // gesture has to be won this way rather than reserved up front.
  const marqueeHoldRef = useRef<{
    timer: ReturnType<typeof setTimeout>
    pointerId: number
    clientX: number
    clientY: number
  } | null>(null)
  // True once a hold has fired and this layer owns the finger. Read by the
  // native touchmove listener, which must answer synchronously.
  const marqueeTouchRef = useRef(false)
  // True once a hold has landed on a word and selected it: until the finger
  // lifts it drags the selection on, and the page doesn't scroll under it.
  const wordHoldRef = useRef(false)
  // Same fact as a render trigger: it draws the anchor marker that tells the
  // user the hold landed and the box is now following their finger.
  const [marqueeAnchor, setMarqueeAnchor] = useState<{ x: number; y: number } | null>(null)
  // A multi-selection being dragged: the mark the finger or mouse took
  // (`leader`), and whether its drop has been committed yet.
  //
  // ⚠️ KONVA MOVES THE OTHER MEMBERS, NOT US. Every member of a multi-selection
  // is attached to the Transformer, and Konva's Transformer proxies a drag: on
  // the leader's first dragmove it shifts every other attached node by the
  // same amount and `startDrag`s it, so they all follow the pointer. This
  // layer used to translate them by hand as well, and each member's own
  // dragstart reset the shared "last position" — so the deltas fed each other
  // and a group drag flung every mark to the same spot millions of points
  // off the page, on a mouse and a finger alike (found 2026-10-19, testing the
  // phone's multi-select). Now members only sync their own hints while they
  // move, and the first dragend commits the whole group in one undo step.
  const groupDrag = useRef<{ leader: string; done: boolean } | null>(null)
  // ⚠️ Dragging a shape ONTO ANOTHER PAGE (James, 2026-09-27: "was unable to
  // drag a signature placement from one page to another"). Every page is its
  // own Konva stage, so a dragged node can't leave its canvas: it vanished at
  // the page edge and, dropped on the next page, landed off the bottom of this
  // one. The drag now tracks the pointer in screen space; once the shape
  // crosses its page's edge a DOM copy of it floats over the document, and a
  // drop over another page moves it there (see onShapeDragEnd).
  const dragClient = useRef<{ x: number; y: number } | null>(null)
  const dragGhostSrc = useRef<{ id: string; src: string } | null>(null)
  const [dragGhost, setDragGhost] = useState<
    { src: string; left: number; top: number; width: number; height: number } | null
  >(null)
  // Sticky notes hanging over the page edge (James, 2026-10-18: "could we show
  // sticky notes over pages?"). The page's Stage is the page's size, so it cuts
  // a note off at the edge. The part outside is shown as a picture of the note
  // — Konva's own rendering, so it meets the rest seamlessly — clipped to
  // everything EXCEPT the page, and above the neighbouring pages. A press on
  // it starts an ordinary drag. On export, a note that hangs over is saved as
  // a folded note at the edge (lib/export `foldOverhangingNotes`).
  const [overhangs, setOverhangs] = useState<
    {
      id: string
      src: string
      // The picture: the note WITH its shadow (Konva's own, baked in).
      left: number
      top: number
      width: number
      height: number
      // The card itself, for the border and the handles.
      card: { left: number; top: number; width: number; height: number }
      square: boolean
    }[]
  >([])
  const overhangKey = useRef('')
  // Where a note being typed on is while it is dragged, so the words being
  // typed go with the card (James, 2026-10-18: the text entry "stays where it
  // was" when the note is moved). The store only hears of the move on drop.
  const [editDrag, setEditDrag] = useState<{ x: number; y: number } | null>(null)
  // A note being moved by the part that hangs past its page (grabOverhang),
  // while it moves: its stand-in handles stand down, as Konva's own do in a
  // drag. They are drawn from the last overhang worked out, so they stayed
  // put while the note went — left behind on the page (James, 2026-10-18).
  const [overhangMoving, setOverhangMoving] = useState<string | null>(null)
  // Snap to align (James, 2026-10-18: "add snap to align so that you can
  // easily align items e.g. your name and date … on the signature"). While one
  // mark is dragged, its left / centre / right and top / middle / bottom catch
  // the same lines of the other marks on the page (and the page's own centre)
  // when within SNAP_PX, and the lines it caught show as guides.
  const [guides, setGuides] = useState<{ v: number[]; h: number[] } | null>(null)
  // Pointer position used to render the ghost-signature preview that
  // follows the cursor while the signature tool is armed.
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null)
  // Id of the placed signature whose name/date options are open in the
  // double-tap editor. The editor only ever changes labels/styling — it
  // re-composes from the untouched ink, never the strokes.
  const [sigEditId, setSigEditId] = useState<string | null>(null)
  // Where that signature sat on screen when the editor opened — the modal
  // positions itself beside it (captured once, so the dialog doesn't chase the
  // signature as label edits change its size).
  const [sigEditAnchor, setSigEditAnchor] = useState<SigEditAnchor | null>(null)
  // Coarse pointer (touch) needs bigger Transformer anchors + a longer rotate
  // arm to be grabbable with a finger — the 9px desktop anchors are fiddly on
  // mobile. The handles themselves render on every device (the Transformer is
  // not viewport-gated); this only makes them finger-sized on touch.
  const coarsePointer = useCoarsePointer()

  // Abandon a half-finished separate-signature placement if the user switches
  // away from the signature tool before dropping every name/date piece.
  useEffect(() => {
    if (tool !== 'signature' && pendingExtras.length > 0) {
      useSignatureStore.getState().setPendingExtras([])
    }
  }, [tool, pendingExtras.length])

  const editingAnnotation = annotations.find(
    (a) => a.id === editingId && a.type === 'text'
  ) as TextAnnotation | undefined

  const trRef = useRef<Konva.Transformer>(null)
  const shapeRefs = useRef(new Map<string, Konva.Node>())
  // Imperative handle the rich-text editor publishes while mounted, so the
  // contextual pill can apply bold/italic/underline/link to the current text
  // selection (execCommand) instead of the whole annotation.
  const editorApiRef = useRef<{ format: (kind: 'bold' | 'italic' | 'underline' | 'link') => void } | null>(null)

  // Annotations on this page that are part of the current selection.
  const selectedOnPage = annotations.filter((a) => selectedIds.includes(a.id))
  const isMulti = selectedOnPage.length > 1

  // Escape lets go of the selection — one item or a whole group.
  //
  // Listened for only by a page that HOLDS part of the selection, so the
  // twenty-odd stages in the band aren't all answering every keypress. And not
  // while a text box on this page is being edited: there Escape belongs to the
  // editor, which ends the edit (see the rich-text editor's onKeyDown).
  //
  // ⚠️ `defaultPrevented` and the target check are both needed. The editor's
  // own Escape unmounts it, so by the time this window listener runs the focus
  // has already left it and `activeElement` alone would let the same keypress
  // end the edit AND drop the selection. Anything else that has already
  // claimed Escape (a dialog closing, a field reverting its draft) calls
  // preventDefault too, and one press should not do two things.
  const hasSelectionHere = selectedOnPage.length > 0
  useEffect(() => {
    if (!hasSelectionHere || editingId) return
    function isEditable(t: EventTarget | null): boolean {
      const el = t as HTMLElement | null
      if (!el || !el.tagName) return false
      const tag = el.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (isEditable(e.target) || isEditable(document.activeElement)) return
      setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasSelectionHere, editingId, setSelected])

  useEffect(() => {
    const tr = trRef.current
    if (!tr) return
    if (!editingId && selectedOnPage.length > 0) {
      // In a multi-selection every selected node (pen strokes included) joins
      // the Transformer so they move / resize / rotate as one group. A lone
      // free-draw stroke keeps its custom halo instead (see render below).
      const useTransformer = isMulti || isTransformable(selectedOnPage[0])
      if (useTransformer) {
        const nodes = selectedOnPage
          .map((a) => shapeRefs.current.get(a.id))
          .filter((n): n is Konva.Node => !!n)
        if (nodes.length > 0) {
          tr.nodes(nodes)
          tr.getLayer()?.batchDraw()
          return
        }
      }
    }
    tr.nodes([])
    tr.getLayer()?.batchDraw()
  }, [selectedIds, selectedOnPage, isMulti, annotations, editingId])

  function getPos(e: Konva.KonvaEventObject<PointerEvent>) {
    const p = e.target.getStage()!.getPointerPosition()!
    return { x: p.x / scale, y: p.y / scale }
  }

  // The page in the annotation store's own units (PDF points). `width`/`height`
  // are display pixels at the current zoom, so dividing out the scale gives a
  // zoom-independent page size to measure placements against.
  const pageW = width / scale
  const pageH = height / scale

  // Drop a Select-area hold that never became a box: the finger travelled (so
  // it was a swipe and the document is already scrolling under it), lifted, or
  // was taken away. Safe to call when there is no hold.
  function clearMarqueeHold() {
    if (marqueeHoldRef.current) clearTimeout(marqueeHoldRef.current.timer)
    marqueeHoldRef.current = null
    marqueeTouchRef.current = false
    setMarqueeAnchor(null)
  }

  // Start counting a finger's press-and-hold towards a selection box at page
  // point `p`. If it is still down and still within TAP_SLOP_PX when
  // MARQUEE_HOLD_MS is up, the box starts there and follows the finger.
  //
  // A hold that lands on the page's own text selects the word there instead,
  // the way a hold on a word does everywhere else on a phone (James,
  // 2026-10-20): Select text takes over with that word selected, a drag carries
  // the selection on, and TextCopyPill offers Copy and hands back to `tool`.
  // The page's text is fetched as the finger lands; if it is somehow not in by
  // the time the hold is up, the hold waits for it.
  function startMarqueeHold(evt: PointerEvent, p: { x: number; y: number }) {
    clearMarqueeHold()
    const { pointerId, clientX, clientY } = evt
    const doc = pdfDoc
    if (doc) void pageTextFor(doc, pageIndex)
    const fromTool = tool
    const fire = () => {
      if (marqueeHoldRef.current !== hold) return
      // Select area, picked on purpose, always draws its box.
      const over = doc && fromTool !== 'marquee' ? textUnder(doc, pageIndex, p.x, p.y) : false
      if (over === undefined) {
        void pageTextFor(doc!, pageIndex).then(fire)
        return
      }
      marqueeHoldRef.current = null
      if (over) {
        pendingTapRef.current = null
        wordHoldRef.current = true
        requestWordSelect(pageIndex, clientX, clientY, fromTool)
        setSelected(null)
        setTool('selecttext')
        return
      }
      marqueeTouchRef.current = true
      marqueeRef.current = { startX: p.x, startY: p.y, curX: p.x, curY: p.y, moved: false, touch: true }
      setMarquee({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
      setMarqueeAnchor({ x: p.x, y: p.y })
    }
    const hold = { pointerId, clientX, clientY, timer: setTimeout(fire, MARQUEE_HOLD_MS) }
    marqueeHoldRef.current = hold
  }

  // Abandon every gesture in flight on this page and put anything mid-drag back
  // where it started. A pinch is a zoom and only a zoom, so the drag / stroke /
  // rubber-band the first finger began is discarded rather than half-committed.
  // Also the right response to `pointercancel`, where the browser has taken the
  // pointer away from us and no pointerup is coming.
  function cancelGesture() {
    drawingRef.current = false
    pendingTapRef.current = null
    setLine(null)
    marqueeRef.current = null
    setMarquee(null)
    clearMarqueeHold()
    setLineDrag(null)
    // Every member fires its own dragend from stopDrag below; none may commit.
    if (groupDrag.current) groupDrag.current.done = true
    clearDragGhost()
    // Tell the dragend handlers (Konva fires them from stopDrag, and line
    // anchors fire theirs whenever the finger finally lifts) to drop the move.
    gestureCancelled.current = true
    const annos = useAnnotationStore.getState().annotations
    for (const [id, node] of shapeRefs.current) {
      if (!node.isDragging()) continue
      node.stopDrag()
      const ann = annos.find((a) => a.id === id)
      if (ann) restoreNodeHome(node, ann)
    }
    // Members of a group drag are dragging too (the Transformer started them,
    // see groupDrag), so the loop above has them; put back any selected node
    // it missed — one Konva had moved before its drag began.
    for (const id of useAnnotationStore.getState().selectedIds) {
      const node = shapeRefs.current.get(id)
      const ann = annos.find((a) => a.id === id)
      if (node && ann) restoreNodeHome(node, ann)
    }
    // A resize/rotate already under way is stopped where it stands rather than
    // reverted — Konva's Transformer has no undo for a partial transform, and
    // the alternative (letting it keep tracking finger one while the zoom
    // changes underneath) is the dual action we're here to prevent.
    trRef.current?.stopTransform()
    trRef.current?.forceUpdate()
    trRef.current?.getLayer()?.batchDraw()
    setDraggingId(null)
    setEditDrag(null)
    setGuides(null)
  }

  // A pinch can begin with its second finger on a different page (each page has
  // its own Stage and pointer bookkeeping), so react to the viewer's flag too
  // rather than relying on this layer seeing both fingers.
  useEffect(() => {
    if (pinching) {
      cancelGesture()
      undoPress()
    }
    // cancelGesture only touches refs + setState, so re-running solely on the
    // pinch edge is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinching])

  // Winning the swipe back once a Select-area hold has fired.
  //
  // `touch-action` is read once, when the finger lands, so it cannot be flipped
  // to 'none' at the moment the hold fires — by then the browser has already
  // decided this gesture is allowed to scroll. What it has NOT done is start
  // scrolling: the finger hasn't moved. A touchmove stays cancelable right up
  // until the scroll actually begins, so preventDefault on the first move after
  // the hold takes the gesture, and every move after it stays ours.
  //
  // It has to be a native, non-passive listener — React attaches its touch
  // handlers passively, so preventDefault from a JSX onTouchMove does nothing.
  //
  // ⚠️ A NON-cancelable move means the browser has already handed the gesture
  // to the scroller and we cannot have it back. Abandon the box rather than
  // draw one over a page that is sliding underneath it: the gesture then reads
  // as the scroll it became, which is what every other tool would have done.
  useEffect(() => {
    const container = stageRef.current?.container()
    if (!container) return
    function onTouchMove(e: TouchEvent) {
      if (!marqueeTouchRef.current && !wordHoldRef.current) return
      if (e.cancelable) e.preventDefault()
      else cancelGesture()
    }
    container.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => container.removeEventListener('touchmove', onTouchMove)
    // The listener reads a ref and calls a stable-enough handler; it wants to
    // live exactly as long as the Stage's container does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The pen's own touches never scroll the page, whatever `touch-action` says
  // (see PENCIL_FINGER_SCROLL). Cancelling the touchstart leaves the pointer
  // events the tools draw from untouched.
  const penInHand = useSyncExternalStore(subscribePen, () => penSeen)
  useEffect(() => {
    const container = stageRef.current?.container()
    if (!container || !PENCIL_FINGER_SCROLL || !penInHand) return
    function onPenTouch(e: TouchEvent) {
      if (e.cancelable && [...e.changedTouches].some(isStylusTouch)) e.preventDefault()
    }
    container.addEventListener('touchstart', onPenTouch, { passive: false })
    container.addEventListener('touchmove', onPenTouch, { passive: false })
    return () => {
      container.removeEventListener('touchstart', onPenTouch)
      container.removeEventListener('touchmove', onPenTouch)
    }
  }, [penInHand])

  // A hold counting down when the tool changes (or the page unmounts as it
  // scrolls out) must not fire into a tool that no longer wants a box.
  useEffect(() => {
    return () => {
      if (marqueeHoldRef.current) clearTimeout(marqueeHoldRef.current.timer)
      marqueeHoldRef.current = null
      marqueeTouchRef.current = false
    }
  }, [tool])

  function onPointerDown(e: Konva.KonvaEventObject<PointerEvent>) {
    if (e.evt.pointerType === 'pen') notePenSeen()
    // With a pen in the hand and a freehand tool up, a finger (or the palm
    // resting beside the pen) is the page's to scroll, not a second pointer:
    // counted, it would read as a pinch and throw the pen's stroke away.
    if (penSeen && e.evt.pointerType === 'touch' && (tool === 'draw' || tool === 'highlight' || redactFreehand)) return
    activePointerIds.current.add(e.evt.pointerId)
    if (activePointerIds.current.size > 1 || pinching) {
      // Multi-touch (pinch-to-zoom) — abort any in-progress drawing stroke
      // or rubber-band selection. The local pointer count catches a pinch
      // that lands entirely on this page; `pinching` (set by the viewer's own
      // touch handler) also catches one straddling two pages, where each
      // layer only ever sees a single finger.
      cancelGesture()
      undoPress()
      return
    }
    // A clean single-pointer gesture is starting — whatever a previous pinch
    // cancelled is behind us.
    gestureCancelled.current = false
    wordHoldRef.current = false
    pressBecamePinch.current = false
    {
      const st = useAnnotationStore.getState()
      pressBefore.current = e.evt.pointerType === 'touch' ? { ids: st.selectedIds, tool: st.tool } : null
    }
    if (editingId) return // ignore stage events while typing
    if (tool === 'hand') return // pan handled by PdfViewer
    // Let Konva's Transformer own clicks on its anchors / rotate knob —
    // don't deselect the annotation and tear down the Transformer before
    // the resize / rotate gesture can begin.
    if (isTransformerTarget(e.target)) return
    // Likewise, let a line endpoint grabber run its own drag without the Stage
    // deselecting the line or starting a marquee underneath it.
    if (isLineAnchorTarget(e.target)) return
    // Mid-sequence placement: dropping the name/date for a "separate" signature.
    // Each click drops the next text piece exactly where clicked (hit-testing
    // skipped, so the user can target a form field directly).
    if (tool === 'signature' && pendingExtras.length > 0) {
      const p = getPos(e)
      pendingTapRef.current = { x: p.x, y: p.y, clientX: e.evt.clientX, clientY: e.evt.clientY }
      return
    }
    const stage = e.target.getStage()
    // The Redact tool works like a fill bucket on a box or circle: a TAP on its
    // outline or anywhere inside it turns that shape into a redaction of its
    // own shape (James, 2026-10-13). It used to fall into the branch below,
    // which SELECTED the shape and dropped back to the Select tool — so the
    // only way on was the bucket, whose "Redact instead" gave a square.
    //
    // Hit-tested by geometry rather than trusting Konva's target, so the
    // inside of an outline counts however Konva paints its hit region. Note
    // the topmost shape under the finger now; onPointerUp acts on it only if
    // the gesture stays a tap, so a sweep that starts on a shape draws a
    // rectangle (it used to drag the shape). Anything else lying on top of it
    // (an image, text, a signature, a field) keeps the old answer below.
    redactTapTargetRef.current = null
    if (tool === 'redact') {
      const p = getPos(e)
      const all = useAnnotationStore.getState().annotations
      const hit = topShapeAt(all, pageIndex, p.x, p.y, REDACT_SHAPE_SLOP_PX / scale)
      const konvaId = e.target !== stage ? getAnnotationIdFromTarget(e.target) : null
      const konvaIndex = konvaId ? all.findIndex((a) => a.id === konvaId) : -1
      if (hit && hit.index >= konvaIndex) redactTapTargetRef.current = hit.shape.id
    }
    // If the click landed on an existing annotation, select it instead of
    // adding a new one — even when an annotation tool (tick/cross/etc.) is
    // active. Empty stage clicks fall through to the add/select logic below.
    // ...unless "Stay on the last tool" is on and the pen or highlighter is
    // armed: then a press on a mark draws across it, as it would on paper.
    const drawThrough = DRAW_THROUGH_TOOLS.has(tool) && useToolPrefs.getState().stayOnTool
    // ...and with Text in hand, a click on a signature, picture, shape or mark
    // puts the text THERE, on top of it, rather than selecting the thing under
    // the pointer (James, 2026-11-03: "place the text instead of selecting
    // another item e.g. signature"). Typing a name or date beside or over a
    // signature is the common case, and the old answer dropped the Text tool
    // for Select. A click on existing TEXT still selects it, so a box can be
    // picked up and moved without a stack of empty ones growing on it.
    const textThrough =
      tool === 'text' &&
      e.target !== stage &&
      (() => {
        const id = getAnnotationIdFromTarget(e.target)
        const under = id ? useAnnotationStore.getState().annotations.find((a) => a.id === id) : undefined
        return !!under && under.type !== 'text'
      })()
    if (e.target !== stage && !redactTapTargetRef.current && !drawThrough && !textThrough) {
      const hitId = getAnnotationIdFromTarget(e.target)
      if (hitId) {
        // A locked signature box (baked into an exported page) is click-to-sign
        // only: open the pad and don't select it, so no move/resize/delete
        // affordances appear and it can't be dragged off its baked outline.
        const hit = useAnnotationStore.getState().annotations.find((a) => a.id === hitId)
        if (hit?.type === 'sigfield' && hit.locked) {
          setSelected(null)
          useSignatureStore.getState().startSigningField(hitId)
          return
        }
        // Shift-click adds / removes a single item from the selection.
        if (e.evt.shiftKey && (tool === 'select' || tool === 'marquee')) {
          toggleSelected(hitId)
          if (tool !== 'select') setTool('select')
          return
        }
        // Grabbing a member of an existing multi-selection should drag the
        // whole group, not collapse it down to that one item.
        const ids = useAnnotationStore.getState().selectedIds
        if (ids.length > 1 && ids.includes(hitId)) {
          if (tool !== 'select') setTool('select')
          return
        }
        setSelected(hitId)
        if (tool !== 'select') setTool('select')
        return
      }
    }
    // Rubber-band (marquee) selection. With the plain Select tool a mouse or
    // pen drags it out straight away; a finger on a phone or tablet presses
    // and holds first (below), so finger panning is never hijacked. A finger
    // on a touch-screen LAPTOP (fine primary pointer) still just pans.
    const touchHold = coarsePointer && e.evt.pointerType === 'touch'
    const canMarquee =
      tool === 'marquee' || (tool === 'select' && (e.evt.pointerType !== 'touch' || coarsePointer))
    if (canMarquee) {
      const p = getPos(e)
      // A finger doesn't get the box for free — the document's swipe comes
      // first, and the box only takes over once the finger has proved it isn't
      // one by staying put for MARQUEE_HOLD_MS. Mouse and pen have a scroll
      // wheel and no such conflict, so they start drawing straight away.
      //
      // ⚠️ Gated on `coarsePointer` as well as the pointer type, so it stays in
      // step with `touchAction` below — the two have to agree about which
      // devices this tool hands the swipe back to. On a touch-capable LAPTOP
      // (a fine primary pointer) the Stage still reserves the gesture and a
      // finger still draws the box on contact, exactly as it did before.
      if (touchHold) {
        // Select lets go of the selection on contact, as it always has (a
        // swipe that moves the page on deselects too); a pinch puts it back
        // (undoPress), and a box replaces it anyway.
        if (tool === 'select') setSelected(null)
        startMarqueeHold(e.evt, p)
        return
      }
      marqueeRef.current = { startX: p.x, startY: p.y, curX: p.x, curY: p.y, moved: false }
      setMarquee({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
      return
    }
    if (tool === 'select' || tool === 'form') {
      setSelected(null)
      return
    }
    const pos = getPos(e)
    if (tool === 'draw' || tool === 'highlight' || redactFreehand) {
      // Palm rejection: once an Apple Pencil (or any stylus) has drawn, a
      // hand resting on the glass no longer leaves marks.
      if (penSeen && e.evt.pointerType === 'touch') return
      drawingRef.current = true
      setLine([pos.x, pos.y])
    } else if (tool === 'rect' || tool === 'ellipse' || tool === 'redact' || tool === 'line' || tool === 'sigfield') {
      drawingRef.current = true
      setLine([pos.x, pos.y, pos.x, pos.y])
    } else {
      // Everything else is a one-shot placement. Arm it; onPointerUp decides.
      pendingTapRef.current = { x: pos.x, y: pos.y, clientX: e.evt.clientX, clientY: e.evt.clientY }
      // Text is what the phone's Fill hands you, and Fill reads as "nothing
      // in hand", so a press-and-hold-then-drag selects there too. The tap is
      // still armed: a hold that lifts without moving places the text box, as
      // a long tap always did; only a hold that then drags draws the box.
      if (tool === 'text' && touchHold) startMarqueeHold(e.evt, pos)
    }
  }

  // How far a finger may travel between down and up and still count as a tap,
  // in CSS pixels. 10 is the usual platform slop (iOS ~10pt, Android ~8dp) —
  // low enough that a deliberate swipe never places, high enough that the
  // wobble in a real tap on glass still does.
  const TAP_SLOP_PX = 10

  // How far outside a box or circle a Redact-tool tap may land and still count
  // as on it, in CSS pixels — the outline is 2px, and a finger is not.
  const REDACT_SHAPE_SLOP_PX = 6

  // Where a TAPPED (rather than dragged) line lands: a horizontal starter line
  // centred on the tap, capped against the page like every other display-pixel
  // placement (see fitPlacement) and nudged back on-page when the tap was near
  // an edge. Horizontal by design — that already satisfies the 45° constraint,
  // so a line placed with rigid mode on never starts out crooked.
  function tapLinePoints(x: number, y: number): number[] {
    const length = fitPlacement(TAP_LINE_LENGTH_PX / scale, 0, pageW, pageH).width
    const half = length / 2
    const cx = Math.min(Math.max(x, half), Math.max(pageW - half, half))
    return [cx - half, y, cx + half, y]
  }

  // Where a TAPPED box or circle lands: the default size centred on the tap,
  // capped against the page and nudged back on so a tap near an edge doesn't
  // leave half the shape hanging off it. Same contract as tapLinePoints.
  function tapBox(x: number, y: number, w: number, h: number) {
    const fit = fitPlacement(w / scale, h / scale, pageW, pageH)
    return centreOnTap(x, y, fit.width, fit.height, pageW, pageH)
  }

  // Commit a one-shot placement at a point the user actually tapped.
  function commitTapPlacement(pos: { x: number; y: number }) {
    // Mid-sequence placement: dropping the name/date for a "separate"
    // signature. Each tap drops the next text piece exactly where tapped
    // (hit-testing skipped, so a form field can be targeted directly).
    if (tool === 'signature' && pendingExtras.length > 0) {
      const item = pendingExtras[0]
      add({
        id: crypto.randomUUID(),
        pageIndex,
        type: 'text',
        x: pos.x,
        y: pos.y,
        text: item.text,
        color: item.color,
        fontSize: fontSize / scale,
        fontFamily
      })
      useSignatureStore.getState().consumePendingExtra()
      if (pendingExtras.length <= 1) useAnnotationStore.getState().setTool('select')
      // ⚠️ Mid-sequence, the piece just dropped must NOT stay selected. `add`
      // selects what it adds, which puts a Transformer over it — and the very
      // next click, aimed a line below, lands on that Transformer instead of
      // the stage, where `isTransformerTarget` returns before any placement can
      // happen. The click does nothing at all, which is indistinguishable from
      // the feature being broken (and is half of what it was reported as).
      // Only the LAST piece is left selected, where there is no next click to
      // eat and the tool has already gone back to Select.
      else setSelected(null)
      return
    }
    if (tool === 'text') {
      const id = crypto.randomUUID()
      add({
        id,
        pageIndex,
        type: 'text',
        x: pos.x,
        y: pos.y,
        text: '',
        color,
        fontSize: fontSize / scale,
        fontFamily
      })
      setEditingId(id)
    } else if (tool === 'note') {
      // A sticky note: a pastel card of the current colour, its top-left at
      // the tap, ready to type on (James, 2026-10-13). A text box underneath
      // (see TextAnnotation.note), so it edits, resizes and exports like one.
      const id = crypto.randomUUID()
      // No more than NOTE_MAX_PAGE_SHARE of the page across: at phone zoom
      // 180px was half the page, so a note came out the size of a paragraph
      // with words to match (James, 2026-10-18). And on the page: a tap near
      // the right or bottom edge moves the card in, rather than hanging most
      // of it over the next page. It can still be dragged over the edge.
      const side = Math.min(fitPlacement(NOTE_SIZE_PX / scale, NOTE_SIZE_PX / scale, pageW, pageH).width, pageW * NOTE_MAX_PAGE_SHARE)
      add({
        id,
        pageIndex,
        type: 'text',
        x: Math.max(0, Math.min(pos.x, pageW - side)),
        y: Math.max(0, Math.min(pos.y, pageH - side)),
        text: '',
        color: NOTE_INK,
        note: color,
        wrapWidth: side,
        fontSize: NOTE_FONT_PX / scale,
        fontFamily,
        // Centred and fitted, unless Tune this app says otherwise.
        noteCentre: !useToolPrefs.getState().noteTopLeft || undefined,
        noteFit: !useToolPrefs.getState().noteSetSize || undefined
      })
      setEditingId(id)
      // One note per arming, back to Select — as the signature box does — so
      // the note can be dragged into place straight away. With the tool still
      // armed nothing on the page is draggable, and a press on the note only
      // re-selected it (James, 2026-10-13: "unable to click and drag the
      // post-it to place it").
      setTool('select')
    } else if (tool === 'tick' || tool === 'cross') {
      const tickSize = 28 / scale
      place({
        id: crypto.randomUUID(),
        pageIndex,
        type: tool,
        x: pos.x - tickSize / 2,
        y: pos.y - tickSize / 2,
        size: tickSize,
        color
      })
    } else if (tool === 'signature') {
      const sigState = useSignatureStore.getState()
      const active = sigState.signatures.find((x) => x.id === sigState.activeId)
      if (active) {
        const ratio = active.height / active.width
        // Capped at half the page — see fitPlacement. The ghost preview runs
        // the same numbers, so what you see under the cursor is what lands.
        const fit = fitPlacement(160 / scale, (160 / scale) * ratio, pageW, pageH)
        // A signature that carries its details as separate pieces: each lands
        // straight under it as its own line of text, in the same undo step,
        // and can then be dragged on its own — into a form's own field, say
        // (James, 2026-10-22). It used to take a click per line.
        //
        // ⚠️ The order is `labelsForOptions`' reading order — who, then what
        // they are, then when — so the lines read as the baked block would,
        // top to bottom. The date stays LAST however many detail lines sit
        // above it.
        const extras = active.extras
        const inkColor = extras?.color ?? SIGNATURE_INK
        const pieces: SigLine[] = []
        if (extras?.name) pieces.push({ text: extras.name, scale: 1 })
        for (const line of extras?.details ?? []) pieces.push({ text: line, scale: 0.7 })
        // ⚠️ The date resolves HERE, not when the signature was saved — a
        // library signature placed a week later must date itself the day it is
        // used. `dateText` is the only part frozen in the pad (the user's own
        // wording); without one it reads "Signed on <today>".
        if (extras?.date) pieces.push({ text: extras.dateText?.trim() || dateLineSeed(), scale: 0.8 })
        const sigBox = { x: pos.x - fit.width / 2, y: pos.y - fit.height / 2, width: fit.width, height: fit.height }
        const stack = stackUnder(sigBox, pieces, pageH)
        const sigId = crypto.randomUUID()
        addMany([
          {
            id: sigId,
            pageIndex,
            type: 'image',
            x: sigBox.x,
            y: stack.sigY,
            width: fit.width,
            height: fit.height,
            src: active.dataUrl,
            // Carry the re-editable ink + options so the placed signature's
            // name/date can be changed (double-tap) / restyled (pill) later.
            sig: active.sig,
          },
          ...stack.lines.map((l) => ({
            id: crypto.randomUUID(),
            pageIndex,
            type: 'text' as const,
            x: l.x,
            y: l.y,
            text: l.text,
            color: inkColor,
            fontSize: l.fontSize,
            fontFamily
          })),
        ])
        setSelected(sigId)
        useAnnotationStore.getState().setTool('select')
      }
    } else if (tool === 'image') {
      const { uploadedImageSrc: src, uploadedImageQr: qr } = useAnnotationStore.getState()
      if (src) {
        const img = new Image()
        img.onload = () => {
          const ratio = img.naturalHeight / img.naturalWidth
          const fit = fitPlacement(200 / scale, (200 / scale) * ratio, pageW, pageH)
          add({
            id: crypto.randomUUID(),
            pageIndex,
            type: 'image',
            x: pos.x - fit.width / 2,
            y: pos.y - fit.height / 2,
            width: fit.width,
            height: fit.height,
            src,
            // A generated QR carries the design it was drawn from, so the code
            // on the page can be edited (✏️ / double-tap) rather than only
            // deleted and re-made. Plain pictures have none and stay pictures.
            ...(qr ? { qr } : {})
          })
          useAnnotationStore.getState().setTool('select')
        }
        img.src = src
      }
    }
  }

  function onPointerMove(e: Konva.KonvaEventObject<PointerEvent>) {
    if (pinching) return
    if (wordHoldRef.current) {
      extendWordSelectionTo(e.evt.clientX, e.evt.clientY)
      return
    }
    const tap = pendingTapRef.current
    if (tap) {
      const dx = e.evt.clientX - tap.clientX
      const dy = e.evt.clientY - tap.clientY
      // Travelled too far to be a tap — this is a scroll or a drag. Disarm.
      if (Math.hypot(dx, dy) > TAP_SLOP_PX) pendingTapRef.current = null
    }
    // A Select-area finger that moves before the hold fires is a swipe: give up
    // on the box and leave the scroll the browser has already started alone.
    const hold = marqueeHoldRef.current
    if (hold && hold.pointerId === e.evt.pointerId) {
      const dx = e.evt.clientX - hold.clientX
      const dy = e.evt.clientY - hold.clientY
      if (Math.hypot(dx, dy) > TAP_SLOP_PX) clearMarqueeHold()
    }
    const pos = getPos(e)
    if (marqueeRef.current) {
      const m = marqueeRef.current
      m.curX = pos.x
      m.curY = pos.y
      if (Math.abs(pos.x - m.startX) > 3 || Math.abs(pos.y - m.startY) > 3) m.moved = true
      setMarquee({ x1: m.startX, y1: m.startY, x2: pos.x, y2: pos.y })
      return
    }
    // The ghost of an armed payload is a HOVER preview — a mouse, or a pencil
    // above the glass. A finger only moves while it is down, so on a phone the
    // ghost followed every swipe and stayed behind, full size, on each page the
    // swipe crossed (James, 2026-10-19). PlacementHint is the touch feedback.
    const hovering = e.evt.pointerType === 'mouse' || (e.evt.pointerType === 'pen' && e.evt.buttons === 0)
    if (hovering && ((tool === 'signature' && activeSignature) || (tool === 'image' && uploadedImageSrc))) {
      setHoverPos({ x: pos.x, y: pos.y })
    } else if (hoverPos) {
      setHoverPos(null)
    }
    if (!drawingRef.current) return
    const prev = currentLineRef.current
    if (!prev) return
    if (tool === 'draw' || tool === 'highlight' || redactFreehand) {
      // Freehand: append in place and repaint the live line once a frame —
      // see `currentLineRef` for why this never touches React state.
      prev.push(pos.x, pos.y)
      if (!strokeFrame.current) {
        strokeFrame.current = requestAnimationFrame(() => {
          strokeFrame.current = 0
          const node = liveStrokeRef.current
          const pts = currentLineRef.current
          if (!node || !pts) return
          // A copy, not the ref's own array: Konva skips a setter handed the
          // array it already holds, so the line would never redraw.
          node.points(pts.slice())
          node.getLayer()?.batchDraw()
        })
      }
      return
    }
    if (tool === 'line') {
      // Snap to horizontal / vertical / diagonal when rigid mode is on, or
      // while Shift is held as a one-off constraint.
      if (lineSnap || e.evt.shiftKey) {
        const { x, y } = snapLineEnd(prev[0], prev[1], pos.x, pos.y)
        setLine([prev[0], prev[1], x, y])
        return
      }
      setLine([prev[0], prev[1], pos.x, pos.y])
      return
    }
    if (tool === 'rect' || tool === 'ellipse' || tool === 'redact' || tool === 'sigfield') {
      setLine([prev[0], prev[1], pos.x, pos.y])
    }
  }

  function onPointerLeaveStage() {
    setHoverPos(null)
    activePointerIds.current.clear()
    onPointerUp()
  }

  // The browser has taken this pointer over (it decided the touch was a scroll
  // or a pinch). No pointerup is coming, so drop the id here — otherwise it
  // sticks in the set and makes the next single-finger touch look like
  // multi-touch — and abandon whatever it had started.
  function onPointerCancel(e: Konva.KonvaEventObject<PointerEvent>) {
    wordHoldRef.current = false
    endWordSelectionDrag()
    activePointerIds.current.delete(e.evt.pointerId)
    pressBefore.current = null
    setHoverPos(null)
    cancelGesture()
  }

  // Put a mark down. `add` selects it, which brings up its Colour pill, bin
  // and ✓; with "Don't confirm annotations" on (Tune this app) a stroke, line,
  // shape, tick or cross is left unselected instead, so the next one can follow
  // straight on (James, 2026-10-13).
  function place(a: Annotation) {
    add(a)
    if (NO_CONFIRM_TOOLS.has(tool) && useToolPrefs.getState().noConfirm) setSelected(null)
  }

  function onPointerUp(e?: Konva.KonvaEventObject<PointerEvent>) {
    if (e) activePointerIds.current.delete(e.evt.pointerId)
    pressBefore.current = null
    if (wordHoldRef.current) {
      // The word (or the run dragged out from it) stays selected for Copy.
      wordHoldRef.current = false
      endWordSelectionDrag()
      return
    }
    // A one-shot placement armed on pointerdown and never disarmed by travel,
    // a pinch or a browser-owned scroll: the finger stayed put, so it was a tap.
    const tap = pendingTapRef.current
    pendingTapRef.current = null
    if (tap && !gestureCancelled.current) {
      // A Text hold that fired but never travelled is still this tap.
      clearMarqueeHold()
      marqueeRef.current = null
      setMarquee(null)
      commitTapPlacement({ x: tap.x, y: tap.y })
      return
    }
    // A Select-area finger that lifted before the hold fired: a tap on empty
    // page, which means the same thing here as a marquee that never moved.
    if (marqueeHoldRef.current) {
      clearMarqueeHold()
      setSelected(null)
      return
    }
    clearMarqueeHold()
    if (marqueeRef.current) {
      const m = marqueeRef.current
      marqueeRef.current = null
      setMarquee(null)
      // A marquee that never moved is just a click on empty canvas — deselect.
      if (!m.moved) {
        setSelected(null)
        return
      }
      const rx = Math.min(m.startX, m.curX)
      const ry = Math.min(m.startY, m.curY)
      const rw = Math.abs(m.curX - m.startX)
      const rh = Math.abs(m.curY - m.startY)
      const box = { x: rx, y: ry, width: rw, height: rh }
      // ⚠️ Highlighter strokes are left out of a mouse's box (see
      // isHighlighter) but NOT out of a finger's: on the phone, Mark up opens
      // with the highlighter in hand, so most of what is on a phone's pages IS
      // highlighting, and a box that skipped it would catch next to nothing.
      const hits = annotations.filter(
        (a) =>
          (m.touch || !isHighlighter(a)) &&
          !(a.type === 'sigfield' && a.locked) &&
          rectsIntersect(getAnnotationBBox(a), box)
      )
      setSelectedIds(hits.map((a) => a.id))
      // The marquee tool is a one-shot "draw the box" mode — once it has caught
      // something, drop into Select so the group can immediately be moved /
      // resized / rotated (touch included; group transforms aren't pointer-
      // gated). An empty sweep leaves the tool armed for another try. A box
      // drawn from Text does the same: only Select can drag what it caught.
      if ((tool === 'marquee' || tool === 'text') && hits.length > 0) setTool('select')
      return
    }
    // The ref, not the state: a freehand stroke's points are only in the ref.
    const currentLine = currentLineRef.current
    if (drawingRef.current && currentLine) {
      if (tool === 'draw' && currentLine.length >= 4) {
        place({
          id: crypto.randomUUID(),
          pageIndex,
          type: 'draw',
          points: currentLine,
          color,
          strokeWidth: strokeWidth / scale
        })
      } else if (tool === 'highlight' && currentLine.length >= 4) {
        place({
          id: crypto.randomUUID(),
          pageIndex,
          type: 'draw',
          points: currentLine,
          color,
          strokeWidth: highlightWidth / scale,
          opacity: HIGHLIGHT_OPACITY
        })
      } else if (tool === 'line') {
        // A straight line is stored as a two-point free-draw stroke, so it
        // reuses all of draw's rendering, selection, move and PDF-export paths.
        const [x1, y1, x2, y2] = currentLine
        // ⚠️ A single tap used to draw NOTHING: both points were the same
        // point, the length test threw it away, and the tool was
        // indistinguishable from broken (owner, 2026-09-05: "a few ppl have
        // clicked once and thought it wasn't working"). A tap now drops a
        // default-length line — the same answer `sigfield` already gives a
        // stray tap — and `add` selects it, so the endpoint grabbers are
        // sitting on it ready to be stretched into place.
        //
        // The threshold is the one-shot placement slop, converted from CSS
        // pixels to page units, rather than the old bare 4: below it the user
        // was aiming at a point, not sweeping out a length, and a 6px stub is
        // no more use than nothing.
        const dragged = Math.hypot(x2 - x1, y2 - y1) > TAP_SLOP_PX / scale
        place({
          id: crypto.randomUUID(),
          pageIndex,
          type: 'draw',
          shape: 'line',
          points: dragged ? [x1, y1, x2, y2] : tapLinePoints(x1, y1),
          color,
          strokeWidth: strokeWidth / scale
        })
      } else if (tool === 'rect' || tool === 'ellipse') {
        // Swept out, the shape is the rectangle the drag described. Tapped, it
        // is a default-sized one centred on the tap — see TAP_RECT_SIZE_PX for
        // why neither tool throws a tap away any more. `add` selects it either
        // way, so the Transformer is already on it to be resized or rotated.
        const [x1, y1, x2, y2] = currentLine
        const dragged = Math.abs(x2 - x1) > TAP_SLOP_PX / scale && Math.abs(y2 - y1) > TAP_SLOP_PX / scale
        const box = dragged
          ? {
              x: Math.min(x1, x2),
              y: Math.min(y1, y2),
              width: Math.abs(x2 - x1),
              height: Math.abs(y2 - y1)
            }
          : tool === 'rect'
            ? tapBox(x1, y1, TAP_RECT_SIZE_PX.width, TAP_RECT_SIZE_PX.height)
            : tapBox(x1, y1, TAP_CIRCLE_SIZE_PX, TAP_CIRCLE_SIZE_PX)
        place({
          id: crypto.randomUUID(),
          pageIndex,
          type: tool,
          ...box,
          color
        })
      } else if (tool === 'redact') {
        // A tap drops a default-sized redaction centred on it (James,
        // 2026-09-14: "Tap drops a box") — the answer Line, Box and Circle
        // already give a tap. It used to fall to the `w > 4 && h > 4` guard
        // below and vanish, so the tool looked dead. `add` selects it, so the
        // Transformer is on it ready to be stretched over the rest of the text,
        // and it is an ordinary redaction from then on: same type, same
        // burn-in on export.
        //
        // Only a TAP changes. A sweep is kept exactly as drawn, and a sweep
        // that travelled but collapsed to a sliver is still discarded.
        // Freehand (the phone's Black out), the line holds every point;
        // the box tests below only want where it started and ended.
        const [x1, y1] = currentLine
        const [x2, y2] = currentLine.length >= 4 ? currentLine.slice(-2) : [x1, y1]
        const tapped = redactFreehand
          ? strokeExtent(currentLine) <= TAP_SLOP_PX / scale
          : Math.hypot(x2 - x1, y2 - y1) <= TAP_SLOP_PX / scale
        // A tap on a box or circle redacts THAT shape, as its own Redact
        // button would (see onPointerDown), instead of dropping a box on it.
        const target = tapped
          ? useAnnotationStore.getState().annotations.find((a) => a.id === redactTapTargetRef.current)
          : undefined
        redactTapTargetRef.current = null
        const w = Math.abs(x2 - x1)
        const h = Math.abs(y2 - y1)
        const box = isRedactableShape(target)
          ? null
          : tapped
          ? tapRedactBox(x1, y1, pageW, pageH)
          : w > 4 && h > 4
            ? { x: Math.min(x1, x2), y: Math.min(y1, y2), width: w, height: h }
            : null
        if (isRedactableShape(target)) {
          redactShape(target, color)
        } else if (redactFreehand) {
          // A tap draws a short stroke across where it landed, so the tool
          // never looks dead; it can be stretched like any other.
          const width = redactWidth / scale
          const pts = tapped ? tapRedactStroke(x1, y1, pageW) : currentLine
          add({ id: crypto.randomUUID(), pageIndex, type: 'redact', fill: color, ...redactStrokeBox(pts, width) })
        } else if (box) {
          add({
            id: crypto.randomUUID(),
            pageIndex,
            type: 'redact',
            ...box,
            fill: color
          })
        }
      } else if (tool === 'sigfield') {
        const [x1, y1, x2, y2] = currentLine
        // Give a stray tap a sensible default-sized box so the field still
        // lands somewhere usable; a real drag uses the swept rectangle.
        const dragged = Math.abs(x2 - x1) > 8 && Math.abs(y2 - y1) > 8
        // A swept rectangle is explicit intent and kept as drawn; the tap
        // default is a display-pixel size, so cap it against the page the same
        // way a dropped signature is (see fitPlacement).
        const tapFit = fitPlacement(200 / scale, 70 / scale, pageW, pageH)
        const w = dragged ? Math.abs(x2 - x1) : tapFit.width
        const h = dragged ? Math.abs(y2 - y1) : tapFit.height
        const x = dragged ? Math.min(x1, x2) : x1 - w / 2
        const y = dragged ? Math.min(y1, y2) : y1 - h / 2
        const sig = useSignatureStore.getState()
        const id = crypto.randomUUID()
        add({
          id,
          pageIndex,
          type: 'sigfield',
          x,
          y,
          width: w,
          height: h,
          details: sig.requestDetails,
          label: sig.requestLabel,
          requireLive: sig.requestLive
        })
        // One box per arming — drop back to Select so it can be signed / moved.
        useAnnotationStore.getState().setTool('select')
        // `add` selected it; arm it too, so "Click again to sign" shows at once
        // and the next click on it signs. It used to wait for the box to be
        // clicked off and selected again (James, 2026-10-13).
        armSigfield(id)
      }
    }
    drawingRef.current = false
    setLine(null)
  }

  // Every "turn this box/circle into a redaction" goes through here: the
  // Redact button, "Redact instead", and a Redact-tool tap. One undo step, and
  // the redaction comes out selected. See lib/redactShape.
  function redactShape(shape: RedactableShape, fill?: string) {
    replace(shape.id, redactionFromShape(shape, crypto.randomUUID(), fill))
  }

  function shapeRefSetter(id: string) {
    return (node: Konva.Node | null) => {
      if (node) shapeRefs.current.set(id, node)
      else shapeRefs.current.delete(id)
    }
  }

  // The "This will be redacted on export" caption is a SIBLING of the redaction
  // Rect, not a child (see the `redact` case in the render for why), so nothing
  // carries it along when Konva drags or resizes that Rect — and the store,
  // which is where its x/y come from, is only written on dragend/transformend.
  // Left alone it sits at the box's old home for the whole gesture. Move it
  // imperatively each frame instead: no React render per pointer move, so it
  // tracks the finger exactly rather than lagging a frame behind it.
  const redactHintRefs = useRef(new Map<string, Konva.Text>())

  function redactHintRefSetter(id: string) {
    return (node: Konva.Text | null) => {
      if (node) redactHintRefs.current.set(id, node)
      else redactHintRefs.current.delete(id)
    }
  }

  // Keep in step with the caption's props in the `redact` render branch — the
  // same geometry, applied by hand. Both sides go through `redactHintGeom`, so
  // a box resized past the point where the caption fits inside it flips to the
  // outside position mid-gesture rather than at the end of one.
  function placeRedactHint(
    id: string,
    box: { x: number; y: number; width: number; height: number },
    pale: boolean
  ) {
    const node = redactHintRefs.current.get(id)
    if (!node) return
    const a = annotations.find((x) => x.id === id)
    const ellipse = a?.type === 'redact' && a.shape === 'ellipse'
    const g = redactHintGeom(box, pale, t('annotate.redact.hint'), ellipse)
    node.position({ x: g.x, y: g.y })
    node.width(g.width)
    node.height(g.height)
    node.fontSize(g.fontSize)
    node.fill(g.fill)
    node.align(g.align)
    node.verticalAlign(g.verticalAlign)
  }

  // Put a node back where the model says it belongs after a cancelled gesture,
  // and take the caption with it. React will not: the annotation never changed,
  // so the caption's x/y props are identical to last render and react-konva
  // skips them — leaving it stranded wherever the abandoned drag pushed it.
  function restoreNodeHome(node: Konva.Node, a: Annotation) {
    node.position(nodeHomePosition(a))
    if (a.type === 'redact') placeRedactHint(a.id, a, isPaleFill(redactFillHex(a.fill)))
    if (a.type === 'sigfield') syncSigExtras(a.id, node)
  }

  // A signature box's label and Name: / Date: rows (see SigField), kept with
  // the box mid-gesture: at its corner, the rows at its live bottom edge. A
  // no-op for anything else, or a box without extras.
  const sigExtrasRefs = useRef(new Map<string, Konva.Group>())
  function sigExtrasRefSetter(id: string) {
    return (node: Konva.Group | null) => {
      if (node) sigExtrasRefs.current.set(id, node)
      else sigExtrasRefs.current.delete(id)
    }
  }
  function syncSigExtras(id: string, node: Konva.Node) {
    const g = sigExtrasRefs.current.get(id)
    const a = annotations.find((x) => x.id === id)
    if (!g || a?.type !== 'sigfield') return
    g.position({ x: node.x(), y: node.y() })
    g.findOne('.sig-details')?.y(a.height * node.scaleY())
  }

  // Live geometry of a shape mid-gesture: a drag moves x/y and leaves the size
  // alone; a Transformer resize leaves width/height alone and scales instead
  // (onShapeTransformEnd bakes the scale back into the stored size at the end).
  function syncRedactHint(id: string, node: Konva.Node) {
    // The fill decides the caption's colour when it sits INSIDE the block, so
    // it has to be looked up rather than passed: the group-drag path below
    // moves other members of a selection by id, with no annotation in hand.
    const a = annotations.find((x) => x.id === id)
    const pale = a?.type === 'redact' ? isPaleFill(redactFillHex(a.fill)) : false
    placeRedactHint(
      id,
      {
        x: node.x(),
        y: node.y(),
        width: node.width() * node.scaleX(),
        height: node.height() * node.scaleY()
      },
      pale
    )
  }

  function onShapeClick(id: string, e?: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    if (tool !== 'select') return
    // The finger lifting off the end of a pinch is not a tap. See `pressBefore`.
    if (pressBecamePinch.current) return
    // Shift-clicks are handled on pointerdown (toggle); don't let the trailing
    // click collapse the selection back to a single item.
    if (e?.evt && 'shiftKey' in e.evt && e.evt.shiftKey) return
    const ann = useAnnotationStore.getState().annotations.find((a) => a.id === id)
    // A locked box (baked into an exported page) is click-to-sign only — don't
    // select it, so no move/resize/delete affordances appear; just open the pad.
    if (ann?.type === 'sigfield' && ann.locked) {
      useSignatureStore.getState().startSigningField(id)
      return
    }
    setSelected(id)
    // A folded sticky note opens with a click (a drag only moves it: Konva
    // fires no click after a drag).
    if (ann?.type === 'text' && ann.note && ann.noteFolded) {
      update(id, { noteFolded: undefined } as Partial<Annotation>)
      return
    }
    // An UNSIGNED signature-request box takes two clicks: the first selects it
    // (so it can be dragged into place and shows the "Click again to sign"
    // hint), the second opens the pad. A signed box just selects — its options
    // are edited by double-tapping (and it can be re-drawn from that editor), so
    // a stray second click can't accidentally reopen the pad and lose the ink.
    if (ann?.type === 'sigfield' && !ann.signed) {
      if (armedSigfieldRef.current === id) {
        armSigfield(null)
        useSignatureStore.getState().startSigningField(id)
      } else {
        armSigfield(id)
      }
    }
  }

  function onTextDblClick(a: TextAnnotation) {
    if (tool !== 'select') return
    setEditingId(a.id)
    setSelected(a.id)
  }

  // Double-tap a placed signature (or a signed request box) to edit its
  // name/date options. Selects it and opens the options editor. Never touches
  // the ink — only the labels are re-composed.
  //
  // A generated QR code is an image annotation too, so it would otherwise land
  // in the signature options editor, which has nothing to say about it. It gets
  // its own generator instead — the same one that drew it.
  function openSigEditor(id: string) {
    const ann = useAnnotationStore.getState().annotations.find((a) => a.id === id)
    if (ann?.type === 'image' && ann.qr) {
      openQrEditor(id, ann.qr)
      return
    }
    if (!isEditableSignature(ann)) return
    setSelected(id)
    // Capture the signature's viewport rect so the modal can sit beside it.
    let anchor: SigEditAnchor | null = null
    const node = shapeRefs.current.get(id)
    const stage = node?.getStage()
    if (node && stage) {
      const c = stage.container().getBoundingClientRect()
      const b = node.getClientRect()
      anchor = {
        left: c.left + b.x,
        top: c.top + b.y,
        right: c.left + b.x + b.width,
        bottom: c.top + b.y + b.height
      }
    }
    setSigEditAnchor(anchor)
    setSigEditId(id)
  }

  /** Bring the QR generator back up on a code already on the page. */
  function openQrEditor(id: string, qr: QrPlacement) {
    setSelected(id)
    usePdfStore.getState().openQrEditor(id, qr)
  }

  // Re-compose a signature from new label options and write it back, keeping the
  // ink untouched. Images keep their on-page width and take the new aspect ratio
  // (so the ink stays put and labels grow downward); signed request boxes just
  // re-fit inside their fixed box.
  async function applySigData(id: string, next: SignatureData) {
    const cur = useAnnotationStore.getState().annotations.find((a) => a.id === id)
    if (!cur) return
    const composed = await composeSignature(next)
    if (cur.type === 'image') {
      const aspect = composed.height / composed.width
      update(id, {
        src: composed.dataUrl,
        height: cur.width * aspect,
        sig: next
      } as Partial<Annotation>)
    } else if (cur.type === 'sigfield') {
      update(id, {
        signed: {
          src: composed.dataUrl,
          width: composed.width,
          height: composed.height,
          data: next
        }
      } as Partial<Annotation>)
    }
  }

  // Screen position of a drag's pointer — a touch drag reports touches, a mouse
  // or pen drag reports the point itself.
  function clientPointOf(evt: unknown): { x: number; y: number } | null {
    const ev = evt as Partial<PointerEvent> & Partial<TouchEvent>
    const touch = ev.touches?.[0] ?? ev.changedTouches?.[0]
    if (touch) return { x: touch.clientX, y: touch.clientY }
    return typeof ev.clientX === 'number' ? { x: ev.clientX, y: ev.clientY ?? 0 } : null
  }

  // The OTHER page under a screen point, if any. A drop in the gap between two
  // pages finds none and the shape stays on its own page, as it always did.
  function otherPageAt(p: { x: number; y: number }): { index: number; rect: DOMRect } | null {
    for (const el of document.querySelectorAll<HTMLElement>('[data-page-index]')) {
      const index = Number(el.dataset.pageIndex)
      if (index === pageIndex) continue
      const rect = el.getBoundingClientRect()
      if (p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom) {
        return { index, rect }
      }
    }
    return null
  }

  // Float the dragged shape over the document while any of it is outside its
  // own page, where the page canvas can no longer draw it.
  function syncDragGhost(a: Annotation, node: Konva.Node) {
    const container = stageRef.current?.container()
    if (!container) return
    const r = node.getClientRect()
    const inside = r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height
    if (inside) {
      if (dragGhost) setDragGhost(null)
      return
    }
    if (dragGhostSrc.current?.id !== a.id) {
      dragGhostSrc.current = { id: a.id, src: node.toDataURL({ pixelRatio: window.devicePixelRatio || 1 }) }
    }
    // In this page's own coordinates, like the overhang of a resting note.
    setDragGhost({
      src: dragGhostSrc.current.src,
      left: r.x,
      top: r.y,
      width: r.width,
      height: r.height
    })
  }

  function clearDragGhost() {
    dragClient.current = null
    dragGhostSrc.current = null
    setDragGhost(null)
  }

  /** Nudge the dragged node onto the nearest edge or centre line of another mark (see `guides`). */
  function snapToAlign(a: Annotation, node: Konva.Node) {
    const r = node.getClientRect({ skipShadow: true })
    const snapPx = coarsePointer ? 8 : 5
    const xs: number[] = [width / 2]
    const ys: number[] = [height / 2]
    for (const other of useAnnotationStore.getState().annotations) {
      if (other.id === a.id || other.pageIndex !== pageIndex) continue
      const n = shapeRefs.current.get(other.id)
      if (!n) continue
      const o = n.getClientRect({ skipShadow: true })
      if (o.width <= 0 && o.height <= 0) continue
      xs.push(o.x, o.x + o.width / 2, o.x + o.width)
      ys.push(o.y, o.y + o.height / 2, o.y + o.height)
    }
    const best = (mine: number[], lines: number[]) => {
      let pick: { d: number; at: number } | null = null
      for (const m of mine) {
        for (const l of lines) {
          const d = l - m
          if (Math.abs(d) <= snapPx && (!pick || Math.abs(d) < Math.abs(pick.d))) pick = { d, at: l }
        }
      }
      return pick
    }
    const bx = best([r.x, r.x + r.width / 2, r.x + r.width], xs)
    const by = best([r.y, r.y + r.height / 2, r.y + r.height], ys)
    if (bx || by) {
      node.position({ x: node.x() + (bx?.d ?? 0) / scale, y: node.y() + (by?.d ?? 0) / scale })
    }
    // Every line the mark now sits on, after the snap — a box can line up
    // left AND centre with two marks at once.
    const after = node.getClientRect({ skipShadow: true })
    const on = (mine: number[], lines: number[]) =>
      [...new Set(lines.filter((l) => mine.some((m) => Math.abs(l - m) < 0.75)).map((l) => Math.round(l * 2) / 2))]
    const v = bx ? on([after.x, after.x + after.width / 2, after.x + after.width], xs) : []
    const h = by ? on([after.y, after.y + after.height / 2, after.y + after.height], ys) : []
    setGuides(v.length || h.length ? { v, h } : null)
  }

  function onShapeDragStart(a: Annotation) {
    // The other members of a group being dragged, started by the Transformer
    // (see groupDrag): the leader's dragstart already set everything up.
    if (groupDrag.current && !groupDrag.current.done) return
    gestureCancelled.current = false
    clearDragGhost()
    setDraggingId(a.id)
    const ids = useAnnotationStore.getState().selectedIds
    groupDrag.current = ids.length > 1 && ids.includes(a.id) ? { leader: a.id, done: false } : null
  }

  // Each frame of a drag. In a multi-selection Konva's Transformer moves the
  // other members with the leader (see groupDrag); each member still keeps
  // its own redaction caption and signature pieces with it.
  function onShapeDragMove(a: Annotation, e: Konva.KonvaEventObject<DragEvent>) {
    if (gestureCancelled.current) return
    const group = groupDrag.current
    if (!group && useAnnotationStore.getState().selectedIds.length <= 1) snapToAlign(a, e.target)
    if (a.type === 'redact') syncRedactHint(a.id, e.target)
    if (a.type === 'sigfield') syncSigExtras(a.id, e.target)
    if (group && group.leader !== a.id) return
    dragClient.current = clientPointOf(e.evt) ?? dragClient.current
    syncDragGhost(a, e.target)
    if (a.id === editingId && a.type === 'text') setEditDrag({ x: e.target.x(), y: e.target.y() })
    if (group) {
      trRef.current?.forceUpdate()
      e.target.getLayer()?.batchDraw()
    }
  }

  // Translate-only patch for a single node after a drag, branching on the
  // type-specific position conventions (draw bakes into points; ellipse x/y
  // is a centre). Shared by single-shape and group drag commits.
  function nodeMovePatch(a: Annotation, node: Konva.Node): Partial<Annotation> {
    if (a.type === 'draw') {
      const dx = node.x()
      const dy = node.y()
      const next = a.points.map((v, i) => (i % 2 === 0 ? v + dx : v + dy))
      node.position({ x: 0, y: 0 })
      return { points: next } as Partial<Annotation>
    }
    if (a.type === 'ellipse') {
      // Konva Ellipse position is its centre; we store the top-left bbox.
      return { x: node.x() - a.width / 2, y: node.y() - a.height / 2 } as Partial<Annotation>
    }
    return { x: node.x(), y: node.y() } as Partial<Annotation>
  }

  // Resolve a line endpoint grabber's live position, applying 45° snapping
  // (relative to the fixed end) when rigid mode is on or Shift is held. Keeps
  // the dragged handle glued to the snapped point so it never drifts off the line.
  function resolveLineAnchor(
    a: DrawAnnotation,
    index: 0 | 1,
    e: Konva.KonvaEventObject<DragEvent>
  ): { x: number; y: number } {
    const node = e.target
    const otherIdx = index === 0 ? 1 : 0
    const ox = a.points[otherIdx * 2]
    const oy = a.points[otherIdx * 2 + 1]
    let x = node.x()
    let y = node.y()
    if (lineSnap || e.evt.shiftKey) {
      const snapped = snapLineEnd(ox, oy, x, y)
      x = snapped.x
      y = snapped.y
      node.position({ x, y })
    }
    return { x, y }
  }

  function onLineAnchorDragMove(a: DrawAnnotation, index: 0 | 1, e: Konva.KonvaEventObject<DragEvent>) {
    if (gestureCancelled.current) return
    const { x, y } = resolveLineAnchor(a, index, e)
    setLineDrag({ id: a.id, index, x, y })
  }

  function onLineAnchorDragEnd(a: DrawAnnotation, index: 0 | 1, e: Konva.KonvaEventObject<DragEvent>) {
    if (gestureCancelled.current) {
      // Cancelled by a pinch — the anchor's x/y props snap it back to the
      // line's untouched endpoint on the next render.
      gestureCancelled.current = false
      setLineDrag(null)
      return
    }
    const { x, y } = resolveLineAnchor(a, index, e)
    const points = [...a.points]
    points[index * 2] = x
    points[index * 2 + 1] = y
    setLineDrag(null)
    update(a.id, { points } as Partial<Annotation>)
  }

  function onShapeDragEnd(a: Annotation, e: Konva.KonvaEventObject<DragEvent>) {
    // A member of a group whose drop has already been committed (each member
    // fires its own dragend), or a group drag a pinch called off.
    const group = groupDrag.current
    if (group?.done) return
    setDraggingId(null)
    setEditDrag(null)
    setGuides(null)
    const dropAt = clientPointOf(e.evt) ?? dragClient.current
    clearDragGhost()
    if (gestureCancelled.current) {
      // A pinch (or a browser pointercancel) took this gesture over.
      // cancelGesture already put the nodes back; commit nothing.
      gestureCancelled.current = false
      if (group) group.done = true
      return
    }
    // Dropped over another page: carry the shape (and the rest of a group) there.
    // Every page shares one zoom, so a point moves between the two pages'
    // coordinates by the gap between their top-left corners, in page units.
    const target = dropAt ? otherPageAt(dropAt) : null
    const own = stageRef.current?.container().getBoundingClientRect()
    const toPage = (node: Konva.Node): Partial<Annotation> => {
      if (!target || !own) return {}
      node.position({
        x: node.x() + (own.left - target.rect.left) / scale,
        y: node.y() + (own.top - target.rect.top) / scale
      })
      return { pageIndex: target.index }
    }
    const ids = useAnnotationStore.getState().selectedIds
    if (group && ids.length > 1) {
      group.done = true
      const annos = useAnnotationStore.getState().annotations
      const patches = ids
        .map((id) => {
          const n = shapeRefs.current.get(id)
          const ann = annos.find((x) => x.id === id)
          if (!n || !ann) return null
          const moved = toPage(n)
          return { id, patch: { ...nodeMovePatch(ann, n), ...moved } }
        })
        .filter((p): p is { id: string; patch: Partial<Annotation> } => !!p)
      updateMany(patches)
      return
    }
    const moved = toPage(e.target)
    // Cast: spreading two Partial<Annotation> unions makes TS cross every
    // member with every other, and it gives up once the union is this wide.
    update(a.id, { ...nodeMovePatch(a, e.target), ...moved } as Partial<Annotation>)
  }

  // Resize / rotate patch for one node, resetting Konva's transient scale so
  // the new geometry lives in our model. Group resize also scales text/marks
  // and bakes pen strokes (none of which resize in a single selection).
  function nodeTransformPatch(a: Annotation, node: Konva.Node, anchor = ''): Partial<Annotation> | null {
    const rotation = node.rotation()
    const sx = node.scaleX()
    const sy = node.scaleY()
    if (a.type === 'image' || a.type === 'rect' || a.type === 'redact') {
      const width = Math.max(8, node.width() * sx)
      const height = Math.max(8, node.height() * sy)
      node.scaleX(1)
      node.scaleY(1)
      return { x: node.x(), y: node.y(), width, height, rotation } as Partial<Annotation>
    }
    if (a.type === 'sigfield') {
      // Rendered as a Konva Group (no intrinsic width/height), so derive the new
      // size from the stored box times the live scale.
      const width = Math.max(24, a.width * sx)
      const height = Math.max(16, a.height * sy)
      node.scaleX(1)
      node.scaleY(1)
      return { x: node.x(), y: node.y(), width, height } as Partial<Annotation>
    }
    if (a.type === 'ellipse') {
      const width = Math.max(8, node.width() * sx)
      const height = Math.max(8, node.height() * sy)
      node.scaleX(1)
      node.scaleY(1)
      return {
        x: node.x() - width / 2,
        y: node.y() - height / 2,
        width,
        height,
        rotation
      } as Partial<Annotation>
    }
    if (a.type === 'text') {
      const box = textBoxSize(a)
      // A side handle re-wraps the text at the new width without touching the
      // font. The corners are keepRatio, so they arrive with both scales equal
      // and scale the type itself — carrying any wrap width along so a resized
      // box keeps its shape. (Which handle it was has to come from the
      // Transformer: a corner dragged perfectly horizontally leaves scaleY at 1
      // too, and would otherwise be mistaken for a side handle.)
      const sideOnly = anchor === 'middle-left' || anchor === 'middle-right'
      node.scaleX(1)
      node.scaleY(1)
      if (sideOnly) {
        // Two characters' worth of room is the floor — narrower than that and
        // every word overflows, so the box would stop meaning anything.
        const wrapWidth = Math.max(a.fontSize * 2, box.width * sx)
        return { x: node.x(), y: node.y(), wrapWidth, rotation } as Partial<Annotation>
      }
      const fontSize = Math.max(4, a.fontSize * sy)
      const wrapWidth = a.wrapWidth && a.wrapWidth > 0 ? Math.max(fontSize * 2, a.wrapWidth * sy) : undefined
      return { x: node.x(), y: node.y(), fontSize, wrapWidth, rotation } as Partial<Annotation>
    }
    if (a.type === 'tick' || a.type === 'cross') {
      const size = Math.max(6, a.size * ((sx + sy) / 2))
      node.scaleX(1)
      node.scaleY(1)
      return { x: node.x(), y: node.y(), size, rotation } as Partial<Annotation>
    }
    if (a.type === 'draw') {
      // Bake the node's full transform (translate + scale + rotate) into the
      // stored points, then reset the node to the identity. getTransform maps
      // local -> layer space, which is our unscaled model space.
      const tfm = node.getTransform().copy()
      const pts: number[] = []
      for (let i = 0; i < a.points.length; i += 2) {
        const p = tfm.point({ x: a.points[i], y: a.points[i + 1] })
        pts.push(p.x, p.y)
      }
      node.scaleX(1)
      node.scaleY(1)
      node.rotation(0)
      node.position({ x: 0, y: 0 })
      return { points: pts } as Partial<Annotation>
    }
    return null
  }

  // Commit a group resize / rotate as one history step. Fires from the
  // Transformer itself; per-shape handlers bail out while a group is selected.
  function onGroupTransformEnd() {
    const tr = trRef.current
    if (!tr) return
    if (useAnnotationStore.getState().selectedIds.length <= 1) return
    const annos = useAnnotationStore.getState().annotations
    const patches = tr
      .nodes()
      .map((node) => {
        const ann = annos.find((x) => x.id === node.id())
        const patch = ann ? nodeTransformPatch(ann, node) : null
        return patch ? { id: node.id(), patch } : null
      })
      .filter((p): p is { id: string; patch: Partial<Annotation> } => !!p)
    if (patches.length) updateMany(patches)
    activeAnchorRef.current = ''
    setLiveWrap(null)
    tr.getLayer()?.batchDraw()
  }

  function onShapeTransformEnd(a: Annotation, e: Konva.KonvaEventObject<Event>) {
    // Group transforms are committed once, centrally, by onGroupTransformEnd.
    if (useAnnotationStore.getState().selectedIds.length > 1) return
    const node = e.target
    const rotation = node.rotation()
    if (a.type === 'sigfield') {
      // Group node — size comes from the stored box scaled by the transform.
      const newWidth = Math.max(24, a.width * node.scaleX())
      const newHeight = Math.max(16, a.height * node.scaleY())
      node.scaleX(1)
      node.scaleY(1)
      update(a.id, {
        x: node.x(),
        y: node.y(),
        width: newWidth,
        height: newHeight
      } as Partial<Annotation>)
    } else if (a.type === 'image' || a.type === 'rect' || a.type === 'redact') {
      const newWidth = Math.max(8, node.width() * node.scaleX())
      const newHeight = Math.max(8, node.height() * node.scaleY())
      node.scaleX(1)
      node.scaleY(1)
      update(a.id, {
        x: node.x(),
        y: node.y(),
        width: newWidth,
        height: newHeight,
        rotation
      } as Partial<Annotation>)
    } else if (a.type === 'ellipse') {
      // Konva Ellipse.width()/height() are 2× the radii, and its x/y is the
      // centre — convert back to the stored top-left bbox.
      const newWidth = Math.max(8, node.width() * node.scaleX())
      const newHeight = Math.max(8, node.height() * node.scaleY())
      node.scaleX(1)
      node.scaleY(1)
      update(a.id, {
        x: node.x() - newWidth / 2,
        y: node.y() - newHeight / 2,
        width: newWidth,
        height: newHeight,
        rotation
      } as Partial<Annotation>)
    } else if (a.type === 'text') {
      // Corners scale the type, sides re-wrap — nodeTransformPatch works out
      // which from the scales Konva left behind (and resets them).
      const patch = nodeTransformPatch(a, node, activeAnchorRef.current)
      endTextTransform(node)
      if (patch) update(a.id, patch)
    } else if (a.type === 'tick' || a.type === 'cross') {
      // The corners scale the mark — nodeTransformPatch turns that into its size.
      const patch = nodeTransformPatch(a, node)
      if (patch) update(a.id, patch)
    }
  }

  // Live side-drag on a text box: the Transformer stretches the whole group, so
  // undo that stretch on the runs and re-flow them into the width the handle is
  // at. Corner drags are left alone — there the stretch IS the preview, because
  // the corners scale the font. Nothing is written to the store until
  // transformend, so a drag stays one undo step.
  function onTextTransform(a: Annotation, e: Konva.KonvaEventObject<Event>) {
    if (a.type !== 'text') return
    const node = e.target as Konva.Group
    const anchor = trRef.current?.getActiveAnchor() ?? ''
    if (anchor) activeAnchorRef.current = anchor
    const sx = node.scaleX() || 1
    const runsGroup = node.findOne<Konva.Group>('.' + TEXT_RUNS_GROUP)
    if (anchor !== 'middle-left' && anchor !== 'middle-right') {
      runsGroup?.scaleX(1)
      if (liveWrap) setLiveWrap(null)
      return
    }
    runsGroup?.scaleX(1 / sx)
    const width = Math.max(a.fontSize * 2, textBoxSize(a).width * sx)
    if (!liveWrap || liveWrap.id !== a.id || Math.abs(liveWrap.width - width) > 0.01) {
      setLiveWrap({ id: a.id, width })
    }
  }

  function endTextTransform(node: Konva.Node) {
    ;(node as Konva.Group).findOne<Konva.Group>('.' + TEXT_RUNS_GROUP)?.scaleX(1)
    activeAnchorRef.current = ''
    setLiveWrap(null)
  }

  function commitEdit(runs: TextRun[]) {
    if (!editingAnnotation) return
    const plain = runsToPlainText(runs)
    // An empty text box is nothing and goes; an empty sticky note is still a
    // note (left to write on later), so it stays.
    if (!plain.trim() && !editingAnnotation.note) {
      remove(editingAnnotation.id)
    } else {
      // Uniform, unstyled text collapses back to a plain `text` (no runs) to
      // keep the model minimal; anything styled stores the runs. Either way the
      // whole-annotation style flags are cleared — the runs (or their absence)
      // are now authoritative, so a stale flag can't double-apply.
      const styled = runs.length > 1 || (runs[0] && runHasStyle(runs[0]))
      update(editingAnnotation.id, {
        text: plain,
        runs: styled ? runs : undefined,
        bold: undefined,
        italic: undefined,
        underline: undefined,
        link: undefined
      } as Partial<Annotation>)
    }
    setEditingId(null)
  }

  // Double-clicking a word with the Select tool is a request to read the PDF's
  // own text, not to edit the page: switch to Select text and highlight that
  // word, the way a double-click does everywhere else. Only empty page space
  // counts — a double-click that lands ON an annotation belongs to it.
  //
  // The word can only be selected once the text layer exists (it is empty while
  // Select is active), so the point is parked for TextSelectLayer to consume
  // after it renders — see lib/wordSelect.
  function onDblClick(e: Konva.KonvaEventObject<MouseEvent>) {
    if (tool !== 'select' || editingId) return
    if (e.target !== e.target.getStage()) return
    requestWordSelect(pageIndex, e.evt.clientX, e.evt.clientY, tool)
    // Matches the toolbar's own Select-text option: an annotation selection
    // would keep its handles floating over the text being read.
    setSelected(null)
    setTool('selecttext')
  }

  // Dragging is off while a pinch is running, so a second finger can never
  // turn a zoom into a zoom-plus-drag.
  const selectable = tool === 'select' && !pinching
  const cursor =
    tool === 'hand' ? 'grab' :
    tool === 'marquee' ? 'crosshair' :
    // 'selecttext' is handled by the TextSelectLayer on top (cursor: text); this
    // is just the fallback for the Stage underneath.
    tool === 'selecttext' ? 'text' :
    (tool === 'select' || tool === 'form') ? 'default' :
    tool === 'signature' && activeSignature ? 'none' :
    'crosshair'
  // The marquee tool reserves drags for the selection box, so the page must
  // not scroll under the gesture (touchAction: none). Select/hand/form and the
  // passive selecttext tool keep panning (both axes) + pinch-zoom available.
  //
  // ⚠️ The one-shot placement tools (text/tick/cross/signature/image) belong on
  // the panning side too. They need a TAP, not a drag, so reserving the gesture
  // bought nothing and cost everything: with Text active the page could not be
  // scrolled at all, and the swipe that tried left a stray text box behind.
  // Only the tools that genuinely draw through a drag keep 'none'.
  //
  // ⚠️ SELECT AREA IS ON THE PANNING SIDE ON TOUCH, and it is the exception
  // that proves that rule rather than a hole in it. It does genuinely draw
  // through a drag — but unlike the drawing tools, a reader reaches for it in
  // the middle of a document they still need to move around, and reserving the
  // gesture left them unable to move it at all (see MARQUEE_HOLD_MS). So on a
  // finger it keeps `pan-x pan-y pinch-zoom` and wins the gesture back per-gesture,
  // with a press-and-hold, instead of taking it for the whole tool. A mouse or
  // a pen has no such conflict, so on a fine pointer it stays reserved.
  const dragDrawTool =
    tool === 'draw' || tool === 'highlight' || tool === 'rect' || tool === 'ellipse' ||
    tool === 'redact' || tool === 'line' || tool === 'sigfield' ||
    (tool === 'marquee' && !coarsePointer)
  // ⚠️ `pan-x` as well as `pan-y`. With only `pan-y`, Chrome on Android
  // refuses to scroll sideways from a swipe that STARTS on the page — so a
  // document zoomed wider than the screen could only be moved left and right
  // by landing the finger in the grey margin, which at any real zoom there is
  // none of. Nothing on the panning side needs a horizontal drag for itself:
  // Select-area wins its gesture back per-gesture with a hold (see the
  // touchmove listener), not through this property, and a drag on an
  // annotation is claimed by Konva cancelling the touchmove, on either axis.
  // …and, with a pen in the hand, the freehand tools too: the finger moves
  // the page and the pen draws (see PENCIL_FINGER_SCROLL).
  const fingerMovesPage = PENCIL_FINGER_SCROLL && penInHand && (tool === 'draw' || tool === 'highlight' || redactFreehand)
  const touchAction = dragDrawTool && !fingerMovesPage ? 'none' : 'pan-x pan-y pinch-zoom'

  // Mirrors the drop sizing above (cap included) so the ghost under the cursor
  // is exactly what gets placed.
  const ghostSig = activeSignature
    ? fitPlacement(
        160 / scale,
        ((160 / scale) * activeSignature.height) / activeSignature.width,
        pageW,
        pageH
      )
    : { width: 0, height: 0 }
  const ghostSigWidth = ghostSig.width
  const ghostSigHeight = ghostSig.height

  // Recomputed after every render that could move, resize, recolour or
  // retype a note; skipped when nothing about the overhanging notes changed.
  useEffect(() => {
    const out: typeof overhangs = []
    const keys: string[] = []
    for (const a of annotations) {
      if (a.type !== 'text' || !a.note || a.id === draggingId) continue
      const node = shapeRefs.current.get(a.id)
      if (!node) continue
      const r = node.getClientRect({ skipShadow: true })
      if (r.x >= -0.5 && r.y >= -0.5 && r.x + r.width <= width + 0.5 && r.y + r.height <= height + 0.5) continue
      // Whole pixels, so the picture's pixels sit exactly on the Stage's —
      // a fractional left blurred it and left a seam at the page edge.
      const raw = node.getClientRect()
      const fx = Math.floor(raw.x), fy = Math.floor(raw.y)
      const full = { x: fx, y: fy, width: Math.ceil(raw.x + raw.width) - fx, height: Math.ceil(raw.y + raw.height) - fy }
      const key = `${a.id}:${Math.round(r.x)}:${Math.round(r.y)}:${Math.round(r.width)}:${Math.round(r.height)}`
      keys.push(key)
      out.push({
        id: a.id,
        src: '',
        left: full.x,
        top: full.y,
        width: full.width,
        height: full.height,
        card: { left: r.x, top: r.y, width: r.width, height: r.height },
        square: !a.rotation
      })
    }
    // The picture is only re-taken when something drawn could have changed.
    const key = keys.join('|') + `#${scale}#${editingId ?? ''}#${noteDraft ? noteDraft.runs.length + runsToPlainText(noteDraft.runs) : ''}#` +
      out.map((o) => { const a = annotations.find((x) => x.id === o.id) as TextAnnotation; return `${a.text}${a.note}${a.noteCentre}${a.noteFit}${a.fontSize}${a.color}` }).join('|')
    if (key === overhangKey.current) return
    overhangKey.current = key
    const ratio = window.devicePixelRatio || 1
    for (const o of out) {
      const node = shapeRefs.current.get(o.id)!
      o.src = node.toDataURL({ pixelRatio: ratio, x: o.left, y: o.top, width: o.width, height: o.height })
    }
    setOverhangs(out)
  })

  // Where an overhang picture goes, and its clip: everything in its box EXCEPT
  // the page (evenodd), so only what hangs past the edge shows or takes presses.
  function overhangBox(o: { left: number; top: number; width: number; height: number }) {
    const px = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`
    // The hole is the page less a pixel all round: the picture overlaps the
    // Stage by that pixel (identical pixels, so it can't be seen) instead of
    // two anti-aliased edges meeting in a faint seam.
    const x0 = px(1 - o.left, o.width), y0 = px(1 - o.top, o.height)
    const x1 = px(width - 1 - o.left, o.width), y1 = px(height - 1 - o.top, o.height)
    return {
      left: `${o.left}px`,
      top: `${o.top}px`,
      clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0})`
    }
  }

  // A press on the part of a note outside the page. Under a few pixels of
  // movement it is a click (select it; open it if folded); past that it moves
  // the note — the Konva node and this picture, live — and the drop is ONE
  // update, so one undo puts it back.
  //
  // ⚠️ Not `node.startDrag()`. Handing a press that Konva never saw to its
  // drag made a plain click jump the note ~100pt and left the drag half-open
  // (draggingId never cleared), so the overhang stopped being drawn and
  // double-click stopped editing for the rest of the session (2026-10-18).
  function grabOverhang(id: string, e: React.PointerEvent<HTMLDivElement>) {
    if (tool !== 'select' || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const el = e.currentTarget
    const o = overhangs.find((x) => x.id === id)
    const node = shapeRefs.current.get(id)
    const a = useAnnotationStore.getState().annotations.find((x) => x.id === id)
    if (!o || !node || !a || a.type !== 'text') return
    el.setPointerCapture(e.pointerId)
    const start = { x: e.clientX, y: e.clientY }
    const from = { x: a.x, y: a.y }
    let moved = false
    const at = (ev: PointerEvent) => ({ dx: ev.clientX - start.x, dy: ev.clientY - start.y })
    const move = (ev: PointerEvent) => {
      last = ev
      const { dx, dy } = at(ev)
      if (!moved && Math.hypot(dx, dy) < 4) return
      if (!moved) {
        moved = true
        setSelected(id)
        setOverhangMoving(id)
      }
      node.position({ x: from.x + dx / scale, y: from.y + dy / scale })
      node.getLayer()?.batchDraw()
      Object.assign(el.style, overhangBox({ ...o, left: o.left + dx, top: o.top + dy }))
    }
    let ended = false
    let last: PointerEvent | null = null
    const end = (ev: PointerEvent) => {
      if (ended) return
      ended = true
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      el.removeEventListener('lostpointercapture', end)
      if (el.hasPointerCapture(ev.pointerId)) el.releasePointerCapture(ev.pointerId)
      setOverhangMoving(null)
      // ⚠️ A capture lost without a pointerup (WebKit can drop it when the
      // element moves under the finger) still ends the move, where the finger
      // last was — otherwise the note stayed drawn where it went but stored
      // where it came from.
      if (ev.type === 'lostpointercapture' && last) ev = last
      if (!moved) {
        onShapeClick(id)
        return
      }
      if (ev.type === 'pointercancel') {
        node.position(from)
        node.getLayer()?.batchDraw()
        Object.assign(el.style, overhangBox(o))
        return
      }
      const { dx, dy } = at(ev)
      update(id, { x: from.x + dx / scale, y: from.y + dy / scale } as Partial<Annotation>)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    el.addEventListener('lostpointercapture', end)
  }

  // The Transformer's right-hand handles of a note whose right edge hangs past
  // the page: the page's Stage cuts Konva's own off, so these stand in for
  // them and do what they do — the side re-wraps (width), a corner scales the
  // card and its words together, the opposite corner staying put. Live as
  // quiet updates; the release is ONE undo step from where it started.
  function dragOverhangHandle(id: string, kind: 'tr' | 'mr' | 'br', e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const el = e.currentTarget
    const a = useAnnotationStore.getState().annotations.find((x) => x.id === id)
    if (!a || a.type !== 'text') return
    el.setPointerCapture(e.pointerId)
    const startX = e.clientX
    const box = textBoxSize(a)
    const original: Partial<TextAnnotation> = { x: a.x, y: a.y, fontSize: a.fontSize, wrapWidth: a.wrapWidth }
    const patchAt = (clientX: number): Partial<TextAnnotation> => {
      const w = box.width + (clientX - startX) / scale
      if (kind === 'mr') return { wrapWidth: Math.max(a.fontSize * 2, w) }
      const k = Math.max(0.1, w / box.width)
      const fontSize = Math.max(4, a.fontSize * k)
      const wrapWidth = a.wrapWidth && a.wrapWidth > 0 ? Math.max(fontSize * 2, a.wrapWidth * k) : undefined
      return kind === 'tr' ? { fontSize, wrapWidth, y: a.y + box.height - box.height * k } : { fontSize, wrapWidth }
    }
    const move = (ev: PointerEvent) => quietUpdateMany([{ id, patch: patchAt(ev.clientX) as Partial<Annotation> }])
    const end = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      if (el.hasPointerCapture(ev.pointerId)) el.releasePointerCapture(ev.pointerId)
      quietUpdateMany([{ id, patch: original as Partial<Annotation> }])
      if (ev.type === 'pointerup' && ev.clientX !== startX) update(id, patchAt(ev.clientX) as Partial<Annotation>)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }

  return (
    <>
      <Stage
        ref={stageRef}
        width={width}
        height={height}
        scaleX={scale}
        scaleY={scale}
        style={{
          position: 'absolute',
          inset: 0,
          cursor,
          touchAction,
          // A press-and-hold is a gesture here (the selection box), so iOS
          // must not answer it with its own: the callout, or the text
          // selection loupe reaching for the page's words underneath.
          ...(coarsePointer ? { WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' } : {})
        }}
        onPointerDown={onPointerDown}
        onDblClick={onDblClick}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={onPointerLeaveStage}
      >
        <Layer>
          {annotations.map((a) => {
            const common = {
              id: a.id,
              draggable: selectable,
              onClick: (e: Konva.KonvaEventObject<MouseEvent>) => onShapeClick(a.id, e),
              onTap: (e: Konva.KonvaEventObject<TouchEvent>) => onShapeClick(a.id, e),
              onDragStart: () => onShapeDragStart(a),
              onDragMove: (e: Konva.KonvaEventObject<DragEvent>) =>
                onShapeDragMove(a, e),
              onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) =>
                onShapeDragEnd(a, e),
              onTransformEnd: (e: Konva.KonvaEventObject<Event>) =>
                onShapeTransformEnd(a, e),
              ref: shapeRefSetter(a.id)
            }

            switch (a.type) {
              case 'draw': {
                // Mid-drag, render the line through the grabber's live endpoint
                // so it tracks the handle before the move is committed.
                const points =
                  lineDrag && lineDrag.id === a.id
                    ? a.points.map((v, i) =>
                        i === lineDrag.index * 2
                          ? lineDrag.x
                          : i === lineDrag.index * 2 + 1
                            ? lineDrag.y
                            : v
                      )
                    : a.points
                return (
                  <Line
                    key={a.id}
                    {...common}
                    x={0}
                    y={0}
                    points={points}
                    stroke={a.color}
                    strokeWidth={a.strokeWidth}
                    opacity={a.opacity ?? 1}
                    lineCap="round"
                    lineJoin="round"
                    tension={0.4}
                    hitStrokeWidth={Math.max(20, a.strokeWidth + 14)}
                  />
                )
              }
              case 'text': {
                if (a.note && a.noteFolded) {
                  // A folded sticky note: a little card of its paper with a
                  // turned-down corner and three lines of "writing" in its
                  // colour. The export draws the same icon (lib/export
                  // `foldedNoteIcon`), so it looks alike in every reader.
                  const s = NOTE_FOLDED_SIZE
                  const fold = s * 0.32
                  return (
                    <Group key={a.id} {...common} x={a.x} y={a.y} rotation={a.rotation ?? 0}>
                      <Line
                        points={[0, 0, s, 0, s, s - fold, s - fold, s, 0, s]}
                        closed
                        fill={notePaper(a.note)}
                        stroke={a.note}
                        strokeWidth={1}
                        lineJoin="round"
                        shadowColor="#0f172a"
                        shadowOpacity={0.18}
                        shadowBlur={4}
                        shadowOffsetY={1}
                      />
                      <Line points={[s, s - fold, s - fold, s - fold, s - fold, s]} closed fill={a.note} opacity={0.55} listening={false} />
                      {[0.3, 0.5, 0.7].map((f, i) => (
                        <Line
                          key={f}
                          points={[s * 0.2, s * f, s * (i === 2 ? 0.55 : 0.8), s * f]}
                          stroke={a.note}
                          strokeWidth={1.4}
                          lineCap="round"
                          listening={false}
                        />
                      ))}
                    </Group>
                  )
                }
                // Rendered as a Group of per-run Text nodes, positioned by the
                // shared layout (measured widths give each run's x offset, and
                // a wrapWidth splits them across lines), so bold / italic /
                // underline / link can vary within the text. Events bubble from
                // the child Texts up to the Group's shared handlers.
                const cssFamily = FONT_STACK[a.fontFamily ?? 'sans']
                // Mid side-drag the committed wrapWidth is still the old one, so
                // lay out against the width the handle is currently at.
                const wrapShown = liveWrap && liveWrap.id === a.id ? { ...a, wrapWidth: liveWrap.width } : a
                // A note being typed on follows the draft, so its card grows
                // (or its fitted words shrink) as the words go in.
                const shown = noteDraft && noteDraft.id === a.id ? { ...wrapShown, runs: noteDraft.runs, text: runsToPlainText(noteDraft.runs) } : wrapShown
                const lines = layoutText(shown)
                const box = textBoxSize(shown)
                // A note places its lines itself: centred or not, at its fitted
                // size or its own (lib/textLayout noteLayout).
                const nl = a.note ? noteLayout(shown) : null
                return (
                  <Group
                    key={a.id}
                    {...common}
                    x={a.x}
                    y={a.y}
                    rotation={a.rotation ?? 0}
                    // A note's card stays up while it's typed on; only its
                    // words make way for the editor.
                    visible={!!a.note || a.id !== editingId}
                    onTransform={(e) => onTextTransform(a, e)}
                    onDblClick={() => onTextDblClick(a)}
                    onDblTap={() => onTextDblClick(a)}
                  >
                    {/* Invisible sizing rect. A Group has no intrinsic size, so
                        without this the Transformer's box would hug the INK —
                        for a wrapped box whose last line is short, dragging the
                        side handle would then scale from the ink width and the
                        wrap width would creep on every drag. Non-listening, so
                        it doesn't widen the clickable area. */}
                    {a.note ? (
                      // A sticky note's card IS its box (see textBoxSize), so
                      // the Transformer and every resize see the card.
                      <Rect
                        x={0}
                        y={0}
                        width={box.width}
                        height={box.height}
                        fill={notePaper(a.note)}
                        cornerRadius={2}
                        shadowColor="#0f172a"
                        shadowOpacity={0.18}
                        shadowBlur={6}
                        shadowOffsetY={2}
                        // The whole card is the handle, not just its words:
                        // a new note has none, so there'd be nothing to grab.
                      />
                    ) : (
                      <Rect x={0} y={0} width={box.width} height={box.height} listening={false} />
                    )}
                    {/* The runs live one level down so a side drag can undo the
                        Transformer's horizontal stretch on them (see
                        onTextTransform) — the box follows the handle while the
                        letters keep their shape and re-flow into it. */}
                    <Group
                      name={TEXT_RUNS_GROUP}
                      visible={a.id !== editingId}
                    >
                      {lines.map((line, li) =>
                        line.runs.map((run, i) => (
                          <Text
                            key={`${li}:${i}`}
                            x={(nl ? nl.lineX[li] : 0) + run.x}
                            y={nl ? nl.top + li * nl.fontSize * LINE_HEIGHT : li * a.fontSize * LINE_HEIGHT}
                            text={run.text}
                            fill={a.color}
                            fontSize={nl ? nl.fontSize : a.fontSize}
                            fontFamily={cssFamily}
                            fontStyle={runFontStyle(run)}
                            // A link is drawn as the export draws it: an
                            // underline in the text's own colour. Styling only
                            // — it is not clickable on the canvas.
                            textDecoration={runUnderlined(run) ? 'underline' : ''}
                          />
                        ))
                      )}
                    </Group>
                  </Group>
                )
              }
              case 'rect':
                return (
                  <Rect
                    key={a.id}
                    {...common}
                    x={a.x}
                    y={a.y}
                    rotation={a.rotation ?? 0}
                    width={a.width}
                    height={a.height}
                    fill={a.filled ? a.color : undefined}
                    stroke={a.color}
                    strokeWidth={a.filled ? 0 : 2}
                  />
                )
              case 'ellipse':
                // Konva Ellipse is centre-anchored; we store a top-left bbox.
                return (
                  <Ellipse
                    key={a.id}
                    {...common}
                    x={a.x + a.width / 2}
                    y={a.y + a.height / 2}
                    rotation={a.rotation ?? 0}
                    radiusX={a.width / 2}
                    radiusY={a.height / 2}
                    fill={a.filled ? a.color : undefined}
                    stroke={a.color}
                    strokeWidth={a.filled ? 0 : 2}
                  />
                )
              case 'redact': {
                const hex = redactFillHex(a.fill)
                const pale = isPaleFill(hex)
                // The label says out loud what the box is FOR. A plain black
                // rectangle is indistinguishable from a filled shape, and the
                // difference between them is the whole point: one hides pixels,
                // the other deletes the text underneath on export. It is drawn
                // here and nowhere else, so it can never reach the exported
                // file — `rasterizePageWithRedacts` paints the block alone.
                //
                // A sibling rather than a Group wrapping both: `common` carries
                // the Transformer ref, and the resize handler reads width() /
                // height() off that node — a Group reports neither.
                const hint = redactHintGeom(a, pale, t('annotate.redact.hint'), a.shape === 'ellipse')
                const block = {
                  ...common,
                  x: a.x,
                  y: a.y,
                  width: a.width,
                  height: a.height,
                  // A resize scales this node live and only commits the new
                  // size on transformend, so the caption needs dragging
                  // along frame by frame here too — same as onShapeDragMove.
                  onTransform: (e: Konva.KonvaEventObject<Event>) => syncRedactHint(a.id, e.target),
                  fill: hex,
                  // A pale redaction blanks a white page, so without a hint it
                  // would be invisible in the editor — outline it (the border is
                  // editor-only; export bakes a clean fill).
                  stroke: pale ? '#94a3b8' : undefined,
                  strokeWidth: pale ? 1 : 0
                }
                return (
                  <Fragment key={a.id}>
                    {a.shape === 'stroke' ? (
                      // Only the stroke: the box is its bounds, and only the
                      // ink takes presses (the hit canvas draws the same path).
                      <Shape
                        {...block}
                        fill={undefined}
                        stroke={undefined}
                        strokeWidth={0}
                        redactPoints={a.points}
                        redactInk={hex}
                        redactLine={a.strokeWidth ?? 1}
                        sceneFunc={strokeInBox}
                        hitFunc={strokeInBoxHit}
                      />
                    ) : a.shape === 'ellipse'
                      ? <Shape {...block} sceneFunc={ellipseInBox} />
                      : <Rect {...block} />}
                    <Text
                      ref={redactHintRefSetter(a.id)}
                      listening={false}
                      x={hint.x}
                      y={hint.y}
                      width={hint.width}
                      height={hint.height}
                      text={t('annotate.redact.hint')}
                      fontSize={hint.fontSize}
                      fontFamily={FONT_STACK.sans}
                      fill={hint.fill}
                      opacity={0.85}
                      align={hint.align}
                      verticalAlign={hint.verticalAlign}
                      wrap="none"
                      ellipsis
                    />
                  </Fragment>
                )
              }
              case 'tick': {
                const s = a.size
                return (
                  <Group key={a.id} {...common} x={a.x} y={a.y} rotation={a.rotation ?? 0}>
                    <Line
                      points={[0, s * 0.55, s * 0.35, s * 0.9, s, s * 0.1]}
                      stroke={a.color}
                      strokeWidth={3.5}
                      lineCap="round"
                      lineJoin="round"
                      hitStrokeWidth={24}
                    />
                  </Group>
                )
              }
              case 'cross': {
                const s = a.size
                return (
                  <Group key={a.id} {...common} x={a.x} y={a.y} rotation={a.rotation ?? 0}>
                    <Line
                      points={[0, 0, s, s]}
                      stroke={a.color}
                      strokeWidth={3.5}
                      lineCap="round"
                      hitStrokeWidth={20}
                    />
                    <Line
                      points={[s, 0, 0, s]}
                      stroke={a.color}
                      strokeWidth={3.5}
                      lineCap="round"
                      hitStrokeWidth={20}
                    />
                  </Group>
                )
              }
              case 'image':
                return (
                  <SignatureImage
                    key={a.id}
                    a={a}
                    shapeRef={shapeRefSetter(a.id)}
                    draggable={selectable}
                    onClick={(e) => onShapeClick(a.id, e)}
                    onDblClick={() => openSigEditor(a.id)}
                    onDragStart={() => onShapeDragStart(a)}
                    onDragMove={(e) => onShapeDragMove(a, e)}
                    onDragEnd={(e) => onShapeDragEnd(a, e)}
                    onTransformEnd={(e) => onShapeTransformEnd(a, e)}
                  />
                )
              case 'sigfield':
                return (
                  <SigField
                    key={a.id}
                    a={a}
                    scale={scale}
                    common={common}
                    armed={armedSigfieldId === a.id}
                    onDblClick={() => openSigEditor(a.id)}
                    extrasRef={sigExtrasRefSetter(a.id)}
                    onLiveGeometry={(node) => syncSigExtras(a.id, node)}
                  />
                )
              default:
                return null
            }
          })}

          {/* ⚠️ Widths over `scale`, as the stroke is saved (onPointerUp) and as
              the redact stroke below already was: the stage is scaled, so a
              bare display-pixel width drew the live stroke `scale` times too
              wide or too thin, and it jumped to its real size on release
              (James, 2026-10-19: "the highlighter preview doesn't match its
              size"). */}
          {currentLine && tool === 'draw' && (
            <Line
              ref={liveStrokeRef}
              listening={false}
              points={currentLine}
              stroke={color}
              strokeWidth={strokeWidth / scale}
              lineCap="round"
              lineJoin="round"
              tension={0.4}
            />
          )}
          {currentLine && tool === 'highlight' && (
            <Line
              ref={liveStrokeRef}
              listening={false}
              points={currentLine}
              stroke={color}
              strokeWidth={highlightWidth / scale}
              opacity={HIGHLIGHT_OPACITY}
              lineCap="round"
              lineJoin="round"
              tension={0.4}
            />
          )}
          {currentLine && tool === 'line' && (
            <Line
              listening={false}
              points={currentLine}
              stroke={color}
              strokeWidth={strokeWidth / scale}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {currentLine && tool === 'rect' && (() => {
            const [x1, y1, x2, y2] = currentLine
            return (
              <Rect
                listening={false}
                x={Math.min(x1, x2)}
                y={Math.min(y1, y2)}
                width={Math.abs(x2 - x1)}
                height={Math.abs(y2 - y1)}
                stroke={color}
                strokeWidth={2}
                dash={[6, 4]}
              />
            )
          })()}
          {currentLine && tool === 'ellipse' && (() => {
            const [x1, y1, x2, y2] = currentLine
            const w = Math.abs(x2 - x1)
            const h = Math.abs(y2 - y1)
            return (
              <Ellipse
                listening={false}
                x={Math.min(x1, x2) + w / 2}
                y={Math.min(y1, y2) + h / 2}
                radiusX={w / 2}
                radiusY={h / 2}
                stroke={color}
                strokeWidth={2}
                dash={[6, 4]}
              />
            )
          })()}
          {currentLine && redactFreehand && (
            <Line
              ref={liveStrokeRef}
              listening={false}
              points={currentLine}
              stroke={color}
              strokeWidth={redactWidth / scale}
              opacity={0.7}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {currentLine && tool === 'redact' && !redactFreehand && (() => {
            const [x1, y1, x2, y2] = currentLine
            const pale = isPaleFill(color)
            return (
              <Rect
                listening={false}
                x={Math.min(x1, x2)}
                y={Math.min(y1, y2)}
                width={Math.abs(x2 - x1)}
                height={Math.abs(y2 - y1)}
                fill={color}
                stroke={pale ? '#94a3b8' : undefined}
                strokeWidth={pale ? 1 : 0}
                opacity={0.7}
              />
            )
          })()}

          {currentLine && tool === 'sigfield' && (() => {
            const [x1, y1, x2, y2] = currentLine
            return (
              <Rect
                listening={false}
                x={Math.min(x1, x2)}
                y={Math.min(y1, y2)}
                width={Math.abs(x2 - x1)}
                height={Math.abs(y2 - y1)}
                fill="rgba(234,88,12,0.06)"
                stroke="#ea580c"
                strokeWidth={1.5}
                dash={[6, 4]}
              />
            )
          })()}

          {tool === 'signature' && activeSignature && hoverPos && pendingExtras.length === 0 && (
            <SignatureGhost
              src={activeSignature.dataUrl}
              x={hoverPos.x - ghostSigWidth / 2}
              y={hoverPos.y - ghostSigHeight / 2}
              width={ghostSigWidth}
              height={ghostSigHeight}
            />
          )}

          {/* Same preview for a picture waiting to be placed — an uploaded
              image or a QR code, which arm the same tool and land the same
              way, so they get the same ghost. */}
          {tool === 'image' && uploadedImageSrc && hoverPos && (
            <ImageGhost
              src={uploadedImageSrc}
              x={hoverPos.x}
              y={hoverPos.y}
              scale={scale}
              pageW={pageW}
              pageH={pageH}
            />
          )}

          {/* While placing separate name/date pieces, preview the next piece's
              text at the cursor so the user knows what they're dropping. */}
          {tool === 'signature' && pendingExtras.length > 0 && hoverPos && (
            <Text
              listening={false}
              x={hoverPos.x}
              y={hoverPos.y}
              text={pendingExtras[0].text}
              fontSize={fontSize / scale}
              fontFamily={FONT_STACK.sans}
              fill={pendingExtras[0].color}
              opacity={0.65}
            />
          )}

          {marquee && (() => {
            const x = Math.min(marquee.x1, marquee.x2)
            const y = Math.min(marquee.y1, marquee.y2)
            return (
              <Rect
                listening={false}
                x={x}
                y={y}
                width={Math.abs(marquee.x2 - marquee.x1)}
                height={Math.abs(marquee.y2 - marquee.y1)}
                fill="#ea580c"
                opacity={0.08}
                stroke="#ea580c"
                strokeWidth={1}
                dash={[4, 3]}
              />
            )
          })()}

          {/* The hold landed and the box is now following the finger — said on
              the page, because until the finger moves the marquee above is a
              zero-sized rectangle and a press-and-hold that produced no visible
              answer is indistinguishable from one that missed. Sized in display
              pixels (÷ scale) so it stays a fingertip at every zoom. */}
          {marqueeAnchor && (
            <Ellipse
              listening={false}
              x={marqueeAnchor.x}
              y={marqueeAnchor.y}
              radiusX={9 / scale}
              radiusY={9 / scale}
              fill="#ea580c"
              opacity={0.25}
              stroke="#ea580c"
              strokeWidth={1.5 / scale}
            />
          )}

          {(() => {
            const single = !isMulti && selectedOnPage.length === 1 ? selectedOnPage[0] : null
            // In a multi-selection the group box always offers resize + rotate;
            // for a single object it follows that object's own capabilities.
            const resizable = isMulti ? true : single ? isResizable(single) : false
            // Redactions are baked as axis-aligned black boxes (the export
            // rasteriser ignores rotation), so don't offer a rotate handle
            // that would silently do nothing.
            // Redactions and signature-request boxes are baked axis-aligned on
            // export, so a rotate handle would silently do nothing.
            const nonRotatable = (a: Annotation) => a.type === 'redact' || a.type === 'sigfield'
            const rotatable = isMulti
              ? !selectedOnPage.some(nonRotatable)
              : single
                ? !nonRotatable(single)
                : true
            return (
              <Transformer
                ref={trRef}
                onTransformEnd={onGroupTransformEnd}
                // Both handles go dead during a pinch, so a second finger
                // can't turn a zoom into a zoom-plus-resize.
                rotateEnabled={rotatable && !pinching}
                resizeEnabled={resizable && !pinching}
                // Text corners scale the whole box (font included), so they
                // have to stay proportional — the side handles are the ones
                // that change width alone, by re-wrapping.
                // A tick or cross has one size, not a width and a height, so
                // its corners stay proportional too.
                keepRatio={
                  !isMulti &&
                  (single?.type === 'image' ||
                    single?.type === 'text' ||
                    single?.type === 'tick' ||
                    single?.type === 'cross')
                }
                // Bigger rotate arm + anchors on touch so they clear the finger
                // and are easy to grab; desktop keeps the compact sizing.
                rotateAnchorOffset={coarsePointer ? 40 : 28}
                enabledAnchors={resizable && !pinching ? anchorsFor(isMulti ? null : single) : []}
                borderStroke="#ea580c"
                borderStrokeWidth={1.5}
                borderDash={[6, 4]}
                anchorStroke="#ea580c"
                anchorFill="#ffffff"
                anchorSize={coarsePointer ? 18 : 9}
                anchorCornerRadius={2}
                boundBoxFunc={(_oldBox, newBox) => {
                  if (newBox.width < 12 || newBox.height < 12) return _oldBox
                  return newBox
                }}
              />
            )
          })()}

          {(() => {
            const selected = annotations.find((a) => a.id === selectedId)
            // Only draw annotations still rely on the custom dashed halo
            // (Konva's Transformer covers every other type). Lines use endpoint
            // grabbers instead, so they skip the halo. Skip while the user is
            // moving the shape so the box doesn't lag behind.
            if (!selected || selected.type !== 'draw' || isLine(selected) || editingId) return null
            if (draggingId === selected.id) return null
            const bbox = getAnnotationBBox(selected)
            return (
              <Rect
                listening={false}
                x={bbox.x}
                y={bbox.y}
                width={bbox.width}
                height={bbox.height}
                stroke="#ea580c"
                strokeWidth={1.5}
                dash={[6, 4]}
                cornerRadius={4}
              />
            )
          })()}

          {(() => {
            // Endpoint grabbers for a selected line — the same white-square
            // anchors Konva's Transformer puts on a box, but one per line end so
            // each can be repositioned independently. Sizes are divided by scale
            // to stay a constant on-screen size at any zoom.
            const selected = annotations.find((a) => a.id === selectedId)
            if (!selected || selected.type !== 'draw' || !isLine(selected) || editingId) return null
            if (draggingId === selected.id) return null
            const live =
              lineDrag && lineDrag.id === selected.id
                ? selected.points.map((v, i) =>
                    i === lineDrag.index * 2
                      ? lineDrag.x
                      : i === lineDrag.index * 2 + 1
                        ? lineDrag.y
                        : v
                  )
                : selected.points
            const size = (coarsePointer ? 18 : 11) / scale
            const indices: (0 | 1)[] = [0, 1]
            return (
              <>
                {indices.map((index) => (
                  <Rect
                    key={index}
                    name="lineAnchor"
                    x={live[index * 2]}
                    y={live[index * 2 + 1]}
                    offsetX={size / 2}
                    offsetY={size / 2}
                    width={size}
                    height={size}
                    cornerRadius={2 / scale}
                    fill="#ffffff"
                    stroke="#ea580c"
                    strokeWidth={1.5 / scale}
                    draggable
                    hitStrokeWidth={(coarsePointer ? 12 : 8) / scale}
                    onDragMove={(e) => onLineAnchorDragMove(selected, index, e)}
                    onDragEnd={(e) => onLineAnchorDragEnd(selected, index, e)}
                  />
                ))}
              </>
            )
          })()}
        </Layer>
      </Stage>
      {/* The dragged shape, drawn over every page once it crosses its own
          page's edge — see dragClient. Fixed to the viewport because that is
          the space the pointer and the page rects are measured in. */}
      {dragGhost && (() => {
        // ⚠️ On the page, not `position: fixed` on <body>: with the iPhone's
        // keyboard up the web view is scrolled, and a fixed copy placed from
        // getBoundingClientRect landed a keyboard's height away from the note
        // — the note showed twice (James, 2026-10-18, dragging a note being
        // typed on). Placed like a resting note's overhang, above the
        // neighbouring pages, and clipped to everything EXCEPT its own page,
        // where the canvas already draws it (the whole copy at 80% over the
        // real one was a second, fainter note there too).
        const g = dragGhost
        const px = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`
        const x0 = px(-g.left, g.width), y0 = px(-g.top, g.height)
        const x1 = px(width - g.left, g.width), y1 = px(height - g.top, g.height)
        return (
          <img
            src={g.src}
            alt=""
            aria-hidden="true"
            data-drag-ghost=""
            className="pointer-events-none"
            style={{
              position: 'absolute',
              left: g.left,
              top: g.top,
              width: g.width,
              height: g.height,
              // With the overhangs: over the neighbouring pages, under this
              // page's text editor (10), so words being typed stay on top.
              zIndex: 5,
              opacity: 0.9,
              clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0})`
            }}
          />
        )
      })()}

      {guides && (
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 6 }}>
          {guides.v.map((x) => (
            <div key={`v${x}`} style={{ position: 'absolute', left: x - 0.5, top: 0, width: 1, height: '100%', background: '#ec4899' }} />
          ))}
          {guides.h.map((y) => (
            <div key={`h${y}`} style={{ position: 'absolute', top: y - 0.5, left: 0, height: 1, width: '100%', background: '#ec4899' }} />
          ))}
        </div>
      )}

      {overhangs.map((o) => {
        if (!o.src) return null
        // While it is typed on, the Transformer is down, so its border is too.
        const selectedHere = selectedId === o.id && editingId !== o.id
        const c = o.card
        const right = c.left + c.width
        const handle = coarsePointer ? 18 : 9
        const handles: ['tr' | 'mr' | 'br', number][] = selectedHere && o.square && right > width && overhangMoving !== o.id && draggingId !== o.id
          ? [['tr', c.top], ['mr', c.top + c.height / 2], ['br', c.top + c.height]]
          : []
        return (
          <Fragment key={o.id}>
          <div
            data-note-overhang={o.id}
            onPointerDown={(e) => grabOverhang(o.id, e)}
            onDoubleClick={() => {
              const a = annotations.find((x) => x.id === o.id)
              if (a?.type === 'text' && !a.noteFolded) onTextDblClick(a)
            }}
            style={{
              position: 'absolute',
              ...overhangBox(o),
              width: o.width,
              height: o.height,
              // Over the neighbouring pages (z auto), under this page's text
              // editor (10), so a note being typed on shows its words over
              // the part that hangs past the edge.
              zIndex: 5,
              pointerEvents: tool === 'select' ? 'auto' : 'none',
              cursor: tool === 'select' ? 'move' : undefined,
              touchAction: 'none'
            }}
          >
            <img src={o.src} alt="" aria-hidden="true" draggable={false} style={{ display: 'block', width: '100%', height: '100%' }} />
            {/* The selection's dashed border, carried on past the edge — the
                Transformer's own stroke, colour and dash. INSIDE the box: the
                clip-path cuts anything outside it, which is what hid a CSS
                outline. */}
            {selectedHere && o.square && (
              <svg aria-hidden="true" width={o.width} height={o.height} style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
                <rect x={c.left - o.left + 0.75} y={c.top - o.top + 0.75} width={Math.max(0, c.width - 1.5)} height={Math.max(0, c.height - 1.5)} fill="none" stroke="#ea580c" strokeWidth={1.5} strokeDasharray="6 4" />
              </svg>
            )}
          </div>
          {handles.map(([kind, y]) => (
            <div
              key={kind}
              data-note-handle={kind}
              onPointerDown={(e) => dragOverhangHandle(o.id, kind, e)}
              style={{
                position: 'absolute',
                left: right - handle / 2,
                top: y - handle / 2,
                width: handle,
                height: handle,
                zIndex: 6,
                boxSizing: 'border-box',
                background: '#ffffff',
                border: '1px solid #ea580c',
                borderRadius: 2,
                touchAction: 'none',
                cursor: kind === 'mr' ? 'ew-resize' : kind === 'tr' ? 'nesw-resize' : 'nwse-resize'
              }}
            />
          ))}
          </Fragment>
        )
      })}

      {editingAnnotation && (
        <TextEditor
          key={editingAnnotation.id}
          annotation={editDrag ? { ...editingAnnotation, ...editDrag } : editingAnnotation}
          scale={scale}
          apiRef={editorApiRef}
          onDraft={editingAnnotation.note ? (runs) => setNoteDraft({ id: editingAnnotation.id, runs }) : undefined}
          onCommit={(runs) => { setNoteDraft(null); commitEdit(runs) }}
          onCancel={() => {
            setNoteDraft(null)
            if (!editingAnnotation.text.trim() && !editingAnnotation.note) {
              remove(editingAnnotation.id)
            }
            setEditingId(null)
          }}
        />
      )}

      {(() => {
        // Delete affordance on the currently-selected object — same visibility
        // as the resize/rotate Transformer (any selection, not while dragging or
        // editing text). Sits just off the top-right corner.
        //
        // A Confirm affordance sits beside it on EVERY selection (James,
        // 2026-08-29). It used to appear only while a placement tool was still
        // armed, which made the pair of buttons come and go for reasons the
        // user has no way to see — and left a plain selection with one visible
        // outcome, delete. The two answers to "what do I do with this thing I
        // just drew" are now always both on screen: keep it (deselect, and drop
        // back to Select if a tool is still armed) or bin it.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected) return null
        // Locked (baked) request boxes can't be deleted — their outline lives in
        // the page. They shouldn't get selected anyway, but guard here too.
        if (selected.type === 'sigfield' && selected.locked) return null
        const bbox = getAnnotationBBox(selected)
        // Off the top-right corner — unless that runs past the page's edge
        // (a mark against the right margin, on a phone: James, 2026-10-18,
        // the ✓ went off the screen), when they sit off the top-LEFT corner
        // instead, or failing that just inside the page's right edge.
        const ROW_W = 68
        const right = (bbox.x + bbox.width) * scale + 8
        const leftOf = bbox.x * scale - 8 - ROW_W
        const left = right + ROW_W <= width ? right : leftOf >= 0 ? leftOf : Math.max(0, width - ROW_W - 4)
        const top = bbox.y * scale - 8
        // Delete and Confirm run rightwards off the top-right corner; the QR
        // Edit button stacks BENEATH Delete instead of extending that row, so a
        // code sitting against the right margin of a narrow screen doesn't push
        // it out past the page.
        const placedQr = selected.type === 'image' ? selected.qr : undefined
        // "Put on every page" (James, 2026-10-18): a copy of this signature,
        // stamp or picture on every other page, as separate marks, in ONE undo
        // step. A stamp is a picture once placed, so every picture gets it.
        // Stacked under Delete (under the QR ✏️ on a code) for the reason the
        // ✏️ is: a row running right falls off a narrow screen.
        const everyPage = selected.type === 'image' && numPages > 1 ? selected : null
        const everyPageTop = top + (placedQr ? 72 : 36)
        // Once it is on every page, the same button takes the copies off the
        // other pages again — with a no-entry sign over it, red like the bin
        // (James, 2026-10-19). Until the page sizes are in, it offers to add.
        const onEveryPage =
          everyPage && pageSizes && pageSizes.length === numPages
            ? copiesForEveryPage(everyPage, pageSizes, allAnnotations, () => '').length === 0
            : false
        const sayEveryPage = (id: string, text: string) => {
          setEveryPageSaid({ id, text })
          window.setTimeout(() => setEveryPageSaid((cur) => (cur?.id === id && cur.text === text ? null : cur)), 2600)
        }
        const takeOffOtherPages = async (a: ImageAnnotation) => {
          const doc = usePdfStore.getState().doc
          if (!doc) return
          const ids = copiesOnOtherPages(a, await pageSizesOf(doc), useAnnotationStore.getState().annotations)
          if (!ids.length) return
          // One undo step puts them all back; the one here stays selected.
          removeMany(ids)
          setSelected(a.id)
          sayEveryPage(a.id, t.plural('annotate.selection.every_page_removed', ids.length))
        }
        const putOnEveryPage = async (a: ImageAnnotation) => {
          const doc = usePdfStore.getState().doc
          if (!doc) return
          const sizes = await pageSizesOf(doc)
          const copies = copiesForEveryPage(a, sizes, useAnnotationStore.getState().annotations, () => crypto.randomUUID())
          if (copies.length) {
            addMany(copies)
            // addMany selects what it added; the one on this page stays the
            // selection, so its buttons don't vanish under the finger.
            setSelected(a.id)
          }
          sayEveryPage(a.id, copies.length ? t.plural('annotate.selection.every_page_done', copies.length) : t('annotate.selection.every_page_already'))
        }
        return (
          <>
            <button
              type="button"
              title={t('annotate.selection.delete')}
              aria-label={t('annotate.selection.delete_aria')}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); remove(selected.id) }}
              style={{ position: 'absolute', left, top, zIndex: 21 }}
              className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 flex items-center justify-center transition-colors"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 7h16" />
                <path d="M9 7V5h6v2" />
                <path d="M6 7l1 13h10l1-13" />
                <path d="M10 11v6M14 11v6" />
              </svg>
            </button>
            <button
              type="button"
              title={
                PLACEMENT_TOOLS.has(tool) && !stayOnTool
                  ? t('annotate.selection.done_to_select')
                  : t('annotate.selection.done_deselect')
              }
              aria-label={t('annotate.selection.confirm_aria')}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                useAnnotationStore.getState().confirm(selected.id)
                setSelected(null)
                // Only leave the tool if one is still armed: with Select active
                // there is nothing to go back to, and re-setting it would be a
                // no-op the user can't see.
                if (PLACEMENT_TOOLS.has(tool) && !stayOnTool) setTool('select')
              }}
              style={{ position: 'absolute', left: left + 36, top, zIndex: 21 }}
              className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 text-emerald-600 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 flex items-center justify-center transition-colors"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 13l4 4L19 7" />
              </svg>
            </button>
            {placedQr && (
              // Fine-tune ✏️ — reopens the generator on THIS code, so the link, the
              // style or the branding can be changed after placing it. Only on
              // codes generated in-app: a picture of a QR has no design behind
              // it to bring back up. (Double-tapping the code does the same.)
              <button
                type="button"
                title={t('annotate.selection.qr_edit_title')}
                aria-label={t('annotate.selection.qr_edit_aria')}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); openQrEditor(selected.id, placedQr) }}
                style={{ position: 'absolute', left, top: top + 36, zIndex: 21 }}
                className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 text-orange-700 hover:bg-orange-700 hover:text-white hover:border-orange-700 flex items-center justify-center transition-colors"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 20h4l10-10a2.83 2.83 0 0 0-4-4L4 16v4z" />
                  <path d="M13.5 6.5l4 4" />
                </svg>
              </button>
            )}
            {everyPage && (
              <button
                type="button"
                title={t(onEveryPage ? 'annotate.selection.every_page_remove' : 'annotate.selection.every_page')}
                aria-label={t(onEveryPage ? 'annotate.selection.every_page_remove' : 'annotate.selection.every_page')}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); void (onEveryPage ? takeOffOtherPages : putOnEveryPage)(everyPage) }}
                style={{ position: 'absolute', left, top: everyPageTop, zIndex: 21 }}
                className={`w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 flex items-center justify-center transition-colors ${
                  onEveryPage
                    ? 'text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600'
                    : 'text-orange-700 hover:bg-orange-700 hover:text-white hover:border-orange-700'
                }`}
              >
                <svg viewBox="0 0 24 24" width={onEveryPage ? 20 : 16} height={onEveryPage ? 20 : 16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <g opacity={onEveryPage ? 0.5 : 1} transform={onEveryPage ? 'translate(3.6 3.6) scale(0.7)' : undefined}>
                    <path d="M8 3h10a2 2 0 0 1 2 2v12" />
                    <rect x="4" y="7" width="12" height="14" rx="2" />
                    <path d="M10 11v6M7 14h6" />
                  </g>
                  {onEveryPage && (
                    // The no-entry sign, over the "every page" pages.
                    <>
                      <circle cx="12" cy="12" r="10" />
                      <path d="M4.9 4.9l14.2 14.2" />
                    </>
                  )}
                </svg>
              </button>
            )}
            {everyPage && everyPageSaid?.id === everyPage.id && (
              <div
                role="status"
                style={{ position: 'absolute', left: left + 40, top: everyPageTop + 4, zIndex: 21 }}
                className="px-2.5 py-1 rounded-full bg-slate-900 text-white text-xs font-medium shadow-lg whitespace-nowrap pointer-events-none"
              >
                {everyPageSaid.text}
              </div>
            )}
          </>
        )
      })()}

      {(() => {
        // Contextual text pill floated just beneath the selected text box:
        // size stepper + bold / italic / underline / link. Placement prefers
        // below the text, flips above when there's no room (text near the page
        // bottom), and clamps horizontally so it never runs off the page —
        // "below" also keeps it clear of the delete affordance at the top-right
        // corner. Shown on every device (touch + mouse); the mobile Toolbar no
        // longer draws its own bottom size-pill so the two never both appear.
        // Stays up during editing too, so size / bold / italic / underline /
        // link can be toggled live while typing.
        if (draggingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        // A folded note is an icon with nothing to style: a click opens it.
        if (!selected || selected.type !== 'text' || selected.noteFolded) return null
        const ta = selected
        const bbox = getAnnotationBBox(selected)
        const bx = bbox.x * scale
        const by = bbox.y * scale
        const bw = bbox.width * scale
        const bh = bbox.height * scale
        // Two rows (James, 2026-10-18: "put it on two lines; 1 size 2 font"):
        // the size (and a note's Centre / Fit / Minimise) above, the font —
        // B, I, U, link and colour — below. Narrower, so it stays on the page.
        const CHIP_W = 232
        const CHIP_H = 84
        const GAP = 10
        const left = Math.min(
          Math.max(bx + bw / 2 - CHIP_W / 2, GAP),
          Math.max(GAP, width - CHIP_W - GAP)
        )
        let top: number
        if (by + bh + GAP + CHIP_H <= height) {
          top = by + bh + GAP // below (preferred)
        } else if (by - CHIP_H - GAP >= 0) {
          top = by - CHIP_H - GAP // above (text near the page bottom)
        } else {
          top = Math.min(Math.max(by + bh + GAP, GAP), Math.max(GAP, height - CHIP_H - GAP))
        }
        const styleBtn = (
          active: boolean,
          onClick: () => void,
          label: string,
          title: string,
          extra: string
        ) => (
          <button
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={active}
            onClick={(e) => { e.stopPropagation(); onClick() }}
            className={`w-8 h-8 rounded-full leading-none text-base flex items-center justify-center transition-colors ${extra} ${
              active ? 'bg-orange-700 text-white' : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            {label}
          </button>
        )
        const noteStyleBtn = (active: boolean, onClick: () => void, title: string, icon: React.ReactNode) => (
          <button
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={active}
            onClick={(e) => { e.stopPropagation(); onClick() }}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              active ? 'bg-orange-700 text-white' : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            {icon}
          </button>
        )
        const setNoteOption = (key: 'noteCentre' | 'noteFit', on: boolean) => {
          // This note only: how new notes start is Tune this app's.
          update(ta.id, { [key]: on || undefined } as Partial<Annotation>)
        }
        // Style buttons apply to the highlighted range while editing (via the
        // editor's execCommand handle) and to the whole text otherwise.
        const editingThis = editingId === ta.id
        const runs = effectiveRuns(ta)
        const allHave = (k: 'bold' | 'italic' | 'underline') => runs.length > 0 && runs.every((r) => r[k])
        const anyLink = runs.some((r) => r.link)
        // Commit a fresh run set to the whole annotation (collapsing to plain
        // text when nothing is styled), matching commitEdit's normalisation.
        const writeRuns = (rs: TextRun[]) => {
          const merged = mergeRuns(rs)
          const styled = merged.length > 1 || (merged[0] && runHasStyle(merged[0]))
          update(ta.id, {
            text: runsToPlainText(merged),
            runs: styled ? merged : undefined,
            bold: undefined,
            italic: undefined,
            underline: undefined,
            link: undefined
          } as Partial<Annotation>)
        }
        const applyWhole = (kind: 'bold' | 'italic' | 'underline' | 'link') => {
          if (kind === 'link') {
            const cur = runs.find((r) => r.link)?.link ?? ''
            // A small dialog on the website, a sheet on the phone (lib/notice).
            void askText(t('annotate.text.link_prompt'), cur || 'https://').then((next) => {
              if (next === null) return
              // Blank (or the untouched "https://" prefill) removes the link.
              const typed = next.trim()
              if (!typed || typed === 'https://') {
                writeRuns(runs.map((r) => ({ ...r, link: undefined })))
                return
              }
              const href = userLinkHref(typed)
              if (!href) {
                notice(t('annotate.text.link_invalid', { url: typed }))
                return
              }
              writeRuns(runs.map((r) => ({ ...r, link: href })))
            })
            return
          }
          const on = !allHave(kind)
          writeRuns(runs.map((r) => ({ ...r, [kind]: on })))
        }
        const applyStyle = (kind: 'bold' | 'italic' | 'underline' | 'link') => {
          if (editingThis && editorApiRef.current) editorApiRef.current.format(kind)
          else applyWhole(kind)
        }
        return (
          <div
            // preventDefault keeps focus on the text input while editing, so
            // tapping a pill button (size / B / I / U / link) styles the text
            // live instead of blurring and committing the edit.
            onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left, top, zIndex: 21 }}
            // pr-2: the colour cluster's swatches are round and grow to 110%
            // when active, so the flush px-1 that suits the square buttons
            // clipped the wheel against the pill's own rounded edge.
            className="inline-flex flex-col items-start gap-0.5 bg-white rounded-2xl shadow-lg border border-slate-300 pl-1 pr-2 py-1"
          >
            <div className="flex items-center gap-0.5">
            {ta.note && (
              <>
                {/* A sticky note's Centre and Fit, for this note. Each takes
                    effect at once, in the editor too. */}
                {noteStyleBtn(!!ta.noteCentre, () => setNoteOption('noteCentre', !ta.noteCentre), t('annotate.note.centre'), (
                  <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <path d="M4 5h12M6.5 10h7M4 15h12" />
                  </svg>
                ))}
                {noteStyleBtn(!!ta.noteFit, () => setNoteOption('noteFit', !ta.noteFit), t('annotate.note.fit'), (
                  <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />
                    <path d="M7.5 13.5 10 6.5l2.5 7M8.4 11h3.2" />
                  </svg>
                ))}
                {/* Fold the note down to its icon; a click on the icon opens
                    it again. Not while typing on it: the words would vanish
                    under the editor. */}
                {!editingThis && noteStyleBtn(false, () => {
                  update(ta.id, { noteFolded: true } as Partial<Annotation>)
                  setSelected(null)
                }, t('annotate.note.minimise'), (
                  <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 4h12v8l-4 4H4z" />
                    <path d="M7 10h6" />
                  </svg>
                ))}
                {!ta.noteFit && <span className="w-px h-6 bg-slate-200 mx-0.5" />}
              </>
            )}
            {/* A fitted note's size is the card's to decide, so no stepper. */}
            {!ta.noteFit && (
            <FontSizeStepper
              value={Math.round(ta.fontSize * scale)}
              min={8}
              max={144}
              onCommit={(px) => {
                // Absolute, on THIS box: the number in the field is the size the
                // text ends up, whatever it was before and whatever the zoom is
                // (annotations store points, the pill talks display pixels).
                update(ta.id, { fontSize: px / scale } as Partial<Annotation>)
                setDefaultFontSize(px)
              }}
            />
            )}
            </div>
            <div className="flex items-center gap-0.5">
            {styleBtn(allHave('bold'), () => applyStyle('bold'), t('annotate.text.bold_letter'), t('annotate.text.bold'), 'font-bold')}
            {styleBtn(allHave('italic'), () => applyStyle('italic'), t('annotate.text.italic_letter'), t('annotate.text.italic'), 'italic font-semibold')}
            {styleBtn(allHave('underline'), () => applyStyle('underline'), t('annotate.text.underline_letter'), t('annotate.text.underline'), 'underline font-semibold')}
            {styleBtn(anyLink, () => applyStyle('link'), '🔗', editingThis ? t('annotate.text.link_selection') : (anyLink ? t('annotate.text.edit_link') : t('annotate.text.add_link')), 'text-sm')}
            <span className="w-px h-6 bg-slate-200 mx-0.5" />
            {/* ⚠️ Colour is a WHOLE-ANNOTATION property, unlike bold/italic/
                underline/link — see TextRun in types/annotations.ts. So this
                repaints the entire text box even mid-edit with part of it
                selected, which is why it sits after the separator rather than
                among the run-level toggles. */}
            {selected.note ? (
              <ColorCluster color={selected.note} setColor={setColor} swatches={highlightColours} />
            ) : (
              <ColorCluster color={color} setColor={setColor} />
            )}
            </div>
          </div>
        )
      })()}

      {(() => {
        // Contextual IMAGE pill — a stroke around a placed picture (owner ask,
        // 2026-09-04: "for images when placed have buttons to add a stroke
        // around it (size, colour, some common shapes solid, dashed)").
        //
        // Same placement rules as the text pill above: prefers below, flips
        // above near the page bottom, clamps horizontally, and keeps clear of
        // the delete/confirm affordances at the top-right corner.
        //
        // ⚠️ Shown for a QR code, hidden for a signature. A framed QR is a
        // reasonable thing to want; a framed signature is not — a box drawn
        // around somebody's signature reads as a form field or an alteration of
        // a signed document, which is the one place in this app where a
        // decorative flourish could change what a page appears to MEAN.
        // Signatures are `a.sig`; a picture of a signature has no `sig` and is
        // treated as an ordinary image, which is correct: we only know about
        // the ones we composed.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected || selected.type !== 'image' || selected.sig) return null
        const img = selected
        const border = img.border
        const bbox = getAnnotationBBox(selected)
        const bx = bbox.x * scale
        const by = bbox.y * scale
        const bw = bbox.width * scale
        const bh = bbox.height * scale
        // ⚠️ AN ESTIMATE OF THE CONTENT'S OWN WIDTH, NOT A WIDTH IMPOSED ON IT.
        // It was 300 and the pill was given `width: CHIP_W`, so the row — label
        // + None + three widths + two styles + three colour swatches — ran a
        // clear 100px past its own white background, and because ColorCluster's
        // circles are `flex-shrink-0` they were the part left hanging outside
        // it (James, 2026-09-16, placing a QR code on the Android build: "the
        // colour choices go outside the format pill"). The pill sizes to its
        // content now; this number only centres and clamps it, the way the text
        // pill above has always used its own.
        // 0 + 123 + the width field, plus — on a QR code — the Background
        // toggle, which is what pushes it past one row soonest.
        const CHIP_W = img.qr ? 520 : 420
        const GAP = 10
        // Narrower than the pill needs: it wraps to two rows rather than
        // running off a phone screen, so the flip-above test has to expect the
        // taller box.
        const wraps = CHIP_W + GAP * 2 > width
        const CHIP_H = wraps ? 84 : 44
        const left = Math.min(
          Math.max(bx + bw / 2 - CHIP_W / 2, GAP),
          Math.max(GAP, width - CHIP_W - GAP)
        )
        let top: number
        if (by + bh + GAP + CHIP_H <= height) top = by + bh + GAP
        else if (by - CHIP_H - GAP >= 0) top = by - CHIP_H - GAP
        else top = Math.min(Math.max(by + bh + GAP, GAP), Math.max(GAP, height - CHIP_H - GAP))

        // Widths are whole PAGE units, typed or stepped in the 123 field
        // (James, 2026-10-12: "Border: 0, 123 — when clicking 123 allow them
        // to choose the number of pixels"). They used to be 1/2/4 SCREEN px
        // divided by the zoom, so the same border read as a different number
        // — or as none of the three — depending on how far in you were.
        const DEFAULT_BORDER_W = 2
        const setBorder = (next: ImageBorder | undefined) =>
          update(img.id, { border: next } as Partial<Annotation>)
        const borderWith = (patch: Partial<ImageBorder>): ImageBorder => ({
          width: border?.width ?? DEFAULT_BORDER_W,
          color: border?.color ?? '#000000',
          style: border?.style ?? 'solid',
          ...patch,
        })

        // ⚠️ RE-RENDERED, NOT RECOLOURED. A placed QR's picture is a PNG with
        // its background baked in, so "transparent" means drawing it again from
        // the design it carries (`img.qr`) with `bgTransparent` flipped — the
        // same render the ✏️ editor's Save does. Written back into `qr.base`
        // too, so reopening the editor shows the code as it now is. The render
        // modules are imported on demand: they pull in @unisim/qr, which the
        // page layer otherwise never needs.
        const qr = img.qr
        const qrTransparent = !!qr?.base.bgTransparent
        const toggleQrBackground = async () => {
          if (!qr || qrBgBusyId) return
          const next: QrPlacement = { ...qr, base: { ...qr.base, bgTransparent: !qrTransparent } }
          setQrBgBusyId(img.id)
          try {
            const [{ renderQrPng, PLACEMENT_SIZE }, { placementDesign }] = await Promise.all([
              import('../../lib/qr/render'),
              import('../../lib/qr/design'),
            ])
            const png = await renderQrPng(placementDesign(next), PLACEMENT_SIZE)
            // Only if it is still the code we started from — undone, deleted
            // or re-edited in the meantime, the render is answering a question
            // nobody is asking any more.
            const now = useAnnotationStore.getState().annotations.find((a) => a.id === img.id)
            if (now?.type === 'image' && now.qr === qr) {
              update(img.id, { src: png, qr: next } as Partial<Annotation>)
            }
          } catch (err) {
            console.error('[qr] background re-render failed', err)
          } finally {
            setQrBgBusyId(null)
          }
        }

        const pillBtn = (
          active: boolean,
          onClick: () => void,
          label: React.ReactNode,
          title: string,
          extra = ''
        ) => (
          <button
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={active}
            onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
            onClick={(e) => { e.stopPropagation(); onClick() }}
            className={`h-8 min-w-8 px-2 rounded-lg text-sm flex items-center justify-center transition-colors ${extra} ${
              active ? 'bg-orange-700 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        )

        return (
          <div
            style={{ position: 'absolute', left, top, zIndex: 22, maxWidth: Math.max(0, width - GAP * 2) }}
            onMouseDown={(e) => e.stopPropagation()}
            // rounded-[22px] rather than rounded-full: at the one-row height
            // (44px) the two are identical, and it is the wrapped two-row case
            // that rounded-full turns into a lozenge.
            className="min-h-11 rounded-[22px] bg-white shadow-lg border border-slate-300 flex flex-wrap items-center justify-center gap-1 px-2 py-1"
          >
            <span className="text-[11px] font-medium text-slate-500 pl-1 pr-0.5">{t('annotate.image.border')}</span>
            {/* 0 is a real choice, not the absence of one — it clears the key
                entirely rather than writing width 0, so an image that never had
                a border and one whose border was removed export identically. */}
            {pillBtn(!border, () => setBorder(undefined), '0', t('annotate.image.border_none_title'), 'text-xs tabular-nums')}
            {pillBtn(
              !!border,
              () => {
                if (!border) setBorder(borderWith({}))
                // Straight into the field, so "123" reads as "type a number".
                requestAnimationFrame(() => {
                  document.querySelector<HTMLInputElement>('input[data-border-width]')?.focus()
                })
              },
              '123',
              t('annotate.image.border_custom_title'),
              'text-xs tabular-nums',
            )}
            {border && (
              <BorderWidthField
                value={Math.max(1, Math.round(border.width))}
                onCommit={(n) => setBorder(borderWith({ width: n }))}
              />
            )}
            <span className="w-px h-6 bg-slate-200 mx-0.5" />
            {pillBtn(
              border?.style === 'solid',
              () => setBorder(borderWith({ style: 'solid' })),
              <span className="block w-5 border-t-2 border-current" />,
              t('annotate.image.border_solid'),
            )}
            {pillBtn(
              border?.style === 'dashed',
              () => setBorder(borderWith({ style: 'dashed' })),
              <span className="block w-5 border-t-2 border-dashed border-current" />,
              t('annotate.image.border_dashed'),
            )}
            <span className="w-px h-6 bg-slate-200 mx-0.5" />
            {/* ⚠️ NOT ColorCluster's `setColor`: that is the store action, which
                repaints the selected annotation's own `color` and sets the
                default for the next one. An image has no `color`, and the
                border must not hijack the drawing default — picking a red
                border would otherwise make the next box red too. */}
            <ColorCluster
              color={border?.color ?? '#000000'}
              setColor={(c) => setBorder(borderWith({ color: c }))}
            />
            {/* One unit, so a narrow page wraps the whole section to its own
                row rather than leaving its label stranded on the first. */}
            {qr && (
              <span className="inline-flex items-center gap-1">
                <span className="w-px h-6 bg-slate-200 mx-0.5" />
                <span className="text-[11px] font-medium text-slate-500 pl-1 pr-0.5">{t('annotate.image.qr_background')}</span>
                {pillBtn(
                  qrTransparent,
                  () => { void toggleQrBackground() },
                  <span className={`flex items-center gap-1.5 ${qrBgBusyId === img.id ? 'opacity-50' : ''}`}>
                    {/* A checkerboard, the usual shorthand for "see-through". */}
                    <span
                      aria-hidden="true"
                      className="block w-3.5 h-3.5 rounded-sm border border-slate-300"
                      style={{
                        backgroundColor: '#fff',
                        backgroundImage: 'conic-gradient(#cbd5e1 25%, transparent 0 50%, #cbd5e1 0 75%, transparent 0)',
                        backgroundSize: '7px 7px',
                      }}
                    />
                    {t('annotate.image.qr_transparent')}
                  </span>,
                  t('annotate.image.qr_transparent_title'),
                  'text-xs',
                )}
              </span>
            )}
          </div>
        )
      })()}

      {(() => {
        // Contextual stroke + snap controls for a selected line, floated next to
        // the line itself rather than buried in the toolbar menu. Stroke reuses
        // the store action (updates this line + the default for the next one);
        // toggling Snap on also re-snaps this line's far end to the nearest 45°.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected || selected.type !== 'draw' || !isLine(selected)) return null
        const bbox = getAnnotationBBox(selected)
        const toggleSnap = () => {
          const next = !lineSnap
          setLineSnap(next)
          if (next) {
            const [x1, y1, x2, y2] = selected.points
            const s = snapLineEnd(x1, y1, x2, y2)
            update(selected.id, { points: [x1, y1, s.x, s.y] } as Partial<Annotation>)
          }
        }
        if (toolSheetOpen) return null
        return (
          <PagePill
            left={bbox.x * scale}
            top={(bbox.y + bbox.height) * scale + 10}
            markTop={bbox.y * scale}
            pageWidth={width}
            pageHeight={height}
            className="items-center gap-2 bg-white shadow-lg border border-slate-300 px-3 py-1.5"
          >
            <span className="text-xs text-slate-500 font-medium">{t('annotate.line.stroke')}</span>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(parseFloat(e.target.value))}
              className="w-20"
            />
            <span className="text-xs text-slate-600 tabular-nums w-10 text-right">{strokeWidth.toFixed(1)}px</span>
            <span className="w-px h-5 bg-slate-200" />
            <ColorCluster color={color} setColor={setColor} />
            <span className="w-px h-5 bg-slate-200" />
            <button
              type="button"
              onClick={toggleSnap}
              title={t('annotate.line.snap_title')}
              className={`px-2.5 h-7 rounded-full text-xs font-medium transition-colors ${
                lineSnap ? 'bg-orange-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {lineSnap ? t('annotate.line.snap_on') : t('annotate.line.snap_off')}
            </button>
          </PagePill>
        )
      })()}

      {(() => {
        // Contextual COLOUR pill for the other drawn objects — tick, cross,
        // box, circle and a freehand stroke (James, 2026-09-08: "on the various
        // draw items like the X and tick should have the same colour options as
        // the text once they've been placed").
        //
        // Text and lines already had a pill; everything else drawn had none, so
        // recolouring a ✗ that had landed in the wrong colour meant knowing
        // that a toolbar swatch repaints the current selection — which nothing
        // on screen says. Same ColorCluster as the other two pills, so the
        // answer is in the same place whatever is selected.
        //
        // Colour only, deliberately. It is what was asked for, and the pill has
        // to stay small enough to sit under a tick without covering the page;
        // the line pill next door carries stroke width as well because a line
        // is very nearly nothing but its stroke.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected) return null
        const drawn =
          selected.type === 'tick' ||
          selected.type === 'cross' ||
          selected.type === 'rect' ||
          selected.type === 'ellipse' ||
          (selected.type === 'draw' && !isLine(selected))
        if (!drawn) return null
        // The phone's Mark up sheet already shows this mark's colour and width.
        if (toolSheetOpen) return null
        const bbox = getAnnotationBBox(selected)
        return (
          <PagePill
            left={bbox.x * scale}
            top={(bbox.y + bbox.height) * scale + 10}
            markTop={bbox.y * scale}
            pageWidth={width}
            pageHeight={height}
            className="items-center gap-2 bg-white shadow-lg border border-slate-300 pl-3 pr-2 py-1.5"
          >
            <span className="text-xs text-slate-500 font-medium">{t('annotate.shape.colour')}</span>
            {/* ⚠️ The SELECTED object's colour, not the store's current default
                — the two drift apart the moment you select something you drew
                earlier, and a pill showing the wrong swatch as active is worse
                than no pill. `setColor` is still the store action, which
                repaints this object and sets the default for the next one in
                one history step. */}
            {selected.type === 'draw' && isHighlighter(selected) ? (
              // A highlight: the highlighter's own colours, and its size —
              // here on the stroke, not in the main toolbar (James,
              // 2026-10-13). The size repaints this stroke and is the next
              // one's, as the colour does.
              //
              // Size gets a row of its own under the colours, labelled just
              // "Size" (James, 2026-10-19: on a phone the label stayed on the
              // colour row and only the slider wrapped, which looked odd).
              // The swatches and a Size button on one row; the slider opens
              // under them, as wide as they are, so the pill never grows
              // wider than the colours (James, 2026-10-22).
              <span className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2">
                  <ColorCluster color={selected.color} setColor={setColor} swatches={highlightColours} />
                  <button
                    type="button"
                    aria-expanded={hlSizeOpen}
                    onClick={() => setHlSizeOpen((v) => !v)}
                    className={`ml-1 h-7 pl-2 pr-2.5 rounded-full flex items-center gap-1.5 text-xs font-medium transition-colors ${
                      hlSizeOpen ? 'bg-amber-100 text-slate-800' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="rounded-full bg-amber-400"
                      style={{ width: 14, height: Math.max(3, Math.min(10, selected.strokeWidth * scale * 0.35)) }}
                    />
                    {t('annotate.sig_pill.size')}
                  </button>
                </span>
                {hlSizeOpen && (
                  <input
                    type="range"
                    min={HIGHLIGHT_MIN_PX}
                    max={HIGHLIGHT_MAX_PX}
                    step={2}
                    value={Math.round(selected.strokeWidth * scale)}
                    onChange={(e) => {
                      const px = parseFloat(e.target.value)
                      // Repaints this stroke too (the store converts to page units).
                      setHighlightWidth(px)
                    }}
                    aria-label={t('viewer.toolbar.highlight_size')}
                    title={t('viewer.toolbar.highlight_size_value', { size: Math.round(selected.strokeWidth * scale) })}
                    className="w-full accent-amber-500"
                  />
                )}
              </span>
            ) : (
              <ColorCluster color={selected.color} setColor={setColor} />
            )}
          </PagePill>
        )
      })()}

      {(() => {
        // Group delete affordance — deletes every selected object at once.
        // Anchored to the union bounding box of the multi-selection.
        if (draggingId || editingId || !isMulti) return null
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const a of selectedOnPage) {
          const b = getAnnotationBBox(a)
          if (b.x < minX) minX = b.x
          if (b.y < minY) minY = b.y
          if (b.x + b.width > maxX) maxX = b.x + b.width
          if (b.y + b.height > maxY) maxY = b.y + b.height
        }
        if (!isFinite(minX)) return null
        // Off the top-right corner, unless that runs past the page's edge (a
        // box drawn right across a phone's page), when it goes off the
        // top-left corner, or failing that just inside the right edge — the
        // single selection's rule, for a row one button wide.
        const BTN_W = 32
        const right = maxX * scale + 8
        const leftOf = minX * scale - 8 - BTN_W
        const left = right + BTN_W <= width ? right : leftOf >= 0 ? leftOf : Math.max(0, width - BTN_W - 4)
        return (
          <button
            type="button"
            title={t.plural('annotate.selection.delete_many', selectedOnPage.length)}
            aria-label={t.plural('annotate.selection.delete_many_aria', selectedOnPage.length)}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); removeMany(selectedIds) }}
            style={{
              position: 'absolute',
              left,
              top: minY * scale - 8,
              zIndex: 21
            }}
            className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 flex items-center justify-center transition-colors"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16" />
              <path d="M9 7V5h6v2" />
              <path d="M6 7l1 13h10l1-13" />
              <path d="M10 11v6M14 11v6" />
            </svg>
          </button>
        )
      })()}

      {(() => {
        // Send-for-signature affordance on a selected "Sign here" box. Placing
        // the boxes and handing the document over are two halves of one job,
        // so the moment a box is on the page is exactly the moment to offer the
        // next step, rather than sending the user back to the Sign icon →
        // Request → Send for signature. Opens the PLAIN route (share the file,
        // no account); the certified one is offered from inside it, on the
        // web. Sits under the Delete affordance, where a box/ellipse would
        // carry its Fill toggle.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected || selected.type !== 'sigfield') return null
        if (selected.locked) return null
        const bbox = getAnnotationBBox(selected)
        return (
          <button
            type="button"
            title={t('annotate.sigfield.send_title')}
            aria-label={t('annotate.sigfield.send_aria')}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); usePdfStore.getState().setSendForSignatureOpen(true) }}
            style={{
              position: 'absolute',
              left: (bbox.x + bbox.width) * scale + 8,
              top: bbox.y * scale - 8 + 36,
              zIndex: 20
            }}
            className="h-8 px-2 rounded-full bg-white shadow-lg border border-slate-300 hover:border-orange-500 hover:bg-orange-50 flex items-center justify-center gap-0.5 text-sm leading-none whitespace-nowrap"
          >
            <span aria-hidden="true">✉️</span>
            <span aria-hidden="true">✍️</span>
          </button>
        )
      })()}

      {(() => {
        // Fill toggle follows the same visibility as the Delete affordance: any
        // single rect/ellipse selection (not while dragging or editing text),
        // regardless of the active tool. A box is auto-selected the moment it's
        // drawn while the 'rect' tool is still active, so gating on
        // tool==='select' hid the Fill button until the user re-clicked it.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected || (selected.type !== 'rect' && selected.type !== 'ellipse')) return null
        const filled = !!selected.filled
        const bbox = getAnnotationBBox(selected)
        return (
          <button
            type="button"
            title={filled ? t('annotate.shape.fill_clear') : t('annotate.shape.fill')}
            aria-label={filled ? t('annotate.shape.fill_clear') : t('annotate.shape.fill')}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              // Clearing a fill is harmless. Turning one on hides content only
              // visually, so warn (once) that the text is still machine-readable
              // and offer a real redaction instead.
              if (filled || fillWarningDismissed()) {
                update(selected.id, { filled: !filled } as Partial<Annotation>)
              } else {
                setFillWarnDontShow(false)
                setFillWarnId(selected.id)
              }
            }}
            style={{
              position: 'absolute',
              left: (bbox.x + bbox.width) * scale + 8,
              top: bbox.y * scale - 8 + 36,
              zIndex: 20
            }}
            className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 hover:border-orange-500 hover:bg-orange-50 flex items-center justify-center text-base leading-none"
          >
            <span aria-hidden="true">{filled ? '⌫' : '🪣'}</span>
          </button>
        )
      })()}

      {(() => {
        // Redact toggle — sits directly under the Fill pill on a selected
        // box/ellipse. Where Fill only paints over the page, this swaps the
        // shape for a true redaction: a black box whose underlying text is
        // permanently removed when the document is exported. Nothing is
        // destroyed yet (the swap is undoable) — export is the point of no
        // return — so this button stays frictionless and the confirmation
        // lives in the export dialog instead.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected || (selected.type !== 'rect' && selected.type !== 'ellipse')) return null
        const bbox = getAnnotationBBox(selected)
        return (
          <button
            type="button"
            title={t('annotate.shape.redact_title')}
            aria-label={t('annotate.shape.redact_aria')}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              // A circle redacts its inside, not the square round it.
              redactShape(selected)
            }}
            style={{
              position: 'absolute',
              left: (bbox.x + bbox.width) * scale + 8,
              top: bbox.y * scale - 8 + 72,
              zIndex: 20
            }}
            className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 flex items-center justify-center transition-colors"
          >
            <RedactIcon size={16} />
          </button>
        )
      })()}

      {(() => {
        // …and the way back. The bucket on a selected REDACTION turns it into an
        // ordinary filled box, in the same slot where a box carries its Fill
        // pill — so the two conversions are one button in one place, each
        // offering the other state. Drawing a redaction and then deciding you
        // only wanted a coloured block over the area is an easy thing to want,
        // and until now the only way back was to delete the box and draw it
        // again with a different tool.
        //
        // ⚠️ This DROPS the redaction: the text underneath survives export and
        // stays selectable. The title says so — a filled shape is decoration,
        // not privacy.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        // A freehand redaction has no box or circle to go back to.
        if (!selected || selected.type !== 'redact' || selected.shape === 'stroke') return null
        const bbox = getAnnotationBBox(selected)
        return (
          <button
            type="button"
            title={t('annotate.redact.to_fill_title')}
            aria-label={t('annotate.redact.to_fill_aria')}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              // One undo step, like the way in (redactShape).
              replace(selected.id, {
                id: crypto.randomUUID(),
                pageIndex: selected.pageIndex,
                // An elliptical redaction goes back to the circle it came from.
                type: selected.shape === 'ellipse' ? 'ellipse' : 'rect',
                x: selected.x,
                y: selected.y,
                width: selected.width,
                height: selected.height,
                // Keep the colour it was already wearing, so the swap changes
                // what the box MEANS and not what it looks like.
                color: redactFillHex(selected.fill),
                filled: true
              })
            }}
            style={{
              position: 'absolute',
              left: (bbox.x + bbox.width) * scale + 8,
              top: bbox.y * scale - 8 + 36,
              zIndex: 20
            }}
            className="w-8 h-8 rounded-full bg-white shadow-lg border border-slate-300 hover:border-orange-500 hover:bg-orange-50 flex items-center justify-center text-base leading-none"
          >
            <span aria-hidden="true">🪣</span>
          </button>
        )
      })()}

      {fillWarnId && (() => {
        const target = annotations.find((a) => a.id === fillWarnId)
        if (!target || (target.type !== 'rect' && target.type !== 'ellipse')) {
          // Selection changed out from under us — drop the prompt.
          return null
        }
        const close = () => setFillWarnId(null)
        const applyDontShow = () => {
          if (fillWarnDontShow) dismissFillWarning()
        }
        const fillAnyway = () => {
          applyDontShow()
          update(target.id, { filled: true } as Partial<Annotation>)
          close()
        }
        const redactInstead = () => {
          applyDontShow()
          // Swap the shape for a true redaction of the same shape: on export the
          // page is rasterised so the underlying text is permanently removed.
          // ⚠️ Through redactShape, like the Redact button — this used to build
          // its own box, so a circle came out as its bounding SQUARE (James,
          // 2026-10-13).
          redactShape(target)
          close()
        }
        return createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
            onMouseDown={close}
          >
            <div
              className="w-full max-w-sm rounded-xl bg-white shadow-2xl overflow-hidden"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="px-5 pt-5 pb-3">
                <div className="flex items-start gap-3">
                  <span className="text-2xl leading-none" aria-hidden="true">⚠️</span>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{t('annotate.fill_warning.title')}</h2>
                    <p className="mt-1.5 text-sm text-slate-600">
                      {t('annotate.fill_warning.body')}
                    </p>
                  </div>
                </div>
                <label className="mt-4 flex items-center gap-2 text-xs text-slate-500 select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fillWarnDontShow}
                    onChange={(e) => setFillWarnDontShow(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  {t('annotate.fill_warning.dont_show')}
                </label>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                <button
                  type="button"
                  onClick={fillAnyway}
                  className={btnQuiet}
                >
                  {t('annotate.fill_warning.fill_anyway')}
                </button>
                <button
                  type="button"
                  onClick={redactInstead}
                  className={btnPrimary}
                >
                  {t('annotate.fill_warning.redact_instead')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      })()}

      {(() => {
        // Size + alignment pill for a selected signature — only when it's
        // showing name/date labels (nothing to style otherwise). The size
        // stepper scales the labels and the alignment icon cycles
        // left → centre → right; both re-compose from the untouched ink.
        if (draggingId || editingId) return null
        const selected = annotations.find((a) => a.id === selectedId)
        if (!selected) return null
        const data = sigDataOf(selected)
        if (!data || !sigHasLabels(data)) return null
        const bbox = getAnnotationBBox(selected)
        const bx = bbox.x * scale
        const by = bbox.y * scale
        const bw = bbox.width * scale
        const bh = bbox.height * scale
        const CHIP_W = 210
        const CHIP_H = 44
        const GAP = 10
        const left = Math.min(
          Math.max(bx + bw / 2 - CHIP_W / 2, GAP),
          Math.max(GAP, width - CHIP_W - GAP)
        )
        let top: number
        if (by + bh + GAP + CHIP_H <= height) top = by + bh + GAP
        else if (by - CHIP_H - GAP >= 0) top = by - CHIP_H - GAP
        else top = Math.min(Math.max(by + bh + GAP, GAP), Math.max(GAP, height - CHIP_H - GAP))
        const labelScale = data.labelScale ?? DEFAULT_LABEL_SCALE
        const align: SigAlign = data.align ?? DEFAULT_SIG_ALIGN
        const setScale = (v: number) =>
          applySigData(selected.id, { ...data, labelScale: Math.min(2.5, Math.max(0.5, Math.round(v * 100) / 100)) })
        const cycleAlign = () => {
          const order: SigAlign[] = ['left', 'center', 'right']
          const next = order[(order.indexOf(align) + 1) % order.length]
          applySigData(selected.id, { ...data, align: next })
        }
        // Justify three little rules per the current alignment.
        const rowW = [15, 9, 15]
        const alignLabel = align === 'left' ? t('annotate.sig_pill.align_left') : align === 'right' ? t('annotate.sig_pill.align_right') : t('annotate.sig_pill.align_centre')
        return (
          <div
            onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left, top, zIndex: 21 }}
            className="inline-flex items-center gap-0.5 bg-white rounded-full shadow-lg border border-slate-300 px-1 py-1"
          >
            <span className="px-1.5 text-xs font-medium text-slate-500 select-none">{t('annotate.sig_pill.size')}</span>
            <button
              type="button"
              aria-label={t('annotate.sig_pill.smaller')}
              onClick={(e) => { e.stopPropagation(); setScale(labelScale - 0.15) }}
              className="w-8 h-8 rounded-full hover:bg-slate-100 text-lg font-semibold text-slate-700 leading-none"
            >
              −
            </button>
            <span className="w-9 text-center text-xs tabular-nums text-slate-600 select-none">
              {Math.round(labelScale * 100)}%
            </span>
            <button
              type="button"
              aria-label={t('annotate.sig_pill.bigger')}
              onClick={(e) => { e.stopPropagation(); setScale(labelScale + 0.15) }}
              className="w-8 h-8 rounded-full hover:bg-slate-100 text-lg font-semibold text-slate-700 leading-none"
            >
              +
            </button>
            <span className="w-px h-6 bg-slate-200 mx-0.5" />
            <button
              type="button"
              title={t('annotate.sig_pill.align_title', { align: alignLabel })}
              aria-label={t('annotate.sig_pill.align_aria', { align: alignLabel })}
              onClick={(e) => { e.stopPropagation(); cycleAlign() }}
              // The edge dots lay themselves along the bottom of an SDK chip,
              // inset by its slant and leaning with it. This round button has
              // no slant: `[--_s:0px]` and no lean, or they sit 4px off centre.
              className="relative [--_s:0px] [&_.u-cycle-dots]:![transform:none] [&_.u-cycle-dots>span]:![transform:none] w-8 h-8 rounded-full hover:bg-slate-100 text-slate-700 flex items-center justify-center"
            >
              <svg viewBox="0 0 20 14" width="18" height="14" aria-hidden="true">
                {rowW.map((w, i) => {
                  const y = 2.5 + i * 4.5
                  const x = align === 'left' ? 2.5 : align === 'right' ? 17.5 - w : (20 - w) / 2
                  return <rect key={i} x={x} y={y} width={w} height={2} rx={1} fill="currentColor" />
                })}
              </svg>
              {/* Each tap moves it on: left, centre, right (BRANDING.md ▸ Chips). */}
              <CycleDots at={Math.max(0, (['left', 'center', 'right'] as SigAlign[]).indexOf(align))} of={3} edge />
            </button>
          </div>
        )
      })()}

      {sigEditId && (() => {
        // Options editor — opened by double-tapping a placed signature. Changes
        // name / date / (via the pill) size + alignment only; the ink is never
        // redrawn, just re-composited beneath the labels.
        const target = annotations.find((a) => a.id === sigEditId)
        if (!target) return null
        let data: SignatureData | null = null
        if (target.type === 'image') data = ensureImageSigData(target)
        else if (target.type === 'sigfield' && target.signed?.data) data = target.signed.data
        if (!data) return null
        return (
          <SignatureOptionsModal
            data={data}
            anchor={sigEditAnchor}
            onApply={(next) => { void applySigData(sigEditId, next) }}
            onRedraw={
              target.type === 'sigfield'
                ? () => { setSigEditId(null); useSignatureStore.getState().startSigningField(sigEditId) }
                : undefined
            }
            onClose={() => setSigEditId(null)}
          />
        )
      })()}
    </>
  )
}

// iOS-style switch row used by the options modal: label on the left, switch on
// the right. Each switch gates the input directly beneath it.
function ModalToggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm text-slate-700 select-none cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span className="relative shrink-0 w-9 h-5 rounded-full bg-slate-300 transition-colors peer-checked:bg-orange-500 peer-focus-visible:ring-2 peer-focus-visible:ring-orange-400 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:shadow after:transition-transform peer-checked:after:translate-x-4" />
    </label>
  )
}

// The signature's on-screen rectangle at the moment its options modal opened,
// in viewport pixels — the modal parks itself beside it so every edit is
// visible on the page in real time while typing.
type SigEditAnchor = { left: number; top: number; right: number; bottom: number }

// Double-tap options editor for a placed signature. Edits name / add-name /
// add-date, plus the realistic-ink look when the signature was drawn in-app —
// size + alignment live on the on-canvas pill. Holds its own draft state so
// typing stays smooth while each change re-composes the image from the ink.
function SignatureOptionsModal({
  data,
  anchor,
  onApply,
  onRedraw,
  onClose
}: {
  data: SignatureData
  anchor: SigEditAnchor | null
  onApply: (next: SignatureData) => void
  onRedraw?: () => void
  onClose: () => void
}) {
  const t = useT()
  // ONE box for every line under the signature, the name simply being the
  // first — the same "Add your details" the pad offers. Older signatures stored
  // the name's wording separately (namePrefix); it merges in here on open and
  // re-stores folded into the name on the next edit, so the composed lines are
  // identical either way.
  const [detailBlock, setDetailBlock] = useState(() => {
    const n = data.name?.trim() ?? ''
    const p = data.namePrefix?.trim() ?? ''
    return joinDetailBlock(p && n ? `${p} ${n}` : p || n, data.details)
  })
  const [showDetails, setShowDetails] = useState(
    () => !!data.showName || (data.showDetails ?? !!(data.details ?? '').trim())
  )
  const [showDate, setShowDate] = useState(!!data.showDate)
  // The whole date line is one editable string too — seeded "Signed on
  // <today>" and thereafter exactly what the user typed, the date included.
  // Older signatures stored only the wording (datePrefix); the date part seeds
  // as today and the merged line re-stores as dateText on the next edit.
  const [dateLine, setDateLine] = useState(() => {
    const typed = data.dateText?.trim()
    if (typed) return typed
    // A legacy prefix is the user's own wording, kept as they wrote it; with
    // none stored, a line that was never shown seeds "Signed on <today>".
    const p = data.datePrefix?.trim()
    const d = formatSigningDate()
    if (p === undefined) return data.showDate ? d : dateLineSeed()
    return p ? `${p} ${d}` : d
  })
  const [realistic, setRealistic] = useState(!!data.realistic)
  // Park the card beside the signature so edits are visible in real time —
  // right of it when there's room, else left, else the centred fallback.
  const cardRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const el = cardRef.current
      if (!el || !anchor) {
        setPos(null)
        return
      }
      const gap = 16
      const w = el.offsetWidth
      const h = el.offsetHeight
      let left = anchor.right + gap
      if (left + w > window.innerWidth - 8) left = anchor.left - w - gap
      if (left < 8) {
        setPos(null)
        return
      }
      const top = Math.min(Math.max(anchor.top, 8), Math.max(8, window.innerHeight - h - 8))
      setPos({ left, top })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [anchor])
  // Latest base payload (ink + size/alignment) — re-read on every apply so the
  // pill's size/alignment edits aren't clobbered by a name/date change.
  const dataRef = useRef(data)
  dataRef.current = data

  // The realism toggle is only offered for signatures drawn in-app, where the
  // pen strokes were kept alongside the ink. An imported picture is just
  // pixels — there is nothing to re-render, so the option stays hidden rather
  // than pretending to do something.
  const strokes = data.strokes
  // A typed signature can be re-set from its name, as a drawn one from its strokes.
  const typedName = data.typed?.trim() || ''
  const canRestyle = (!!strokes && strokes.length > 0) || !!typedName

  // Every applier sends the whole label set, so changing one field never drops
  // another that is only held in this draft state. The full name and date lines
  // live in `name` / `dateText` now — a legacy prefix must never ride along or
  // it would be prepended a second time.
  const apply = (patch: Partial<SignatureData>) => {
    const { name, details } = splitDetailBlock(detailBlock)
    onApply({
      ...dataRef.current,
      name: name.trim() || undefined,
      namePrefix: undefined,
      showName: showDetails,
      details: details || undefined,
      showDetails,
      showDate,
      dateText: dateLine.trim() || undefined,
      datePrefix: undefined,
      ...patch
    })
  }

  // One box, so one applier: split it and send both halves every time.
  const sendBlock = (block: string, shown: boolean) => {
    const { name, details } = splitDetailBlock(block)
    apply({
      showName: shown,
      showDetails: shown,
      name: name.trim() || undefined,
      details: details || undefined
    })
  }

  const changeDetailBlock = (v: string) => {
    setDetailBlock(v)
    sendBlock(v, showDetails)
  }
  const toggleDetails = (v: boolean) => {
    setShowDetails(v)
    let block = detailBlock
    if (v && !block.trim()) {
      block = detailBlockSeed()
      setDetailBlock(block)
    }
    sendBlock(block, v)
  }
  const toggleDate = (v: boolean) => {
    setShowDate(v)
    let line = dateLine
    if (v && !line.trim()) {
      line = dateLineSeed()
      setDateLine(line)
    }
    apply({ showDate: v, dateText: line.trim() || undefined })
  }
  const changeDateLine = (v: string) => {
    setDateLine(v)
    apply({ dateText: v.trim() || undefined })
  }
  // Re-render the ink from the original strokes at the new realism setting and
  // swap it in — the labels are then re-composited over it by applySigData.
  // The ink colour follows the toggle exactly as it does in the pad, and the
  // labels pick up the same colour so the two never drift apart.
  const toggleRealistic = async (v: boolean) => {
    const color = inkColorFor(v)
    const ink = strokes?.length
      ? renderInkSignature(strokes, color, v, dataRef.current.pressures)
      : typedName
        ? await renderTypedSignature(typedName, color, v)
        : null
    if (!ink) return
    setRealistic(v)
    onApply({
      ...dataRef.current,
      ink: ink.dataUrl,
      inkWidth: ink.width,
      inkHeight: ink.height,
      color,
      realistic: v
    })
  }

  return createPortal(
    // No dimmed backdrop: the card sits beside the signature and every change
    // re-composes it live, so the page must stay visible while editing.
    <div className="fixed inset-0 z-[100]" onMouseDown={onClose}>
      <div
        ref={cardRef}
        className="fixed w-[min(24rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-2xl"
        style={
          pos
            ? { left: pos.left, top: pos.top }
            : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
        }
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-base font-semibold text-slate-900">{t('annotate.sig_options.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('annotate.common.close')}
            className="text-slate-400 hover:text-slate-700 text-2xl leading-none w-8 h-8 flex items-center justify-center"
          >
            ×
          </button>
        </div>
        <div className="px-5 pb-4 space-y-3">
          <p className="text-xs text-slate-500">
            {canRestyle
              ? t(strokes?.length ? 'annotate.sig_options.intro_restyle' : 'annotate.sig_options.intro_typed')
              : t('annotate.sig_options.intro')}
          </p>
          {/* One box for every line under the signature — the first is set
              larger, being almost always the name. Same control as the pad. */}
          <ModalToggle checked={showDetails} onChange={toggleDetails} label={t('annotate.sig_options.add_details')} />
          <GrowingTextarea
            value={detailBlock}
            onChange={(e) => changeDetailBlock(e.target.value)}
            rows={4}
            placeholder={detailBlockSeed()}
            aria-label={t('annotate.sig_options.details_aria')}
            disabled={!showDetails}
            className={`w-full px-3 py-2 border border-slate-300 rounded text-sm resize-y focus:outline-none focus:ring-2 focus:ring-orange-500 ${showDetails ? '' : 'opacity-50'}`}
          />
          <ModalToggle checked={showDate} onChange={toggleDate} label={t('annotate.sig_options.add_date')} />
          {/* Seeded with today's date, then the whole line is the user's to
              edit — wording and date alike. */}
          <input
            value={dateLine}
            onChange={(e) => changeDateLine(e.target.value)}
            placeholder={dateLineSeed()}
            aria-label={t('annotate.sig_options.date_aria')}
            disabled={!showDate}
            className={`w-full px-3 py-2 border border-slate-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 ${showDate ? '' : 'opacity-50'}`}
          />
          {canRestyle && (
            <label className="flex items-center justify-between gap-2 text-sm text-slate-700 select-none cursor-pointer border-t border-slate-100 pt-3">
              <span>
                {t('annotate.sig_options.realistic')}
                <span className="block text-xs text-slate-400 font-normal">
                  {t('annotate.sig_options.realistic_hint')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={realistic}
                onChange={(e) => toggleRealistic(e.target.checked)}
                className="peer sr-only"
              />
              <span className="relative shrink-0 w-9 h-5 rounded-full bg-slate-300 transition-colors peer-checked:bg-orange-500 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:shadow after:transition-transform peer-checked:after:translate-x-4" />
            </label>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          {onRedraw ? (
            <button
              type="button"
              onClick={onRedraw}
              className={btnQuiet}
            >
              {t('annotate.sig_options.redraw')}
            </button>
          ) : <span />}
          <button
            type="button"
            onClick={onClose}
            className={btnPrimary}
          >
            {t('annotate.common.done')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// Editable size readout for the text pill: shows the current size and lets the
// user type an exact value (Enter / blur commits, Escape reverts). Kept as its
// own component so it can hold the in-progress draft in state — the pill body is
// rendered inside an IIFE where hooks can't live. `onMouseDown` stops
// propagation so the pill's focus-preserving preventDefault doesn't block the
// input from focusing.
function FontSizeStepper({
  value,
  min,
  max,
  onCommit
}: {
  value: number
  min: number
  max: number
  onCommit: (n: number) => void
}) {
  const t = useT()
  const [draft, setDraft] = useState(String(value))
  // Re-sync when the size changes under us (another box selected, a corner
  // dragged) — but not while the field is focused, so typing isn't clobbered.
  const focusedRef = useRef(false)
  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value))
  }, [value])
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  const commit = (n: number) => {
    setDraft(String(n))
    if (n !== value) onCommit(n)
  }
  const commitDraft = () => {
    const n = parseInt(draft, 10)
    if (Number.isFinite(n)) commit(clamp(n))
    else setDraft(String(value))
  }
  // ⚠️ +/− step from the DRAFT, not from `value`, and write the result straight
  // back into it. The pill's own mousedown handler calls preventDefault to keep
  // the caret in the text (so the B / I / U buttons can style a live
  // selection), which means clicking + never blurs this field: stepping from
  // `value` left a stale number sitting in a focused input, and the blur that
  // finally came — when the user grabbed the box to drag it — committed that
  // stale number back and shrank the text to its pre-click size.
  const step = (delta: number) => {
    const typed = parseInt(draft, 10)
    commit(clamp((Number.isFinite(typed) ? typed : value) + delta))
  }
  const stepBtn = (delta: number, label: string, aria: string) => (
    <button
      type="button"
      aria-label={aria}
      onClick={(e) => { e.stopPropagation(); step(delta) }}
      className="w-8 h-8 rounded-full hover:bg-slate-100 text-lg font-semibold text-slate-700 leading-none"
    >
      {label}
    </button>
  )
  return (
    <>
      {stepBtn(-2, '−', t('annotate.text.size_decrease'))}
      <span className="inline-flex items-baseline">
        <input
          type="text"
          inputMode="numeric"
          aria-label={t('annotate.text.size_field')}
          value={draft}
          onMouseDown={(e) => e.stopPropagation()}
          onFocus={(e) => { focusedRef.current = true; e.currentTarget.select() }}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
          onBlur={() => { focusedRef.current = false; commitDraft() }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitDraft(); e.currentTarget.blur() }
            else if (e.key === 'Escape') { e.preventDefault(); setDraft(String(value)); e.currentTarget.blur() }
          }}
          className="w-6 text-xs font-medium text-right tabular-nums text-slate-700 bg-transparent outline-none rounded focus:bg-slate-100"
        />
        <span className="text-xs font-medium text-slate-500 pl-0.5">px</span>
      </span>
      {stepBtn(2, '+', t('annotate.text.size_increase'))}
    </>
  )
}

// The image pill's border width: whole page units, typed or stepped by 1.
// Same draft-in-state shape as FontSizeStepper above, for the same reasons —
// the pill body is an IIFE with no hooks, and +/− must step from the draft.
function BorderWidthField({
  value,
  onCommit
}: {
  value: number
  onCommit: (n: number) => void
}) {
  const t = useT()
  const MIN = 1
  const MAX = 50
  const [draft, setDraft] = useState(String(value))
  const focusedRef = useRef(false)
  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value))
  }, [value])
  const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n))
  const commit = (n: number) => {
    setDraft(String(n))
    if (n !== value) onCommit(n)
  }
  const commitDraft = () => {
    const n = parseInt(draft, 10)
    if (Number.isFinite(n)) commit(clamp(n))
    else setDraft(String(value))
  }
  const step = (delta: number) => {
    const typed = parseInt(draft, 10)
    commit(clamp((Number.isFinite(typed) ? typed : value) + delta))
  }
  const stepBtn = (delta: number, label: string, aria: string) => (
    <button
      type="button"
      aria-label={aria}
      title={aria}
      onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
      onClick={(e) => { e.stopPropagation(); step(delta) }}
      className="w-7 h-8 rounded-lg hover:bg-slate-100 text-base font-semibold text-slate-700 leading-none"
    >
      {label}
    </button>
  )
  return (
    <span className="inline-flex items-center">
      {stepBtn(-1, '−', t('annotate.image.border_thinner'))}
      <span className="inline-flex items-baseline">
        <input
          type="text"
          inputMode="numeric"
          data-border-width=""
          aria-label={t('annotate.image.border_width_field')}
          value={draft}
          onMouseDown={(e) => e.stopPropagation()}
          onFocus={(e) => { focusedRef.current = true; e.currentTarget.select() }}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
          onBlur={() => { focusedRef.current = false; commitDraft() }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitDraft(); e.currentTarget.blur() }
            else if (e.key === 'Escape') { e.preventDefault(); setDraft(String(value)); e.currentTarget.blur() }
          }}
          className="w-5 text-xs font-medium text-right tabular-nums text-slate-700 bg-transparent outline-none rounded focus:bg-slate-100"
        />
        <span className="text-xs font-medium text-slate-500 pl-0.5">px</span>
      </span>
      {stepBtn(1, '+', t('annotate.image.border_thicker'))}
    </span>
  )
}

function selectAllContents(el: HTMLElement) {
  const range = document.createRange()
  range.selectNodeContents(el)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

// How far the editor box sits above the Konva line so the two baselines meet.
// Konva draws each line with a "middle" baseline, fontSize/2 down; the browser
// puts its baseline in the middle of the line-height using the font's own
// ascent and descent (A, D), i.e. (lineHeight·size)/2 + (A − D)/2 down. So
//   lift = (lineHeight − 1)/2 · size + (A − D)/2 − m
// where m is how far below the canvas's "middle" line the alphabetic baseline
// sits — MEASURED, because the engines disagree about where "middle" is.
// ⚠️ Chromium takes the middle of the font's ascent/descent box (m = (A − D)/2,
// which is the flat 0.125 × size); WebKit, the iPhone's engine, takes the
// middle of the em box (m = A − size/2). Each assumed formula is right in one
// engine and off by ~0.03 × size in the other, which a fitted sticky note's
// big words show as a jump when the editor closes (2.3pt at Chromium on the
// formula written for WebKit; sticky-note e2e, 2026-10-23). m is read as the
// difference between the box's ascent above the two baselines.
const liftCache = new Map<string, number>()
function editorLift(px: number, family: string): number {
  const key = `${px.toFixed(2)}|${family}`
  const hit = liftCache.get(key)
  if (hit !== undefined) return hit
  let lift = px * (LINE_HEIGHT - 1) / 2
  try {
    const ctx = document.createElement('canvas').getContext('2d')
    if (ctx) {
      ctx.font = `${px}px ${family}`
      ctx.textBaseline = 'alphabetic'
      const a = ctx.measureText('M')
      ctx.textBaseline = 'middle'
      const mid = ctx.measureText('M')
      const A = a.fontBoundingBoxAscent
      const D = a.fontBoundingBoxDescent
      const fromMiddle = mid.fontBoundingBoxAscent
      if (A > 0 && D >= 0 && Number.isFinite(fromMiddle)) lift += (A - D) / 2 - (A - fromMiddle)
    }
  } catch {
    // No canvas metrics: the flat nudge it always was.
  }
  liftCache.set(key, lift)
  return lift
}

// Rich-text editor: a contentEditable seeded from the annotation's runs. The
// browser handles selection-based styling; the pill drives it through the
// `format` handle (execCommand), and on commit the DOM is parsed back into runs.
function TextEditor({
  annotation,
  scale,
  apiRef,
  onDraft,
  onCommit,
  onCancel
}: {
  annotation: TextAnnotation
  scale: number
  apiRef: React.MutableRefObject<{ format: (kind: 'bold' | 'italic' | 'underline' | 'link') => void } | null>
  // A sticky note's words as they're typed, so the card can follow them.
  onDraft?: (runs: TextRun[]) => void
  onCommit: (runs: TextRun[]) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  // A sticky note is typed on at the size and place its words will have once
  // the editor closes — fitted, centred — so nothing jumps when it does
  // (James, 2026-10-13: "you should see immediately in preview so it's not
  // different when you click away"). Follows the draft, keystroke by keystroke.
  const [draftRuns, setDraftRuns] = useState<TextRun[] | null>(null)
  const nl = annotation.note
    ? noteLayout(draftRuns ? { ...annotation, runs: draftRuns, text: runsToPlainText(draftRuns) } : annotation)
    : null
  const fs = nl ? nl.fontSize : annotation.fontSize
  // Suppress the very first blur so a focus race in Firefox doesn't silently
  // delete the empty annotation before the user gets a chance to type.
  const justMountedRef = useRef(true)
  // True while a formatting prompt (link URL) has stolen focus, so the ensuing
  // blur doesn't commit and tear the editor down mid-operation.
  const formattingRef = useRef(false)
  const committedRef = useRef(false)
  const wrapped = !!annotation.wrapWidth && annotation.wrapWidth > 0

  // Seed the editable HTML from the runs, once, then focus + select all so the
  // first keystroke replaces the placeholder text (matching the old input).
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.innerHTML = runsToHtml(effectiveRuns(annotation))
    // ⚠️ Without scrolling: a plain focus() scrolled the row of pages (Page
    // scrolling horizontal) to bring the box into view, so a note placed
    // near a page's edge left the reader between two pages (James, 2026-10-18).
    el.focus({ preventScroll: true })
    selectAllContents(el)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const t = requestAnimationFrame(() => {
      if (document.activeElement !== ref.current) ref.current?.focus({ preventScroll: true })
      justMountedRef.current = false
    })
    return () => cancelAnimationFrame(t)
  }, [])

  // Publish the imperative format handle for the pill.
  useEffect(() => {
    apiRef.current = {
      format(kind) {
        const el = ref.current
        if (!el) return
        if (kind === 'link') {
          // A prompt blurs the editor and drops the selection, so save the range
          // first and restore it before applying the link.
          const sel = window.getSelection()
          const saved = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
          formattingRef.current = true
          // A dialog of the app's own (lib/notice), so
          // the answer comes later and the blur guard stays up until it does.
          void askText(getT()('annotate.text.link_prompt_selection'), '').then((url) => {
            // Checked while the prompt's blur guard is still up, so the alert
            // can't commit the edit underneath it either.
            const href = url && url.trim() ? userLinkHref(url) : null
            if (url && url.trim() && !href) notice(getT()('annotate.text.link_invalid', { url: url.trim() }))
            if (!el.isConnected) {
              formattingRef.current = false
              return
            }
            el.focus()
            if (saved) {
              const s = window.getSelection()
              s?.removeAllRanges()
              s?.addRange(saved)
            }
            formattingRef.current = false
            if (url === null) return
            if (!url.trim()) document.execCommand('unlink')
            else if (href) document.execCommand('createLink', false, href)
          })
          return
        }
        el.focus()
        try { document.execCommand('styleWithCSS', false, 'false') } catch { /* ignore */ }
        document.execCommand(kind)
      }
    }
    return () => {
      apiRef.current = null
    }
  }, [apiRef])

  function commit() {
    if (committedRef.current) return
    committedRef.current = true
    const el = ref.current
    onCommit(el ? parseRunsFromDom(el) : [])
  }

  return (
    <div
      ref={ref}
      // Hooks the `.upd-text-editor a` rule in index.css, which gives a link
      // the underline the export will draw — Tailwind's preflight strips it.
      className="upd-text-editor"
      contentEditable
      suppressContentEditableWarning
      // Paste as plain text. A rich paste brought the source page's markup in
      // with it — its links (any scheme), remote images that loaded from a
      // third party the moment they landed, and bold/italic spans the run
      // parser then half-understood. Styling is the pill's job.
      onInput={() => {
        if (!annotation.note || !ref.current) return
        const runs = parseRunsFromDom(ref.current)
        setDraftRuns(runs)
        onDraft?.(runs)
      }}
      onPaste={(e) => {
        const text = e.clipboardData.getData('text/plain')
        e.preventDefault()
        if (text) document.execCommand('insertText', false, text.replace(/\s*[\r\n]+\s*/g, ' '))
      }}
      onBlur={() => {
        // If we blur in the same frame as mount (focus never landed), or a link
        // prompt has focus, keep the editor open.
        if (justMountedRef.current) {
          ref.current?.focus({ preventScroll: true })
          return
        }
        if (formattingRef.current) return
        commit()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          // A box being typed for the first time has nothing to go back to:
          // Escape finishes it and keeps the words. On one that already had
          // words it still puts those back.
          if (!annotation.text.trim() && ref.current?.textContent?.trim()) {
            commit()
            return
          }
          // Block the trailing blur (fired as we unmount) from committing the
          // discarded edits over the original annotation.
          committedRef.current = true
          onCancel()
        }
      }}
      style={{
        position: 'absolute',
        // Pixel-align with the committed Konva <Text> so glyphs don't shift when
        // the edit ends: the box is lifted so the browser's baseline meets
        // Konva's — see editorLift. The dashed affordance uses `outline` (no
        // layout effect) and padding is zero, so the left edge matches Konva's
        // x exactly.
        // A sticky note's words sit inside its card, where noteLayout puts
        // them, at the size it gives them.
        // ⚠️ Centred, the box is centred on the card too: the slack its width
        // is given below (half a point and a pixel) would otherwise all be on
        // the right, and the typed words sat half of it — 0.8pt at this zoom —
        // right of where the canvas then drew them.
        left: (annotation.x + (nl ? nl.inset : 0)) * scale - (nl && annotation.noteCentre ? (0.5 * scale + 1) / 2 : 0),
        top: (annotation.y + (nl ? nl.top : 0)) * scale - editorLift(fs * scale, FONT_STACK[annotation.fontFamily ?? 'sans']),
        color: annotation.color,
        fontSize: (fs * scale) + 'px',
        fontFamily: FONT_STACK[annotation.fontFamily ?? 'sans'],
        lineHeight: (fs * LINE_HEIGHT * scale) + 'px',
        textAlign: annotation.noteCentre ? 'center' : undefined,
        // A box with a wrap width wraps as it is typed, at exactly the width
        // the canvas will wrap it at; one without stays the single growing line
        // it has always been.
        whiteSpace: wrapped ? 'pre-wrap' : 'pre',
        // ⚠️ A note gets the half point `noteLayout`'s fit allows ("fits" is
        // width ≤ innerWidth + 0.5) and a pixel for the browser's rounding: at
        // exactly the inner width a fitted word sized to the edge broke in two
        // the moment the editor opened ("mhf" → "mh" / "f", James 2026-10-18).
        width: nl ? (nl.innerWidth + 0.5) * scale + 1 + 'px' : wrapped ? annotation.wrapWidth! * scale + 'px' : undefined,
        background: 'transparent',
        border: 'none',
        outline: '1px dashed #ea580c',
        outlineOffset: '1px',
        padding: 0,
        margin: 0,
        boxSizing: 'content-box',
        minWidth: wrapped ? undefined : '120px',
        minHeight: fs * LINE_HEIGHT * scale + 'px',
        height: wrapped ? undefined : annotation.fontSize * LINE_HEIGHT * scale + 'px',
        zIndex: 10
      }}
    />
  )
}
