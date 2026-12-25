// A file sent from another Universal web app opens here, on this device
// (SDK useReceivedFiles, lib/receivedFiles.ts). The sender is played by this
// page itself, through the SDK's own sendFilesToApp.
//
//   npm run dev -- --port 5174
//   node e2e/receive-files.e2e.mjs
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
async function pdf(pages) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage([595, 842])
  return [...(await doc.save())]
}

const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const sender = await context.newPage()
await sender.goto(BASE, { waitUntil: 'load' })
// Nothing of a sent file may go over the network.
const posted = []
context.on('request', (r) => {
  if (r.method() !== 'GET' && r.method() !== 'HEAD') posted.push(`${r.method()} ${r.url()}`)
})

/** Send from the sender's tab; returns the tab that opened. */
async function send(kind, arg) {
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    sender.evaluate(async ([kind, arg, base]) => {
      // Through a module the app already loads, so Vite gives the same SDK.
      const src = await (await fetch('/src/App.tsx')).text()
      const url = src.match(/from "([^"]*@unisim_sdk\.js[^"]*)"/)[1]
      const { sendFilesToApp } = await import(url)
      let files
      if (kind === 'pdf') files = arg.map(([name, bytes]) => new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }))
      else if (kind === 'text') files = [new File(['hello'], 'notes.txt', { type: 'text/plain' })]
      else {
        files = []
        for (const [name, w, h, type] of arg) {
          const c = document.createElement('canvas')
          c.width = w
          c.height = h
          c.getContext('2d').fillRect(0, 0, w / 2, h / 2)
          files.push(new File([await new Promise((r) => c.toBlob(r, type))], name, { type }))
        }
      }
      return sendFilesToApp({ to: 'pdf', from: 'images', files, href: base })
    }, [kind, arg, BASE]),
  ])
  tab.on('pageerror', (e) => failures.push('page error: ' + e.message))
  tab.on('dialog', (d) => {
    failures.push('a browser box: ' + d.message())
    void d.dismiss()
  })
  return tab
}
const state = (tab) => tab.evaluate(() => {
  const s = window.__stores?.pdf.getState()
  return s?.doc ? { name: s.fileName, pages: s.numPages } : null
})
async function opened(tab) {
  await tab.waitForSelector('[data-page-index="0"] canvas', { timeout: 30000 }).catch(() => {})
  return state(tab)
}

console.log('\nA PDF from another app')
let tab = await send('pdf', [['report.pdf', await pdf(3)]])
let got = await opened(tab)
check('opens as it was sent', got?.name === 'report.pdf' && got.pages === 3, JSON.stringify(got))
check('the one-use id is not left in the address', !tab.url().includes('unisim_files'), tab.url())
await tab.reload({ waitUntil: 'load' })
got = await opened(tab)
check('and a reload brings it back from this device', got?.name === 'report.pdf', JSON.stringify(got))
await tab.close()

console.log('\nPictures become one PDF')
tab = await send('images', [['holiday photo.png', 300, 200, 'image/png'], ['two.jpg', 200, 300, 'image/jpeg'], ['three.webp', 120, 120, 'image/webp']])
got = await opened(tab)
check('a page each, named after the first', got?.name === 'holiday photo.pdf' && got.pages === 3, JSON.stringify(got))
const size = await tab.evaluate(async () => {
  const v = (await window.__stores.pdf.getState().doc.getPage(1)).getViewport({ scale: 1 })
  return [v.width, v.height]
})
check('in the order sent', size[0] === 300 && size[1] === 200, JSON.stringify(size))
await tab.close()

console.log('\nTwo PDFs')
tab = await send('pdf', [['a.pdf', await pdf(1)], ['b.pdf', await pdf(2)]])
await opened(tab)
check('open as two tabs', await tab.getByText('b.pdf').first().waitFor({ timeout: 10000 }).then(() => true, () => false))
await tab.close()

console.log('\nSomething this app cannot open')
tab = await send('text')
const card = tab.locator('[data-notice]')
check('is refused in words', await card.waitFor({ timeout: 15000 }).then(() => true, () => false))
await tab.close()

check('nothing was sent anywhere', posted.length === 0, posted.join(', '))
await browser.close()
console.log(failures.length ? `\n${failures.length} failed:\n  ${failures.join('\n  ')}` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
