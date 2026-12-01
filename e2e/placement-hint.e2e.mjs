// The "tap to place" indicator, browser-level.
//
//   ./scripts/preview.sh             # or preview.ps1 — Universal PDF is :5174
//   npm run test:placement-hint      # in another terminal
//
// What is pinned (owner, 2026-08-30: "need an indicator to show that you need to
// tap to place the signature / name / date, or QR code for example, otherwise
// you're not sure what to do"):
//
//   • Saving a signature, or "Add to page" in the QR dialog, closes the dialog
//     and leaves an ARMED tool with nothing on screen saying so. The banner is
//     the only thing that distinguishes that state from the one before it.
//   • It names what is about to land — signature vs QR code — because the
//     states look identical. (The name/details/date pieces used to get a turn
//     each; since 2026-10-22 they land with the signature.)
//   • It goes when the thing lands, not on a timer.
//   • ⚠️ It must NOT eat the tap it is asking for. It floats over the page, so
//     everything but its buttons is pointer-events:none — a placement made
//     THROUGH THE MIDDLE OF THE CARD is the assertion for that, since a
//     lookalike CSS check would pass on a card whose child re-enabled events.
//
// And since 2026-09-05 (owner: "needs to be more prominent - maybe in the
// centre of the screen, with a don't show again option"):
//
//   • It was a card in the MIDDLE of the document area until 2026-10-19, when
//     it went back to the top, smaller and without its thumbnail (James: "too
//     imposing"). The click-through assertion above still holds.
//   • "Don't show again" hides it for good (localStorage) and, unlike Cancel,
//     leaves the placement ARMED — it is a display preference, not a way out.
//
// And since 2026-09-27 (James: "no need to show this tip for placing something
// that already has a preview at the mouse … Only required on mobile without
// mouse hover"):
//
//   • It is TOUCH ONLY. With a mouse every armed payload follows the cursor as
//     a ghost, so the card never appears — pinned at the end with a second,
//     mouse-only context. Everything above runs in a `hasTouch` context, which
//     is what makes Chromium answer `(pointer: coarse)`.
//
// Negative control (2026-08-30, run): with `<PlacementHint />` taken back out of
// App.tsx, the four QR checks go red and the run then ABORTS at Cancel — there
// is no banner to click, so the locator times out rather than reporting the rest.
// That is the control doing its job; it is not a flake.

import { dirname, join } from 'node:path'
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

async function testPdf() {
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([595, 842])
  page.drawText('Placement hint test', { x: 60, y: 780, size: 20, font })
  return Buffer.from(await doc.save())
}

const playwright = await loadPlaywright()
const browser = await playwright.chromium.launch()
const pdf = await testPdf()
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, hasTouch: true })
await keepAppModuleUrls(context)
const page = await context.newPage()
page.on('pageerror', (e) => failures.push('page error: ' + e.message))

await context.addInitScript(() => {
  window.localStorage.setItem('universal:mock_session', 'james')
})

try {
  await page.goto(`${BASE}?mockauth=1`, { waitUntil: 'load' })
} catch {
  console.error(`Could not reach ${BASE} — start the dev server first (npm run dev).`)
  await browser.close()
  process.exit(2)
}

await page.setInputFiles('input[type=file]', { name: 'hint.pdf', mimeType: 'application/pdf', buffer: pdf })
await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
await page.waitForTimeout(500)

// Any of the banner's wordings — the extras one says "where the … should go".
const anyBanner = page.locator('[role="status"] button:has-text("Cancel")').first()
const bannerText = async () =>
  (await anyBanner.count()) ? (await anyBanner.locator('xpath=../..').innerText()).replace(/\s+/g, ' ').trim() : ''

// ⚠️ READ THE PREFERENCE THE WAY THE APP WRITES IT. It used to be a
// localStorage flag of this app's own; since 2026-09-08 it is a synced user
// pref (`@unisim/sdk`'s userPrefs), whose local mirror is one JSON blob under
// `unisim:prefs:<app>`. The old key is never written any more, so the two
// assertions that read it went red without anything being broken — a test
// telling the truth about a key nobody uses.
async function dismissedInPrefs() {
  return page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('unisim:prefs:')) continue
      try {
        if (JSON.parse(localStorage.getItem(k) || '{}').placementHintDismissed === true) return true
      } catch {
        /* not ours */
      }
    }
    return false
  })
}

