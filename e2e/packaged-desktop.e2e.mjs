// The desktop app as people get it: the PACKAGED build, not the dev server.
//
//   APP_BIN="release/mac-arm64/Universal PDF.app/Contents/MacOS/Universal PDF" npm run test:packaged:desktop
//
// APP_BIN       the program to test
// OLD_BIN       optional: an older release to set up first, in the same profile,
//               so the update can be checked too
// UPDATE_CMD    optional: run between the two (an installer, where the new
//               version replaces the old one in place)
// SHOT          optional: a folder for screenshots
//
// ⚠️ A home, a profile and a sign-in store of its own, always. Run without them
// this would open the documents and signatures of whoever is at the computer.

import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { LINKED, LINKED_SECRETS, linkedPages, linksOnPageOne, pageObjects, wholeFile } from './whole-file.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAYWRIGHT_CANDIDATES = [
  '../../Universal_Beam/node_modules/playwright/index.js',
  '../../Universal_Exports/node_modules/playwright/index.js',
  '../../Universal_Video/node_modules/playwright/index.js',
  '../node_modules/playwright/index.js',
]
async function loadElectron() {
  for (const rel of PLAYWRIGHT_CANDIDATES) {
    const mod = await import(pathToFileURL(join(HERE, rel)).href).catch(() => null)
    if (mod?.default?._electron) return mod.default._electron
  }
  console.error('No usable Playwright found. Install it in a sibling Universal app.')
  process.exit(2)
}

const { APP_BIN, OLD_BIN, UPDATE_CMD, SHOT } = process.env
if (!APP_BIN) {
  console.error('Set APP_BIN to the packaged program (see the top of this file).')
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

const electron = await loadElectron()
const HOME = mkdtempSync(join(tmpdir(), 'unipdf-home-'))
const FILES = join(HOME, 'files')
mkdirSync(FILES)
const env = { ...process.env, HOME, CFFIXED_USER_HOME: HOME, UNISIM_SUITE_SIGNIN_NAMESPACE: 'packaged-test' }
delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_START_URL

// Whatever goes wrong, no copy of the app is left open.
let open = null
process.on('uncaughtException', (e) => {
  console.error(e)
  open?.process().kill()
  process.exit(1)
})

async function start(bin) {
  const app = await electron.launch({ executablePath: resolve(bin), args: [`--user-data-dir=${join(HOME, 'profile')}`, '--use-mock-keychain', '--lang=en-GB'], env, timeout: 90000 })
  open = app
  const profile = await app.evaluate(({ app: a }) => a.getPath('userData'))
  if (!profile.includes('unipdf-home-')) {
    await app.close()
    throw new Error(`the app opened ${profile}, not the test's own profile`)
  }
  const page = await app.firstWindow()
  page.on('pageerror', (e) => failures.push('page error: ' + e.message))
  await page.waitForSelector('input[type=file][accept*=".docx"]', { state: 'attached', timeout: 60000 })
  await page.waitForTimeout(1500)
  return { app, page, version: await app.evaluate(({ app: a }) => a.getVersion()) }
}
const shot = (page, name) => (SHOT ? page.screenshot({ path: join(SHOT, `${process.platform}-${name}.png`) }) : null)

async function openFile(page, name, bytes) {
  const path = join(FILES, name)
  writeFileSync(path, bytes)
  await page.setInputFiles('input[type=file][accept*=".docx"]', path)
  await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 60000 })
  await page.waitForTimeout(1200)
}
async function openTune(page) {
  const menu = page.locator('button[aria-label$="Profile"]')
  const row = page.getByText('Tune this app', { exact: true })
  const box = page.getByLabel('Stay on the last tool').first()
  // The panel opens on hover, and only where the pointer moves onto it.
  for (let i = 0; i < 4 && !(await box.isVisible().catch(() => false)); i++) {
    await page.mouse.move(400, 500)
    await page.waitForTimeout(400)
    await menu.hover()
    await page.waitForTimeout(700)
    if (await row.first().isVisible().catch(() => false)) await row.first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(900)
  }
  return box
}
const ticked = (box) => box.evaluate((el) => (el.matches('input') ? el.checked : el.getAttribute('aria-checked') === 'true'))
const signatures = async (page) => {
  await page.getByRole('button', { name: 'Sign', exact: true }).first().click()
  await page.waitForTimeout(700)
  return page
}

