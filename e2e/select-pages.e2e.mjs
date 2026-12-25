// Several pages at once: ticked in the page list, then saved as a PDF of their
// own, one PDF each, or deleted. The website's side pane, and the phone's Pages.
//
//   npm run dev -- --port 5174
//   node e2e/select-pages.e2e.mjs
//
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { keepAppModuleUrls } from './app-modules.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174/'
const SAMPLE = readFileSync(join(HERE, 'fixtures', 'sample.pdf')).toString('base64')
const BLANK = readFileSync(join(HERE, 'fixtures', 'about-blank.pdf')).toString('base64')

const PLAYWRIGHT_CANDIDATES = [
  '../../Universal_Beam/node_modules/playwright/index.js',
  '../../Universal_Exports/node_modules/playwright/index.js',
  '../../Universal_Video/node_modules/playwright/index.js',
  '../../../UNI_SIM_Assess/Ergo_Assess/frontend/node_modules/playwright/index.js',
  '../node_modules/playwright/index.js'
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
      continue
    }
  }
  console.error('No usable Playwright found — see e2e/exit-guard.e2e.mjs for the candidate list.')
  process.exit(2)
}

const failures = []
function check(label, condition, detail) {
  if (condition) console.log(`  ✓ ${label}`)
  else {
    console.log(`  ✗ ${label}${detail ? ` (${detail})` : ''}`)
    failures.push(label)
  }
}

const playwright = await loadPlaywright()
const browser = await playwright[process.env.E2E_BROWSER || 'chromium'].launch()
const { PDFDocument } = await import('pdf-lib')
const { readFile } = await import('node:fs/promises')
// Page n is 300 + n points wide, so a page is known by its size.
async function pdf(pages) {
  const doc = await PDFDocument.create()
  for (let i = 1; i <= pages; i++) doc.addPage([300 + i, 400]).drawText(`Page ${i}`, { x: 40, y: 300 })
  return Buffer.from(await doc.save())
}
const widths = async (bytes) => (await PDFDocument.load(bytes)).getPages().map((p) => Math.round(p.getWidth()) - 300)
async function saved(page, press) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), press()])
  return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) }
}
/** The files in a ZIP that stores without compressing, as ours do. */
function unzip(b) {
  const files = []
  let at = 0
  while (b.readUInt32LE(at) === 0x04034b50) {
    const size = b.readUInt32LE(at + 18)
    const n = b.readUInt16LE(at + 26)
    const x = b.readUInt16LE(at + 28)
    files.push({ name: b.subarray(at + 30, at + 30 + n).toString(), bytes: b.subarray(at + 30 + n + x, at + 30 + n + x + size) })
    at += 30 + n + x + size
  }
  return files
}
function watch(page) {
  page.on('pageerror', (e) => failures.push('page error: ' + e.message))
  page.on('dialog', (d) => {
    failures.push('a browser box: ' + d.message())
    void d.dismiss()
  })
}

