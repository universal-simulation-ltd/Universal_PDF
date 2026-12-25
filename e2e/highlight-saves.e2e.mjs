// A mark is as see-through in the saved file as it looks on screen.
//
//   ./scripts/preview.sh              # or preview.ps1 — Universal PDF is :5174
//   npm run test:highlight-saves      # in another terminal
//
// A highlighter stroke used to be saved as a short line per segment, each with
// round ends over the next one's: at 40% those overlaps added up to solid
// colour and hid the words (found 2026-12-25). So every kind of mark is put on
// a white and a coloured page, upright and turned, and the page in the app is
// compared with the page in the file, pixel by pixel. Run it in WebKit too:
// Apple's engine strokes a long path in several pieces, which overlap.
//
// OUT=<folder> keeps the saved file and both sets of pictures, for a look in
// another PDF reader.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PDFDict, PDFDocument, PDFName, PDFNumber, degrees, rgb } from 'pdf-lib'
import { keepAppModuleUrls } from './app-modules.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174/'
const OUT = process.env.OUT
const BROWSER = process.env.E2E_BROWSER || 'chromium'

const PLAYWRIGHT_CANDIDATES = [
  '../../Universal_Beam/node_modules/playwright/index.js',
  '../../Universal_Exports/node_modules/playwright/index.js',
  '../../Universal_Video/node_modules/playwright/index.js',
  '../../../backoffice/universal-platform/node_modules/playwright/index.js',
  '../node_modules/playwright/index.js',
]

async function loadPlaywright() {
  for (const rel of PLAYWRIGHT_CANDIDATES) {
    let mod
    try {
      mod = (await import(pathToFileURL(join(HERE, rel)).href)).default
    } catch {
      continue
    }
    try {
      const probe = await mod[BROWSER].launch()
      await probe.close()
      return mod
    } catch {
      /* try the next one */
    }
  }
  console.error('No usable Playwright found. Install it in a sibling Universal app.')
  process.exit(2)
}