const pageCanvas = page.locator('[data-page-index="0"] canvas').first()
const pageBox = await pageCanvas.boundingBox()

// ── Start from defaults ─────────────────────────────────────────────────────
// ⚠️ THIS TEST DISMISSES THE CARD FOR GOOD, and since 2026-09-08 that
// preference is SYNCED to the account rather than kept in this browser. So a
// run leaves the next one starting with the card already off, and "a card is up
// again" fails — on a second run of a suite that passed the first time, with
// nothing in the app broken. Reset to defaults (Tune this app) is the app's
// own way back, and clearing localStorage would not do: the synced value would
// simply come back down.
await page.click('button[aria-label$="Profile"]')
await page.waitForTimeout(400)
await page.locator('[role=menuitem]:visible').filter({ hasText: 'Tune this app' }).first().click()
await page.waitForTimeout(400)
await page.locator('[data-testid="unisim-prefs-reset"] button').filter({ hasText: 'Reset to defaults' }).first().click()
await page.waitForTimeout(300)
await page.locator('[data-testid="unisim-prefs-reset"] button').filter({ hasText: /^Reset$/ }).first().click()
await page.waitForTimeout(1200)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// ── Nothing armed, nothing said ─────────────────────────────────────────────
console.log('\nthe banner only exists while something is armed')
check('no banner with a freshly opened document', (await anyBanner.count()) === 0)

// ── A plain tool is not an armed payload ────────────────────────────────────
// Owner, 2026-09-04: the Text hint is "not needed - it's expected", and of the
// tick/cross ones "i don't want them to". Picking a tool and clicking the page
// to use it is not a state anybody has to be told about; the banner is for a
// payload that is armed and INVISIBLE. Text is the one driven here because it
// has its own toolbar button — tick and cross share the branch that was removed
// with it.
console.log('\npicking a plain tool says nothing')
await page.click('button[title^="Add text"]:visible')
await page.waitForTimeout(500)
check(
  'the Text tool is on',
  ((await page.locator('button[title^="Add text"]:visible').getAttribute('class')) ?? '').includes(
    'bg-cobalt',
  ),
)
check('and puts up no banner', (await anyBanner.count()) === 0, await bannerText())
// Back to Select, so the sections below start where they used to.
await page.click('button[title^="Select"]:visible')
await page.waitForTimeout(300)

// ── A QR armed for placement announces itself ───────────────────────────────
console.log('\n"Add to page" in the QR dialog arms a placement, and says so')
await page.click('button[title="Add a QR code"]')
await page.waitForSelector('h2:has-text("Add a QR code")', { timeout: 5000 })
await page.fill('input[placeholder="https://example.com"]', 'https://unisim.co.uk')
await page.waitForTimeout(900)
await page.click('button:has-text("Add to page")')
await page.waitForTimeout(1200)

check('the QR dialog closes', (await page.locator('h2:has-text("Add a QR code")').count()) === 0)
const qrText = await bannerText()
check('a banner appears', qrText.length > 0, 'nothing with a Cancel button on screen')
check('it says a QR code is what lands', /QR code/.test(qrText), qrText)
check('it names the gesture', /click|tap/i.test(qrText), qrText)
// No thumbnail since 2026-10-19 (James: "at the top without the signature
// preview") — on a phone it read as a signature already placed.
check(
  'and carries no thumbnail of it',
  (await page.locator('[role="status"] img').count()) === 0,
  'a thumbnail is back in the banner',
)

// ── Cancel really disarms ───────────────────────────────────────────────────
console.log('\nCancel is a way out of the armed state')
await anyBanner.click()
await page.waitForTimeout(400)
check('the banner goes', (await anyBanner.count()) === 0)
const armedAfterCancel = await page.evaluate(() => {
  const img = document.querySelector('button[title="Upload and place an image"]')
  return img ? (img.className || '').includes('bg-cobalt') : null
})
check('the picture tool is no longer lit', armedAfterCancel === false, `class check gave ${armedAfterCancel}`)
// A click on the page after cancelling must place nothing.
await page.mouse.click(pageBox.x + pageBox.width * 0.5, pageBox.y + 260)
await page.waitForTimeout(500)
check('and clicking the page places nothing', (await anyBanner.count()) === 0)

