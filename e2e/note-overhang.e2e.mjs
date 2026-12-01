// Sticky notes hanging over the page edge.
//
//   ./scripts/preview.sh              # or preview.ps1 — Universal PDF is :5174
//   npm run test:note-overhang        # in another terminal
//
// What is pinned (James, 2026-10-18: "Could we show sticky notes over pages?"
// — and, asked what the saved file should do: "hang over, fold to icon"):
//
//   • A note past the page's edge shows past it, over the gap, on top.
//   • Only the part outside the page is the overlay: inside the page, presses
//     still reach the note on the page itself.
//   • A press on the overhang drags the note.
//   • Export: a note hanging over is saved as a folded PDF sticky note at the
//     edge (its words in it, no card printed); a note wholly on its page is
//     printed as a card, as before.

import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { keepAppModuleUrls } from './app-modules.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174/'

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
      const probe = await mod.chromium.launch()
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
const json = (v) => JSON.stringify(v)

const { PDFDocument } = await import('pdf-lib')
const doc = await PDFDocument.create()
doc.addPage([595, 842])
doc.addPage([595, 842])
const pdf = Buffer.from(await doc.save())

const playwright = await loadPlaywright()
const browser = await playwright.chromium.launch()
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
await keepAppModuleUrls(context)
const page = await context.newPage()
page.on('pageerror', (e) => failures.push('page error: ' + e.message))
await context.addInitScript(() => window.localStorage.setItem('universal:mock_session', 'james'))
try {
  await page.goto(`${BASE}?mockauth=1`, { waitUntil: 'load' })
} catch {
  console.error(`Could not reach ${BASE} — start the dev server first (npm run dev).`)
  await browser.close()
  process.exit(2)
}
await page.setInputFiles('input[type=file]', { name: 'two.pdf', mimeType: 'application/pdf', buffer: pdf })
await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
await page.waitForTimeout(600)
const store = (fn, arg) =>
  page.evaluate(
    async ({ src, arg }) => {
      const { useAnnotationStore } = await (globalThis.__appImport ?? ((p) => import(p)))('/src/stores/annotationStore.ts')
      // eslint-disable-next-line no-new-func
      return new Function('s', 'arg', src)(useAnnotationStore.getState(), arg)
    },
    { src: fn, arg },
  )
const note = async () => (await store('return s.annotations')).find((a) => a.id === 'n')
const box = await page.locator('[data-page-index="0"]').boundingBox()
const k = box.width / 595
const cx = (x) => box.x + x * k
const cy = (y) => box.y + y * k
// What the screen shows at a client point.
const pixel = async (x, y) => {
  const png = (await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })).toString('base64')
  return page.evaluate(async (png) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + png
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }, png)
}
const PAPER = await page.evaluate(async () => (await (globalThis.__appImport ?? ((p) => import(p)))('/src/lib/textLayout.ts')).notePaper('#a855f7'))
const paperRgb = [1, 3, 5].map((i) => parseInt(PAPER.slice(i, i + 2), 16))
const near = (px, want, tol = 8) => px && want.every((c, i) => Math.abs(px[i] - c) <= tol)

console.log('\na note over the right edge')
// 180pt wide from x 480: 65pt of it past the edge.
await store('s.add({ id: "n", type: "text", pageIndex: 0, x: 480, y: 200, text: "Hanging over the edge", color: "#1f2937", fontSize: 14, note: "#a855f7", wrapWidth: 180 }); s.setSelected(null)')
await page.waitForTimeout(500)
check('the part past the edge is drawn', (await page.locator('[data-note-overhang="n"]').count()) === 1)
const gapX = cx(595) + 20
const midY = cy(260)
check('…visible over the gap, in the note\'s paper', near(await pixel(gapX, midY), paperRgb), json({ got: await pixel(gapX, midY), want: paperRgb }))
check('…and on top there', await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-note-overhang]')?.dataset.noteOverhang === 'n', { x: gapX, y: midY }))
check('inside the page, presses still reach the page\'s own layer', await page.evaluate(({ x, y }) => !document.elementFromPoint(x, y)?.closest('[data-note-overhang]'), { x: cx(500), y: midY }))
await page.screenshot({ path: join(process.env.SHOTS ?? tmpdir(), 'note-overhang.png') })

