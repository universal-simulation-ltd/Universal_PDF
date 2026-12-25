// A blacked-out page leaves nothing of itself in the saved file.
//
//   npm run test:redact-removes       # with the dev server running
//
// Goes through the real save, on the website and on the phone, with a document
// that repeats itself everywhere a PDF can (e2e/whole-file.mjs), then reads the
// whole file that comes out. Pages without a box have to come through as they
// were, their links included.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { keepAppModuleUrls } from './app-modules.mjs'
import { KEPT, SECRETS, linksOnPageOne, pageObjects, sampleDocument, wholeFile } from './whole-file.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174/'

const PLAYWRIGHT_CANDIDATES = [
  '../../Universal_Beam/node_modules/playwright/index.js',
  '../../Universal_Exports/node_modules/playwright/index.js',
  '../../Universal_Video/node_modules/playwright/index.js',
  '../../../backoffice/universal-platform/node_modules/playwright/index.js',
  '../node_modules/playwright/index.js',
]

async function launch() {
  for (const rel of PLAYWRIGHT_CANDIDATES) {
    try {
      const mod = (await import(pathToFileURL(join(HERE, rel)).href)).default
      return await mod[process.env.E2E_BROWSER || 'chromium'].launch()
    } catch {
      // Try the next one.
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

const buffer = Buffer.from(await sampleDocument())
{
  const all = await wholeFile(buffer)
  const missing = [...Object.values(SECRETS), ...KEPT].filter((w) => !all.includes(w))
  check('the reader finds every word in the original', missing.length === 0, missing.join(', '))
}

async function readBack(bytes) {
  const all = await wholeFile(bytes)
  for (const [where, word] of Object.entries(SECRETS)) check(`gone: ${where}`, !all.includes(word))
  for (const word of KEPT) check(`still there: ${word}`, all.includes(word))
  check('four pages, and no page besides', (await pageObjects(bytes)) === 4, `${await pageObjects(bytes)}`)
  const links = await linksOnPageOne(bytes)
  check('every link still leads where it did', JSON.stringify(links) === JSON.stringify([2, 2, 2, 'https://example.com/kept', 1, 3]), JSON.stringify(links))
}

const browser = await launch()
async function open(options, url) {
  const context = await browser.newContext({ acceptDownloads: true, ...options })
  await keepAppModuleUrls(context)
  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push('page error: ' + e.message))
  await page.goto(url, { waitUntil: 'load' })
  return { context, page }
}
const confirm = (page) => page.getByPlaceholder(/REDACT/)
const saved = async (page, button) => {
  await button.waitFor()
  await page.waitForFunction((b) => !b.disabled, await button.elementHandle(), { timeout: 60000 })
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), button.click()])
  return readFileSync(await download.path())
}

console.log('\nThe website: a box on page 3, then Save')
{
  const { context, page } = await open({ viewport: { width: 1280, height: 900 } }, BASE)
  await page.setInputFiles('input[type=file]', { name: 'sample.pdf', mimeType: 'application/pdf', buffer })
  await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
  await page.evaluate(async () => {
    const imp = globalThis.__appImport ?? ((p) => import(p))
    const { useAnnotationStore } = await imp('/src/stores/annotationStore.ts')
    useAnnotationStore.getState().add({ id: 'box', pageIndex: 2, type: 'redact', x: 40, y: 110, width: 300, height: 50 })
  })
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /Export/ }).last().click()
  await page.waitForSelector('text=Export PDF')
  await confirm(page).fill('REDACT')
  await readBack(await saved(page, page.getByRole('button', { name: /^\W*Download/ }).first()))
  await context.close()
}

console.log('\nThe phone: Black out on page 3, then Share')
{
  const { context, page } = await open({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, `${BASE}?app`)
  await page.evaluate(async (bytes) => {
    const imp = globalThis.__appImport ?? ((p) => import(p))
    const { usePdfStore } = await imp('/src/stores/pdfStore.ts')
    await usePdfStore.getState().loadFile(new File([new Uint8Array(bytes)], 'sample.pdf', { type: 'application/pdf' }))
  }, [...buffer])
  const third = page.locator('[data-page-index="2"]')
  await third.waitFor({ state: 'attached', timeout: 30000 })
  await third.scrollIntoViewIfNeeded()
  await third.locator('canvas').first().waitFor()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Mark up' }).click()
  await page.getByRole('button', { name: 'Black out', exact: true }).click()
  await third.scrollIntoViewIfNeeded()
  await page.waitForTimeout(800)
  const box = await third.boundingBox()
  await page.mouse.move(box.x + 60, box.y + 80)
  await page.mouse.down()
  for (const x of [100, 150, 200]) await page.mouse.move(box.x + x, box.y + 80, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const drawn = await page.evaluate(async () => {
    const imp = globalThis.__appImport ?? ((p) => import(p))
    const { useAnnotationStore } = await imp('/src/stores/annotationStore.ts')
    const { useNav } = await imp('/src/native/nav.ts')
    const all = useAnnotationStore.getState().annotations.map((a) => `${a.type} ${a.shape} ${a.pageIndex}`)
    useNav.getState().push('share')
    return all
  })
  check('one stroke, on page 3', drawn.join() === 'redact stroke 2', drawn.join())
  await confirm(page).fill('REDACT')
  await readBack(await saved(page, page.getByRole('button', { name: 'Save to Files' })))
  await context.close()
}

console.log('\nMerge: every page once, and links that work')
{
  const { context, page } = await open({}, BASE)
  const merged = await page.evaluate(async (bytes) => {
    const { mergePdfs } = await import('/src/lib/convert.ts')
    const file = () => new Uint8Array(bytes).buffer
    return [...(await mergePdfs([file(), file()]))]
  }, [...buffer])
  const bytes = new Uint8Array(merged)
  check('eight pages, and no page besides', (await pageObjects(bytes)) === 8, `${await pageObjects(bytes)}`)
  const links = await linksOnPageOne(bytes)
  check('links lead to pages of the file', JSON.stringify(links.filter((l) => typeof l === 'number')) === '[2,2,1,3]', JSON.stringify(links))
  await context.close()
}

await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} failed`)
  process.exit(1)
}
console.log('\nall passed')
