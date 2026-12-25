// Messages and questions are the app's own, never a browser box
// (lib/notice, components/Prompts/WebPrompts.tsx).
//
//   npm run dev -- --port 5174
//   node e2e/notices.e2e.mjs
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
const doc = await PDFDocument.create()
doc.addPage([595, 842])
const good = { name: 'good.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
const bad = { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf at all') }

for (const [w, h] of [[1280, 900], [375, 812]]) {
  console.log(`\nAt ${w} wide`)
  const context = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push('page error: ' + e.message))
  page.on('dialog', (d) => {
    failures.push('a browser box: ' + d.message())
    void d.dismiss()
  })
  await page.goto(BASE, { waitUntil: 'load' })
  const card = page.locator('[data-notice]')

  await page.setInputFiles('input[type=file]', bad)
  await card.waitFor({ timeout: 15000 })
  check('a file that will not open says so in a card', (await card.textContent()).trim().length > 5, await card.textContent())
  const r = await card.boundingBox()
  check('inside the window', r.x >= 0 && r.x + r.width <= w && r.y + r.height <= h, JSON.stringify(r))
  await card.getByRole('button', { name: 'Dismiss' }).click()
  check('✕ puts it away', (await card.count()) === 0)
  await page.setInputFiles('input[type=file]', [bad, { ...bad, name: 'other.pdf' }])
  await card.waitFor({ timeout: 15000 })
  const list = await card.locator('p').textContent()
  check('several failures are one message, one line each', list.includes('broken.pdf') && list.includes('other.pdf') && (await card.count()) === 1, list)
  await card.getByRole('button', { name: 'Dismiss' }).click()

  // A question: Recent files ▸ Remove selected.
  await page.setInputFiles('input[type=file]', good)
  await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
  await page.waitForTimeout(800)
  await page.goto('about:blank')
  await page.goto(BASE, { waitUntil: 'load' })
  await page.locator('[aria-controls="pdf-recent-files"]').click()
  const tick = page.getByRole('checkbox', { name: /good\.pdf/ }).first()
  await tick.waitFor({ state: 'attached', timeout: 15000 })
  await tick.check({ force: true })
  const act = page.locator('.u-sel-act').first()
  const ask = page.locator('[data-question="confirm"]')
  await act.click()
  check('removing a recent asks in the app', (await ask.count()) === 1)
  check('and the keyboard is on the answer', await page.evaluate(() => document.activeElement?.closest('[data-question]') !== null && document.activeElement !== document.body))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  check('Escape keeps it', (await ask.count()) === 0 && (await tick.count()) === 1)
  await act.click()
  await page.keyboard.press('Enter')
  await tick.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  check('Enter removes it', (await tick.count()) === 0)
  await context.close()
}

await browser.close()
console.log(failures.length ? `\n${failures.length} failed:\n  ${failures.join('\n  ')}` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