console.log('\nselected')
await store('s.setSelected("n")')
await page.waitForTimeout(400)
// Along the note's top edge, past the page: some of it is the orange dash.
const edge = []
for (let i = 0; i < 14; i++) edge.push(await pixel(cx(595) + 6 + i, cy(200) + 0.5))
const ORANGE = [234, 88, 12]
check('the selection border carries on past the edge', edge.some((px) => near(px, ORANGE, 40)), json(edge))
await page.screenshot({ path: join(process.env.SHOTS ?? tmpdir(), 'note-overhang-selected.png') })
await store('s.setSelected(null)')
await page.waitForTimeout(300)
check('…and goes when it is let go', !(await (async () => { const e = []; for (let i = 0; i < 14; i++) e.push(await pixel(cx(595) + 6 + i, cy(200) + 0.5)); return e })()).some((px) => near(px, ORANGE, 40)))

console.log('\nclicking the overhang')
await store('s.setSelected(null)')
await page.waitForTimeout(200)
{
  const before = await note()
  await page.mouse.click(gapX, midY)
  await page.waitForTimeout(400)
  const after = await note()
  check('a plain click on the overhang selects the note without moving it', (await store('return s.selectedId')) === 'n' && after.x === before.x && after.y === before.y, json({ before: [before.x, before.y], after: [after.x, after.y] }))
}