if (OLD_BIN) {
  const old = await start(OLD_BIN)
  console.log(`Version ${old.version}: a file, a signature and a setting`)
  const { page } = old
  await openFile(page, 'kept from before.pdf', await linkedPages('Dest'))
  await signatures(page)
  await page.getByRole('button', { name: '+ Draw new' }).click()
  await page.getByPlaceholder(/Signature name/).fill('Old signature')
  const pad = await page.locator('.border-dashed canvas').first().boundingBox()
  await page.mouse.move(pad.x + 60, pad.y + 90)
  await page.mouse.down()
  for (const [x, y] of [[120, 40], [180, 110], [240, 50], [300, 100]]) await page.mouse.move(pad.x + x, pad.y + y, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForTimeout(800)
  await page.keyboard.press('Escape')
  const stay = await openTune(page)
  await stay.click({ force: true })
  await page.waitForTimeout(500)
  check('the setting is on', await ticked(stay))
  await shot(page, 'old')
  await page.waitForTimeout(2500)
  await old.app.close()
  if (UPDATE_CMD) execSync(UPDATE_CMD, { stdio: 'inherit' })
}

const { app, page, version } = await start(APP_BIN)
console.log(`\nVersion ${version}`)
await shot(page, 'start')
if (OLD_BIN) {
  await page.getByRole('button', { name: 'Recent files' }).click()
  await page.waitForTimeout(500)
  check('the file from before is among the recent ones', (await page.getByText('kept from before', { exact: false }).count()) > 0)
  const seen = await page.getByText('kept from before', { exact: false }).first()
  await seen.click()
  check('and it opens', await page.waitForSelector('[data-page-index="1"]', { timeout: 30000 }).then(() => true, () => false))
  await page.waitForTimeout(1000)
  await signatures(page)
  await shot(page, 'signatures')
  check('the signature from before is there', (await page.locator('[title*="Old signature"], [alt*="Old signature"], [aria-label*="Old signature"]').count()) + (await page.getByText('Old signature').count()) > 0)
  await page.keyboard.press('Escape')
  const stay = await openTune(page)
  check('the setting from before is still on', await ticked(stay))
  await shot(page, 'settings')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.waitForTimeout(2500)
}

await app.evaluate(({ dialog }) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: globalThis.__saveTo })
})
for (const how of LINKED) {
  console.log(`\nBlack out page 2, which page 1 leads to by ${how}`)
  const name = `${how}.pdf`
  await page.reload()
  await page.waitForSelector('input[type=file][accept*=".docx"]', { state: 'attached' })
  await page.waitForTimeout(1500)
  await openFile(page, name, await linkedPages(how))
  await page.keyboard.press('ControlOrMeta+f')
  await page.waitForTimeout(500)
  await page.keyboard.type('XVSECRET')
  await page.waitForTimeout(1500)
  // The black bar at the end of the find bar opens its Redact panel.
  await page.locator('input[placeholder*="Find" i], input[aria-label*="Find" i]').first().evaluate((input) => {
    let bar = input.parentElement
    while (bar.querySelectorAll('button').length < 4) bar = bar.parentElement
    const buttons = [...bar.querySelectorAll('button')]
    buttons[buttons.length - 2].click()
  })
  await page.getByText('Redact this 1 match').click()
  await page.waitForTimeout(700)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Export/ }).last().click()
  await page.getByPlaceholder(/REDACT/).fill('REDACT')
  await shot(page, how.replace(/ /g, '-'))
  const out = join(FILES, `saved ${name}`)
  await app.evaluate((_electron, path) => { globalThis.__saveTo = path }, out)
  const button = page.getByRole('button', { name: /^\W*Download/ }).first()
  await page.waitForFunction((b) => !b.disabled, await button.elementHandle(), { timeout: 60000 })
  await button.click()
  let bytes = null
  for (let i = 0; i < 100 && !bytes?.length; i++) {
    await page.waitForTimeout(300)
    try { bytes = readFileSync(out) } catch { /* Not written yet. */ }
  }
  check('it saved', !!bytes?.length)
  if (!bytes?.length) continue
  const all = await wholeFile(bytes)
  check('nothing of page 2 is in the file', LINKED_SECRETS.every((w) => !all.includes(w)), LINKED_SECRETS.filter((w) => all.includes(w)).join(', '))
  check('page 1 is as it was', all.includes('KEEPONE'))
  check('two pages, and no page besides', (await pageObjects(bytes)) === 2, `${await pageObjects(bytes)}`)
  if (how !== 'outline') check('the link still leads to page 2', JSON.stringify(await linksOnPageOne(bytes)) === '[1]', JSON.stringify(await linksOnPageOne(bytes)))
}
await app.close().catch(() => {})
console.log(failures.length ? `\n${failures.length} failed` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