const failures = []
function check(label, condition, detail) {
  if (condition) console.log(`  ✓ ${label}`)
  else {
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`)
    failures.push(label)
  }
}

// ── Four pages: white and coloured, upright and turned ───────────────────────
const PAGES = [
  { name: 'white', paper: [1, 1, 1], turn: 0 },
  { name: 'coloured', paper: [0.75, 0.88, 0.96], turn: 0 },
  { name: 'white, turned', paper: [1, 1, 1], turn: 90 },
  { name: 'coloured, turned', paper: [0.75, 0.88, 0.96], turn: 270 },
]
const doc = await PDFDocument.create()
for (const { paper, turn } of PAGES) {
  const page = doc.addPage([400, 400])
  page.setRotation(degrees(turn))
  page.drawRectangle({ x: 0, y: 0, width: 400, height: 400, color: rgb(...paper) })
  // Thick black bars stand for the words: a pixel inside one is sure to be ink,
  // whatever the font. Laid out the same whichever way the page is turned.
  for (let i = 0; i < 4; i++) page.drawRectangle({ x: [56, 136, 256, 336][i], y: 20, width: 8, height: 360, color: rgb(0, 0, 0) })
  for (let i = 0; i < 4; i++) page.drawRectangle({ x: 20, y: [56, 136, 256, 336][i], width: 360, height: 8, color: rgb(0, 0, 0) })
}
const pdf = Buffer.from(await doc.save())

// ── The marks, as the app stores them ────────────────────────────────────────
// Hand-drawn strokes have a point every few pixels; so do these.
const curve = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1))).flat()
const wave = curve(70, (t) => [40 + t * 320, 40 + Math.sin(t * 9) * 8])
const loop = curve(90, (t) => [110 + Math.cos(t * 7.5) * 45, 150 + Math.sin(t * 7.5) * 35])
const scribble = curve(60, (t) => [220 + (Math.round(t * 5) % 2 ? 1 - ((t * 5) % 1) : (t * 5) % 1) * 130, 115 + t * 70])
const HIGHLIGHT = { type: 'draw', opacity: 0.4, strokeWidth: 18 }
const MARKS = [
  { ...HIGHLIGHT, color: '#eab308', points: wave },
  { ...HIGHLIGHT, color: '#22c55e', points: loop },
  { ...HIGHLIGHT, color: '#eab308', points: scribble },
  // Two highlights over each other DO darken, on screen and in the file.
  { ...HIGHLIGHT, color: '#ec4899', points: [40, 215, 200, 217, 360, 215] },
  { ...HIGHLIGHT, color: '#eab308', points: [200, 200, 202, 215, 200, 235] },
  { type: 'draw', color: '#1d4ed8', strokeWidth: 4, points: curve(60, (t) => [40 + t * 140, 265 + Math.sin(t * 14) * 10]) },
  { type: 'draw', shape: 'line', color: '#dc2626', strokeWidth: 5, points: [210, 255, 350, 280] },
  { type: 'rect', color: '#7c3aed', filled: true, x: 40, y: 300, width: 50, height: 30 },
  { type: 'rect', color: '#7c3aed', x: 110, y: 300, width: 50, height: 30 },
  { type: 'ellipse', color: '#0891b2', filled: true, x: 180, y: 300, width: 50, height: 30 },
  { type: 'ellipse', color: '#0891b2', x: 250, y: 300, width: 50, height: 30 },
  { type: 'tick', color: '#16a34a', x: 320, y: 300, size: 24 },
  { type: 'cross', color: '#dc2626', x: 355, y: 300, size: 22 },
]

// ── In the app ───────────────────────────────────────────────────────────────
const playwright = await loadPlaywright()
const browser = await playwright[BROWSER].launch()
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
await keepAppModuleUrls(context)
const page = await context.newPage()
page.on('pageerror', (e) => failures.push('page error: ' + e.message))
try {
  await page.goto(BASE, { waitUntil: 'load' })
} catch {
  console.error(`Could not reach ${BASE} — start the dev server first (npm run dev).`)
  await browser.close()
  process.exit(2)
}
await page.setInputFiles('input[type=file]', { name: 'marks.pdf', mimeType: 'application/pdf', buffer: pdf })
await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
await page.waitForTimeout(700)

// One stroke by hand first, so what is stored is what the highlighter makes.
await page.getByRole('button', { name: 'Highlighter', exact: true }).first().click()
const first = await page.locator('[data-page-index="0"] canvas').first().boundingBox()
const k = first.width / 400
const at = (x, y) => [first.x + x * k, first.y + y * k]
await page.mouse.move(...at(40, 355))
await page.mouse.down()
for (let i = 1; i <= 40; i++) await page.mouse.move(...at(40 + i * 8, 355 + Math.sin(i / 4) * 4))
await page.mouse.up()
await page.waitForTimeout(300)

const byHand = await page.evaluate(
  async ({ marks, count }) => {
    const { useAnnotationStore } = await (globalThis.__appImport ?? ((p) => import(p)))('/src/stores/annotationStore.ts')
    const hand = useAnnotationStore.getState().annotations[0]
    const all = []
    for (let pageIndex = 0; pageIndex < count; pageIndex++) {
      all.push({ ...hand, id: crypto.randomUUID(), pageIndex })
      for (const m of marks) all.push({ ...m, id: crypto.randomUUID(), pageIndex })
    }
    useAnnotationStore.setState({ annotations: all, selectedId: null, selectedIds: [] })
    useAnnotationStore.getState().setTool('select')
    return { type: hand.type, opacity: hand.opacity, points: hand.points.length / 2 }
  },
  { marks: MARKS, count: PAGES.length },
)
check('the highlighter makes a see-through stroke of many points', byHand.opacity > 0 && byHand.opacity < 1 && byHand.points > 20, JSON.stringify(byHand))

const saved = Buffer.from(
  await page.evaluate(async () => {
    const load = globalThis.__appImport ?? ((p) => import(p))
    const { useAnnotationStore } = await load('/src/stores/annotationStore.ts')
    const { usePdfStore } = await load('/src/stores/pdfStore.ts')
    const { buildAnnotatedPdfBytes } = await load('/src/lib/export.ts')
    const out = await buildAnnotatedPdfBytes(usePdfStore.getState().sourceBytes.slice(0), useAnnotationStore.getState().annotations, 1)
    let s = ''
    for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.subarray(i, i + 8192))
    return btoa(s)
  }),
  'base64',
)
if (OUT) {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, 'marks.pdf'), saved)
}

// ── Side by side ─────────────────────────────────────────────────────────────
for (const [index, { name }] of PAGES.entries()) {
  console.log(`\n${name}`)
  const sheet = page.locator(`[data-page-index="${index}"] canvas`).first()
  await sheet.scrollIntoViewIfNeeded()
  await page.mouse.move(5, 450)
  await page.waitForTimeout(900)
  const screen = await sheet.evaluate(async (canvas) => {
    // The page and the marks are canvases one over the other.
    const box = canvas.getBoundingClientRect()
    const out = document.createElement('canvas')
    out.width = Math.round(box.width)
    out.height = Math.round(box.height)
    const ctx = out.getContext('2d')
    for (const c of canvas.closest('[data-page-index]').querySelectorAll('canvas')) {
      const b = c.getBoundingClientRect()
      if (b.width && getComputedStyle(c).display !== 'none') ctx.drawImage(c, b.x - box.x, b.y - box.y, b.width, b.height)
    }
    return { url: out.toDataURL(), width: out.width, height: out.height }
  })
  const result = await page.evaluate(
    async ({ file, index, screen, view }) => {
      const load = globalThis.__appImport ?? ((p) => import(p))
      const { openPdf } = await load('/src/lib/pdfjs.ts')
      const pdfPage = await (await openPdf(Uint8Array.from(atob(file), (c) => c.charCodeAt(0))).promise).getPage(index + 1)
      const viewport = pdfPage.getViewport({ scale: screen.width / view })
      const canvas = document.createElement('canvas')
      canvas.width = screen.width
      canvas.height = screen.height
      const ctx = canvas.getContext('2d')
      await pdfPage.render({ canvasContext: ctx, viewport }).promise
      const shown = document.createElement('canvas')
      shown.width = screen.width
      shown.height = screen.height
      const sctx = shown.getContext('2d')
      const img = new Image()
      img.src = screen.url
      await img.decode()
      sctx.drawImage(img, 0, 0)
      const a = sctx.getImageData(0, 0, screen.width, screen.height).data
      const b = ctx.getImageData(0, 0, screen.width, screen.height).data
      // Edges are smoothed a little differently, so a pixel counts as wrong
      // only when nothing within two pixels of it, in the file, is its colour.
      const { width: w, height: h } = screen
      const near = (i, j) => Math.max(Math.abs(a[i] - b[j]), Math.abs(a[i + 1] - b[j + 1]), Math.abs(a[i + 2] - b[j + 2])) <= 12
      const matched = (x, y) => {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && near((y * w + x) * 4, ((y + dy) * w + x + dx) * 4)) return true
          }
        }
        return false
      }
      // A smoothed edge pixel is its own colour, found nowhere else: look only
      // at pixels whose neighbours on screen agree with them.
      const flat = (x, y) => [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dy]) => {
        const i = (y * w + x) * 4
        const j = ((y + dy) * w + x + dx) * 4
        return Math.abs(a[i] - a[j]) + Math.abs(a[i + 1] - a[j + 1]) + Math.abs(a[i + 2] - a[j + 2]) < 12
      })
      let off = 0
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (flat(x, y) && !matched(x, y)) off++
      const px = (d, x, y) => {
        const s = screen.width / view
        const i = (Math.round(y * s) * screen.width + Math.round(x * s)) * 4
        return [d[i], d[i + 1], d[i + 2]]
      }
      // On the pink highlight, between the bars and on one; where the yellow
      // one crosses it.
      const spots = { 'on the paper': [100, 216], 'over a word': [60, 216], 'where two highlights cross': [201, 216] }
      return {
        share: off / (a.length / 4),
        spots: Object.entries(spots).map(([label, [x, y]]) => ({ label, screen: px(a, x, y), saved: px(b, x, y) })),
        url: canvas.toDataURL(),
      }
    },
    { file: saved.toString('base64'), index, screen, view: 400 },
  )
  if (OUT) {
    writeFileSync(join(OUT, `${index + 1}-screen.png`), Buffer.from(screen.url.split(',')[1], 'base64'))
    writeFileSync(join(OUT, `${index + 1}-saved.png`), Buffer.from(result.url.split(',')[1], 'base64'))
  }
  for (const s of result.spots) {
    check(`${s.label}: the same colour in the file`, s.screen.every((v, i) => Math.abs(v - s.saved[i]) <= 6), JSON.stringify(s))
  }
  const [paper, word] = result.spots
  const light = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
  check('the word under a highlight still stands out', light(paper.saved) - light(word.saved) > 90, JSON.stringify([paper.saved, word.saved]))
  check('the page as a whole is the page on screen', result.share < 0.001, `${(result.share * 100).toFixed(2)}% of it differs`)
}

// A stroke is one path: hundreds of pieces is what went wrong.
const file = await PDFDocument.load(saved)
const states = file.getPage(0).node.Resources().lookup(PDFName.of('ExtGState'), PDFDict)
const strokes = states.keys().filter((key) => (states.lookup(key, PDFDict).lookupMaybe(PDFName.of('CA'), PDFNumber)?.asNumber() ?? 1) < 1).length

// ── With something blacked out as well ───────────────────────────────────────
// That page is saved as a picture of itself, and the others are copied across.
console.log('\nwith a Black out on the first page')
const mixed = await page.evaluate(async (count) => {
  const load = globalThis.__appImport ?? ((p) => import(p))
  const { useAnnotationStore } = await load('/src/stores/annotationStore.ts')
  const { usePdfStore } = await load('/src/stores/pdfStore.ts')
  const { buildAnnotatedPdfBytes } = await load('/src/lib/export.ts')
  const { openPdf } = await load('/src/lib/pdfjs.ts')
  const marks = [...useAnnotationStore.getState().annotations, { id: crypto.randomUUID(), pageIndex: 0, type: 'redact', x: 300, y: 330, width: 60, height: 40 }]
  const doc = await openPdf(await buildAnnotatedPdfBytes(usePdfStore.getState().sourceBytes.slice(0), marks, 1)).promise
  const out = []
  for (let i = 0; i < count; i++) {
    const p = await doc.getPage(i + 1)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 400
    const ctx = canvas.getContext('2d')
    await p.render({ canvasContext: ctx, viewport: p.getViewport({ scale: 1 }) }).promise
    out.push([...ctx.getImageData(100, 216, 1, 1).data.slice(0, 3)])
  }
  return out
}, 2)
const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 8)
check('its highlights are still see-through', close(mixed[0], [247, 182, 214]), JSON.stringify(mixed[0]))
check('and so are the next page’s', close(mixed[1], [209, 163, 208]), JSON.stringify(mixed[1]))

console.log('')
check('each see-through mark is drawn once', strokes === MARKS.filter((m) => m.opacity).length + 1, `${strokes} pieces`)

await browser.close()
console.log(failures.length ? `\n${failures.length} failed` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