console.log('\nresizing from the overhang')
{
  const handles = await page.locator('[data-note-handle]').evaluateAll((els) => els.map((e) => e.dataset.noteHandle))
  check('the right-hand handles are there past the edge', json(handles) === json(['tr', 'mr', 'br']), json(handles))
  const n0 = await note()
  const mr = await page.locator('[data-note-handle="mr"]').boundingBox()
  await page.mouse.move(mr.x + mr.width / 2, mr.y + mr.height / 2)
  await page.mouse.down()
  await page.mouse.move(mr.x + 20 * k, mr.y + mr.height / 2, { steps: 4 })
  await page.mouse.move(mr.x + mr.width / 2 + 30 * k, mr.y + mr.height / 2, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const n1 = await note()
  check('the side handle re-wraps it wider, left edge where it was', Math.abs(n1.wrapWidth - (n0.wrapWidth + 30)) < 1.5 && n1.x === n0.x && n1.fontSize === n0.fontSize, json({ before: n0.wrapWidth, after: n1.wrapWidth }))
  await store('s.undo()')
  await page.waitForTimeout(300)
  check('…and one undo puts it back', Math.abs((await note()).wrapWidth - n0.wrapWidth) < 0.01, json((await note()).wrapWidth))
  await store('s.setSelected("n")')
  await page.waitForTimeout(300)
  const br = await page.locator('[data-note-handle="br"]').boundingBox()
  await page.mouse.move(br.x + br.width / 2, br.y + br.height / 2)
  await page.mouse.down()
  await page.mouse.move(br.x + br.width / 2 + 36 * k, br.y + br.height / 2 + 30 * k, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const n2 = await note()
  const f = n2.wrapWidth / n0.wrapWidth
  check('a corner scales the card and its words together', f > 1.15 && Math.abs(n2.fontSize / n0.fontSize - f) < 0.01 && n2.x === n0.x && n2.y === n0.y, json({ f, font: [n0.fontSize, n2.fontSize] }))
  await store('s.undo()')
  await page.waitForTimeout(300)
}

console.log('\ntyping on it (double-click)')
// A fitted note whose one word is sized to the card's width (James,
// 2026-10-18: "first time after double click it cuts half").
await store('s.add({ id: "f", type: "text", pageIndex: 0, x: 470, y: 600, text: "mhf", color: "#1f2937", fontSize: 14, note: "#38bdf8", wrapWidth: 180, noteCentre: true, noteFit: true }); s.setSelected(null)')
await page.waitForTimeout(400)
await page.mouse.dblclick(cx(520), cy(660))
await page.waitForTimeout(500)
const ed = await page.evaluate(() => {
  const el = document.querySelector('[contenteditable="true"]')
  return el ? { h: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight), r: el.getBoundingClientRect().toJSON() } : null
})
check('the editor opens with the word on one line, not broken in two', ed && ed.h < ed.line * 1.5, json(ed))
check('…and its words show over the part past the edge', await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[contenteditable="true"]'), { x: Math.min(ed.r.right - 4, cx(595) + 10), y: ed.r.top + ed.r.height / 2 }))
check('while typing, no border or handles past the edge', (await page.locator('[data-note-handle]').count()) === 0 && (await page.locator('[data-note-overhang="f"] svg').count()) === 0)
await page.keyboard.press('Escape')
await page.waitForTimeout(200)
await store('s.setSelected(null)')
await page.mouse.dblclick(cx(600), cy(660))
await page.waitForTimeout(500)
check('a double-click on the overhang opens the editor too', (await page.locator('[contenteditable="true"]').count()) === 1)
await page.keyboard.press('Escape')
await store('s.remove("f"); s.setSelected(null)')
await page.waitForTimeout(300)

console.log('\ndragging it by the overhang')
await store('s.setSelected("n")')
await page.waitForTimeout(300)
check('selected, its edge handles stand past the page', (await page.locator('[data-note-handle]').count()) === 3)
await page.mouse.move(gapX, midY)
await page.mouse.down()
await page.mouse.move(gapX - 40, midY, { steps: 5 })
await page.mouse.move(gapX - 140 * k, midY, { steps: 8 })
// Its stand-in edge handles are drawn from where it WAS; mid-move they stand
// down rather than stay behind (James, 2026-10-18: "weird artifact left when
// dragging the post it note").
const handlesMidMove = await page.locator('[data-note-handle]').count()
await page.mouse.up()
await page.waitForTimeout(500)
check('mid-move, no edge handles are left where it was', handlesMidMove === 0, String(handlesMidMove))
let n = await note()
check('a press on the overhang drags the note', Math.abs(n.x - (480 - 140)) < 3 && Math.abs(n.y - 200) < 3, json([n.x, n.y]))
check('…and it is selected', (await store('return s.selectedId')) === 'n')
check('wholly on the page, nothing is drawn outside it', (await page.locator('[data-note-overhang]').count()) === 0)

console.log('\nexport')
const exportPage1 = (annotations) =>
  page.evaluate(
    async ({ src, annotations }) => {
      const { buildAnnotatedPdfBytes } = await (globalThis.__appImport ?? ((p) => import(p)))('/src/lib/export.ts')
      const { openPdf } = await (globalThis.__appImport ?? ((p) => import(p)))('/src/lib/pdfjs.ts')
      const bytes = Uint8Array.from(atob(src), (c) => c.charCodeAt(0))
      const out = await buildAnnotatedPdfBytes(bytes.buffer, annotations, 1)
      const d = await openPdf(out.slice()).promise
      const p = await d.getPage(1)
      const annots = (await p.getAnnotations()).map((a) => ({ type: a.subtype, contents: a.contentsObj?.str, rect: a.rect }))
      const text = (await p.getTextContent()).items.map((it) => it.str).join(' ')
      void d.destroy()
      return { annots, text }
    },
    { src: pdf.toString('base64'), annotations },
  )
const inside = await exportPage1([n])
check('a note wholly on its page is printed as a card', inside.text.includes('Hanging') && !inside.annots.some((a) => a.type === 'Text'), json(inside))
await store('s.update("n", { x: 480 })')
const over = await exportPage1([await note()])
const sticky = over.annots.find((a) => a.type === 'Text')
check('a note hanging over is saved as a folded sticky note', !!sticky && sticky.contents === 'Hanging over the edge', json(over.annots))
check('…at its corner, on the page', sticky && Math.abs(sticky.rect[0] - 480) < 1 && sticky.rect[2] <= 595 + 0.5 && Math.abs(sticky.rect[3] - (842 - 200)) < 1, json(sticky?.rect))
check('…and no card is printed', !over.text.includes('Hanging'), over.text)
check('the editor still has it open, not folded', !(await note()).noteFolded)

await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} failed`)
  process.exit(1)
}
console.log('\nall passed')