// ── The signature, and the name/date pieces after it ────────────────────────
console.log('\na saved signature arms a placement, and each extra piece is named')
await page.click('button[aria-label="Sign"]')
await page.click('button:has-text("+ Draw new")')
await page.waitForSelector('button:has-text("Advanced options")', { timeout: 5000 })

const padDialog = page.locator('div.fixed.inset-0:has-text("Advanced options")').first()
const pad = page.locator('.fixed.inset-0 canvas').first()
const padBox = await pad.boundingBox()
await page.mouse.move(padBox.x + 60, padBox.y + padBox.height * 0.6)
await page.mouse.down()
for (const dx of [40, 80, 120, 160]) {
  await page.mouse.move(padBox.x + 60 + dx, padBox.y + padBox.height * (dx % 80 ? 0.45 : 0.7))
}
await page.mouse.up()
await page.waitForTimeout(200)

await page.click('button:has-text("Advanced options")')
await page.waitForTimeout(250)
await page.click('label:has-text("Add your details")')
await page.waitForTimeout(200)
await page.locator('textarea[aria-label="Details to show under the signature"]').fill('Jane Smith\nHead of Testing')
await page.waitForTimeout(200)
await page.click('label:has-text("Add date")')
await page.waitForTimeout(200)
await page.click('button:has-text("Separate lines")')
await page.waitForTimeout(150)
await padDialog.locator('button:has-text("Save")').click()
await page.waitForTimeout(900)

const sigText = await bannerText()
check('the pad closes onto a banner', sigText.length > 0)
check('which says the signature is what lands', /signature/i.test(sigText), sigText)

// Drop the signature THROUGH the card. This is the pointer-events assertion:
// the card sits over the middle of the document area, so a click on it has to
// reach the page underneath.
//
// ⚠️ Measure the CARD (`[data-placement-hint]`), not the `[role="status"]`
// wrapper — the wrapper spans the whole document area in order to centre the
// card, so its own box says nothing about where the card actually is.
const bannerBox = await page.locator('[data-placement-hint]').first().boundingBox()
const shell = await page.locator('[role="status"]').first().boundingBox()
check(
  'the card floats over the document, not beside it',
  bannerBox.x > pageBox.x &&
    bannerBox.x + bannerBox.width < pageBox.x + pageBox.width,
  `card at ${Math.round(bannerBox.x)},${Math.round(bannerBox.y)} vs page ${Math.round(pageBox.x)},${Math.round(pageBox.y)}`,
)
// Back at the top since 2026-10-19 (James: "too imposing, maybe it should be
// at the top"): the middle card covered a third of a phone's page.
check(
  'and sits at the top of it, not in the middle',
  bannerBox.y - shell.y < 24,
  `card top ${Math.round(bannerBox.y)} vs area top ${Math.round(shell.y)}`,
)
// Through the card's own padding beside the buttons: at the top its middle is
// the gap just over Cancel, and its label row hangs over the margin above the
// page, so this is the part of the card that lies over the page itself.
await page.mouse.click(bannerBox.x + 6, bannerBox.y + bannerBox.height - 16)
await page.waitForTimeout(600)

const afterDrop = await bannerText()
// Since 2026-10-22 the name, details and date land under the signature in the
// same drop, so there is no "now place the name" turn left to announce.
const placedNow = await page.evaluate(async () =>
  (await (globalThis.__appImport ?? ((p) => import(p)))('/src/stores/annotationStore.ts')).useAnnotationStore.getState().annotations.map((a) => a.type))
check(
  'a click through the banner still places the signature, with its lines under it',
  placedNow.filter((t) => t === 'image').length === 1 && placedNow.filter((t) => t === 'text').length === 3,
  JSON.stringify(placedNow),
)
check('and the banner goes, with nothing left to place', afterDrop === '', `still reads: ${afterDrop}`)

