// The desktop window: its title bar takes the colour of the app's top bar, and
// it reopens at the size and place it was closed at.
//
//   npm run dev -- --port 5174     # in one terminal
//   npm run test:window:desktop    # in another
//
// ⚠️ A real Electron window, not a browser: a stand-in could not show whether
// the main process accepted the colour or kept the place.

import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174/'
const FIXTURE = join(HERE, 'fixtures', 'sample.pdf')
const FIXTURE_DIR = join(HERE, 'fixtures')

const PLAYWRIGHT_CANDIDATES = [
  '../../Universal_Beam/node_modules/playwright/index.js',
  '../../Universal_Exports/node_modules/playwright/index.js',
  '../../Universal_Video/node_modules/playwright/index.js',
  '../../../UNI_SIM_Assess/Ergo_Assess/frontend/node_modules/playwright/index.js',
  '../node_modules/playwright/index.js'
]

async function loadPlaywright() {
  for (const rel of PLAYWRIGHT_CANDIDATES) {
    try {
      const mod = await import(pathToFileURL(join(HERE, rel)).href)
      if (mod.default?._electron) return mod.default
    } catch {
      continue
    }
  }
  console.error('No usable Playwright found — see e2e/office-import.e2e.mjs for the candidate list.')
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

const playwright = await loadPlaywright()

try {
  const res = await fetch(BASE)
  if (!res.ok) throw new Error(String(res.status))
} catch {
  console.error(`Could not reach ${BASE} — start the dev server first (npm run dev).`)
  process.exit(2)
}

// A copy in a folder of its own, so "the folder the dialog opened in" can only
// have come from this document and not from the repo the app is running out of.
const PICKED_DIR = mkdtempSync(join(tmpdir(), 'upt-save-folder-'))
const PICKED = join(PICKED_DIR, 'picked.pdf')
copyFileSync(FIXTURE, PICKED)

// ⚠️ ELECTRON_RUN_AS_NODE must not survive into the child — see
// exit-guard-desktop.e2e.mjs, where the same trap is spelled out.
const env = { ...process.env, ELECTRON_START_URL: BASE }
delete env.ELECTRON_RUN_AS_NODE

const ELECTRON_BIN = join(
  ROOT,
  'node_modules',
  'electron',
  'dist',
  readFileSync(join(ROOT, 'node_modules', 'electron', 'path.txt'), 'utf8').trim()
)

// ⚠️ NOT `firstWindow()`: dev mode opens DevTools detached and that window turns
// up first as often as not.
async function appWindow(app, { timeout = 30000 } = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('http'))
    if (win) {
      await win.waitForLoadState('domcontentloaded')
      return win
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  return null
}

const PROFILE = mkdtempSync(join(tmpdir(), 'unipdf-window-profile-'))
const launch = () => playwright._electron.launch({ executablePath: ELECTRON_BIN, args: [ROOT, `--user-data-dir=${PROFILE}`], cwd: ROOT, env })
// Nothing is kept until the colour is something other than the first run's white.
const kept = () => {
  try {
    return JSON.parse(readFileSync(join(PROFILE, 'title-bar.json'), 'utf8')).color
  } catch {
    return null
  }
}
/** The strip, the bar under it, and the colour the main process was told. */
const look = (page) => page.evaluate(() => {
  const css = (el) => {
    if (!el) return null
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.fillStyle = getComputedStyle(el).backgroundColor
    ctx.fillRect(0, 0, 1, 1)
    const px = [...ctx.getImageData(0, 0, 1, 1).data]
    return px[3] === 0 ? null : `#${px.slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('')}`
  }
  const strip = document.querySelector('[data-title-bar]')
  const bar = document.querySelector('[data-document-bar]') ?? document.querySelector('[data-start-bar]')
  const under = [bar, ...bar.querySelectorAll('*')].filter((el) => el.offsetWidth >= innerWidth * 0.95).map(css).find(Boolean)
  return { strip: css(strip), under, height: strip?.offsetHeight ?? 0, text: strip?.innerText ?? '' }
})
const settled = async (page, want) => {
  let v = null
  for (let i = 0; i < 50; i++) {
    v = await look(page).catch(() => null)
    if (v?.strip && v.strip === v.under && (kept() ?? '#ffffff') === v.strip && (!want || want(v))) return v
    await new Promise((r) => setTimeout(r, 200))
  }
  return { ...v, kept: kept(), failed: true }
}
const bounds = (app) => app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows().filter((w) => !w.getURL().startsWith('devtools:')).map((w) => w.getBounds()))