for (const [width, height] of [[1280, 900], [375, 812]]) {
  console.log(`\nThe side pane, ${width} wide`)
  const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true })
  await context.addInitScript(() => localStorage.setItem('universal:mock_session', 'james'))
  const page = await context.newPage()
  watch(page)
  await page.goto(`${BASE}?mockauth=1`, { waitUntil: 'load' })
  await page.setInputFiles('input[type=file]', { name: 'six.pdf', mimeType: 'application/pdf', buffer: await pdf(6) })
  await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
  await page.evaluate(() => window.__stores.pdf.getState().setPageNavOpen(true))
  await page.waitForSelector('[data-thumb-page="0"] img', { timeout: 30000 })
  const thumb = (i) => page.locator(`[data-thumb-page="${i}"] button`).first()
  const bar = page.locator('[data-pages-picked]')

  await page.getByRole('button', { name: 'Select', exact: true }).last().click()
  await thumb(1).click()
  await thumb(3).click({ modifiers: ['Shift'] })
  await page.getByRole('checkbox', { name: 'Select page 6' }).click({ force: true })
  check('a tap, Shift+click and the box all tick', (await bar.innerText()).includes('4 pages selected'), await bar.innerText())
  if (process.env.SHOT) await page.waitForTimeout(500)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/select-${width}.png` })

  let f = await saved(page, () => bar.getByRole('button', { name: 'Save as one PDF' }).click())
  check('one PDF: only those pages, in order', f.name === 'six-p2-4,6.pdf' && JSON.stringify(await widths(f.bytes)) === '[2,3,4,6]', `${f.name} ${await widths(f.bytes)}`)

  f = await saved(page, () => bar.getByRole('button', { name: 'Save a PDF for each page' }).click())
  const files = unzip(f.bytes)
  check('a PDF each, in a ZIP', f.name === 'six-pages.zip' && files.map((x) => x.name).join() === 'six-p2.pdf,six-p3.pdf,six-p4.pdf,six-p6.pdf', `${f.name}: ${files.map((x) => x.name)}`)
  check('each holds its own page', (await Promise.all(files.map((x) => widths(x.bytes)))).join() === '2,3,4,6')
  check('the open document is untouched', (await page.evaluate(() => window.__stores.pdf.getState().numPages)) === 6)

  // A black-out box on a chosen page asks for the word first.
  await page.evaluate(() => window.__stores.ann.getState().add({ id: 'r', pageIndex: 1, type: 'redact', x: 20, y: 80, width: 100, height: 40, fill: '#000000' }))
  await bar.getByRole('button', { name: 'Save as one PDF' }).click()
  const ask = page.locator('[data-question="text"]')
  await ask.waitFor({ timeout: 10000 })
  await ask.locator('input').fill('redact')
  f = await saved(page, () => ask.locator('input').press('Enter'))
  check('a black-out box asks for the word, then saves', (await widths(f.bytes)).length === 4)

  await bar.getByRole('button', { name: 'Delete', exact: true }).click()
  const sure = page.locator('[data-question="confirm"]')
  await sure.waitFor({ timeout: 10000 })
  await sure.getByRole('button', { name: 'Delete' }).click()
  await page.waitForFunction(() => window.__stores.pdf.getState().numPages === 2, null, { timeout: 20000 })
  check('deleting leaves the other pages', true)
  await page.evaluate(() => window.__stores.pdf.getState().undoDocument())
  await page.waitForFunction(() => window.__stores.pdf.getState().numPages === 6, null, { timeout: 20000 })
  check('and one Undo brings them all back', true)

  await page.getByRole('button', { name: 'Select', exact: true }).last().click()
  await bar.getByRole('button', { name: 'All' }).click()
  check('every page ticked: no Delete, one has to stay', (await bar.getByRole('button', { name: 'Delete', exact: true }).count()) === 0)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  check('Done puts the list back', (await bar.count()) === 0)
  await context.close()
}

console.log('\nThe phone app')
{
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, acceptDownloads: true })
  await keepAppModuleUrls(context)
  const page = await context.newPage()
  watch(page)
  await page.goto(`${BASE}?app`, { waitUntil: 'load' })
  await page.waitForTimeout(1000)
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const imp = globalThis.__appImport ?? ((p) => import(p))
    const { usePdfStore } = await imp('/src/stores/pdfStore.ts')
    await usePdfStore.getState().loadFile(new File([bytes], 'six.pdf', { type: 'application/pdf' }))
    const { useNav } = await imp('/src/native/nav.ts')
    useNav.getState().push('pages')
  }, (await pdf(6)).toString('base64'))
  const sheet = (i) => page.locator(`[data-thumb-page="${i}"] button`).first()
  await sheet(0).waitFor({ timeout: 20000 })
  // Page 1 moved after page 2 first: what is saved follows the order shown.
  await page.getByRole('button', { name: 'Move page 1 down' }).click()
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await sheet(0).click()
  await sheet(1).click()
  await page.waitForTimeout(400)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/select-phone.png` })
  let f = await saved(page, () => page.locator('[data-pages-save-one]').click())
  check('one PDF, in the order they lie', JSON.stringify(await widths(f.bytes)) === '[2,1]', `${f.name} ${await widths(f.bytes)}`)
  f = await saved(page, () => page.locator('[data-pages-save-each]').click())
  check('or a PDF each', unzip(f.bytes).length === 2)
  await context.close()
}

await browser.close()
console.log(failures.length ? `\n${failures.length} failed:\n  ${failures.join('\n  ')}` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