// ── "Don't show again" ──────────────────────────────────────────────────────
// Arm a QR code again (the shortest route back to a banner), then turn the card
// off for good and prove BOTH halves: the card goes, and the placement it was
// describing is still armed — the tap must still place a QR code.
console.log('\n"Don\'t show again" silences the card without disarming the placement')
await page.locator('button[title="Add a QR code"]').click()
await page.waitForSelector('h2:has-text("Add a QR code")', { timeout: 5000 })
// ⚠️ The dialog's own box, by its label. `input[type="text"]` never matched
// it (it has no type attribute) and only passed while a text piece's pill on
// the page happened to supply a text box to fill instead.
await page.getByLabel('Link or text').fill('https://unisim.co.uk')
await page.locator('button:has-text("Add to page")').click()
// ⚠️ WAIT FOR THE CARD, not for a fixed time. "Add to page" renders the QR
// image before it arms the placement, and on a cold or busy machine that took
// longer than the 700 ms this used to sleep — the check then failed with the
// card arriving a moment later (the next two checks, which click it, passed).
const cardUp = await anyBanner
  .waitFor({ state: 'visible', timeout: 10000 })
  .then(() => true)
  .catch(() => false)
check('a card is up again', cardUp)

await page.locator('button:has-text("Don\'t show again")').click()
await page.waitForTimeout(400)
check('the card goes', (await anyBanner.count()) === 0)
check(
  'and the choice is remembered',
  await dismissedInPrefs(),
)

const before = await page.evaluate(() => {
  const K = window.Konva
  return (K?.stages ?? []).reduce((n, st) => n + st.find('Image').filter((i) => !!i.id()).length, 0)
})
await page.mouse.click(pageBox.x + pageBox.width * 0.5, pageBox.y + 300)
await page.waitForTimeout(700)
const after = await page.evaluate(() => {
  const K = window.Konva
  return (K?.stages ?? []).reduce((n, st) => n + st.find('Image').filter((i) => !!i.id()).length, 0)
})
check('the placement it was announcing is still armed', after === before + 1, `${before} -> ${after} images`)

// And it stays gone across a reload — the whole point of persisting it.
await page.reload({ waitUntil: 'load' })
await page.waitForTimeout(500)
check(
  'and it is still off after a reload',
  await dismissedInPrefs(),
)

// ── With a mouse there is no card at all ────────────────────────────────────
// A fresh context (fresh prefs, so the dismissal above can't be what hides it)
// with no touch: arming a QR code has to leave the cursor ghost as the only
// feedback.
console.log('\nwith a mouse the cursor ghost is the feedback, not a card')
const mouseContext = await browser.newContext({ viewport: { width: 1400, height: 900 } })
await keepAppModuleUrls(mouseContext)
const mousePage = await mouseContext.newPage()
mousePage.on('pageerror', (e) => failures.push('page error (mouse): ' + e.message))
await mousePage.goto(BASE, { waitUntil: 'load' })
await mousePage.setInputFiles('input[type=file]', { name: 'hint.pdf', mimeType: 'application/pdf', buffer: pdf })
await mousePage.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
await mousePage.waitForTimeout(500)
check(
  'the page reports a fine pointer',
  await mousePage.evaluate(() => !matchMedia('(pointer: coarse)').matches),
)
await mousePage.click('button[title="Add a QR code"]')
await mousePage.waitForSelector('h2:has-text("Add a QR code")', { timeout: 5000 })
await mousePage.fill('input[placeholder="https://example.com"]', 'https://unisim.co.uk')
await mousePage.waitForTimeout(900)
await mousePage.click('button:has-text("Add to page")')
await mousePage.waitForTimeout(1200)
check('arming a QR code puts up no card', (await mousePage.locator('[data-placement-hint]').count()) === 0)
await mouseContext.close()

await browser.close()

console.log(failures.length ? `\n${failures.length} FAILED:\n  ${failures.join('\n  ')}` : '\nall checks passed')
process.exit(failures.length ? 1 : 0)