let app = await launch()
try {
  let page = await appWindow(app)
  console.log('The title bar')
  await page.waitForSelector('[data-start-bar]')
  const light = await settled(page)
  check('light: the strip is the colour of the bar under it, and the window was told', !light.failed && light.height > 0, JSON.stringify(light))
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/window-light.png` })

  await page.evaluate(async () => (await (await import('/e2e/app-reach.ts')).appImport('/src/stores/themeStore.ts')).useThemeStore.getState().setOverride('dark'))
  const dark = await settled(page, (v) => v.strip !== light.strip)
  check('dark: it follows the theme', !dark.failed && dark.strip !== light.strip, JSON.stringify(dark))
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/window-dark.png` })
  await page.evaluate(async () => (await (await import('/e2e/app-reach.ts')).appImport('/src/stores/themeStore.ts')).useThemeStore.getState().setOverride('light'))

  console.log('\nA newer version')
  check('nothing is said while this one is the latest', (await page.locator('[data-unisim-update-notice]').count()) === 0)
  await app.evaluate(({ ipcMain }) => {
    globalThis.asked = 0
    for (const c of ['unisim:update-check', 'unisim:update-download']) ipcMain.removeHandler(c)
    ipcMain.handle('unisim:update-check', () => ({ version: '99.1' }))
    ipcMain.handle('unisim:update-download', () => ({ ok: !!++globalThis.asked }))
  })
  await page.reload()
  const told = page.locator('[data-unisim-update-notice]')
  await told.waitFor({ timeout: 20000 }).catch(() => {})
  check('it says so, naming the version', (await told.innerText().catch(() => '')).includes('99.1'))
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/window-update.png` })
  await told.getByRole('button').first().click()
  check('Download asks for it', await app.evaluate(() => globalThis.asked === 1))
  await told.getByRole('button').last().click()
  check('and the \u2715 puts it away', (await told.count()) === 0)

  console.log('\nA document open')
  await page.setInputFiles('input[type=file]', join(HERE, 'fixtures', 'sample.pdf'))
  await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
  const open = await settled(page, (v) => v.text.includes('sample'))
  check('a document open: the tools bar\u2019s colour, and the file\u2019s name', !open.failed && open.strip !== light.strip, JSON.stringify(open))
  await page.evaluate(() => window.__stores.pdf.getState().setPageNavOpen(true))
  await page.waitForTimeout(500)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/window-doc.png` })

  console.log('\nWhere it was')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => !w.getURL().startsWith('devtools:')).setBounds({ x: 140, y: 120, width: 900, height: 640 }))
  await page.waitForTimeout(1500)
  await app.close()
  app = await launch()
  page = await appWindow(app)
  const [b] = await bounds(app)
  check('it reopens at the size and place it was closed at', b.x === 140 && b.y === 120 && b.width === 900 && b.height === 640, JSON.stringify(b))

  await app.evaluate(({ app: a }, file) => a.emit('open-file', { preventDefault() {} }, file), join(HERE, 'fixtures', 'sample.pdf'))
  await page.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 })
  await new Promise((r) => setTimeout(r, 2000))
  await app.evaluate(({ app: a }, file) => a.emit('open-file', { preventDefault() {} }, file), join(HERE, 'fixtures', 'word-hold.pdf'))
  let all = []
  for (let i = 0; i < 50 && all.length < 2; i++) {
    all = await bounds(app)
    await new Promise((r) => setTimeout(r, 200))
  }
  check('a second window steps along from the first', all.some((w) => w.x === 172 && w.y === 152 && w.width === 900), JSON.stringify(all))
} finally {
  await app.close().catch(() => {})
}
console.log(failures.length ? `\n${failures.length} failed` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
