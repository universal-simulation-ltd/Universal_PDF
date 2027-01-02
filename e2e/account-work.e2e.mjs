// Two accounts on one device (the SDK's personal / work switch, or two people):
// recent files, saved signatures and signed copies waiting to go back are each
// account's own, and are there again when it comes back.
// See src/lib/deviceOwner.ts.
//
//   ./scripts/preview.sh              # or preview.ps1: Universal PDF is :5174
//   npm run test:account-work         # in another terminal
//
// Two made-up accounts, the platform faked. A switch is what the SDK's is: the
// other session in storage, and a reload at the same address.
//
// What is pinned:
//   • work made signed out (and anything kept before stamps existed) shows for
//     everybody, and opening it does not take it from the others; changing it does;
//   • another account's recent files, signatures and waiting copies are not
//     shown, not opened by the address left in the bar, and not sent;
//   • they are never lost: not by the cap of eight, not by a file of the same
//     name, not by the same signing link being signed again;
//   • the account's own active signature is active again when it is back;
//   • a document left on screen after a sign-out is not filed as everybody's;
//   • offline with a sign-in due its refresh, people still have their own work.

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
    try {
      const mod = (await import(pathToFileURL(join(HERE, rel)).href)).default
      const probe = await mod.chromium.launch()
      await probe.close()
      return mod
    } catch {
      /* next */
    }
  }
  console.error('No usable Playwright (with Chromium) found. Install it in a sibling Universal app.')
  process.exit(2)
}

const failures = []
function check(label, got, want = true) {
  const pass = JSON.stringify(got) === JSON.stringify(want)
  console.log(`  ${pass ? '✓' : '✗'} ${label}${pass ? '' : `: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`}`)
  if (!pass) failures.push(label)
}

const KEY = 'universal-suite-auth'
const session = (n, expired = false) => {
  const user = {
    id: `${n}0000000-0000-4000-8000-000000000001`, aud: 'authenticated', role: 'authenticated',
    email: `person${n}@example.com`, app_metadata: {}, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z',
  }
  const exp = Math.floor(Date.now() / 1000) + (expired ? -600 : 36000)
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aal: 'aal1', exp })}.c2ln`,
    refresh_token: `r${n}`, token_type: 'bearer', expires_in: 36000, expires_at: exp, user,
  }
}
const A = session(1)
const B = session(2)

const { chromium } = await loadPlaywright()
const browser = await chromium.launch()
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 860 } })
await keepAppModuleUrls(context)
const submits = []
await context.route((u) => !['localhost', '127.0.0.1'].includes(u.hostname) && /^https?:$/.test(u.protocol), async (route) => {
  const req = route.request()
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  const reply = (body, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })
  if (req.method() === 'OPTIONS') return reply({})
  const body = req.postData() ?? ''
  if (body.includes('"submit"')) { submits.push(JSON.parse(body)); return reply({ ok: true, completed: false }) }
  if (/\/auth\/v1\/logout/.test(req.url())) return route.fulfill({ status: 204, headers: cors })
  if (/\/rpc\//.test(req.url())) return reply(null)
  if (/\/rest\/v1\//.test(req.url())) {
    return (req.headers().accept ?? '').includes('pgrst.object') ? reply({ code: 'PGRST116', message: '0 rows', details: '0 rows' }, 406) : reply([])
  }
  return route.abort()
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

const mod = (path, body, arg) => page.evaluate(async ([path, body, arg]) => {
  const m = await (globalThis.__appImport ?? ((p) => import(p)))(path)
  return new (Object.getPrototypeOf(async () => {}).constructor)('m', 'arg', body)(m, arg)
}, [path, body, arg])
const settled = () => mod('/src/lib/deviceOwner.ts', 'await m.deviceOwnerKnown()').then(() => page.waitForTimeout(250))
/** What a switch does: the other session, and a reload where you are. */
const become = async (s, { stay = false } = {}) => {
  await page.evaluate(([k, v]) => { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k) }, [KEY, s && JSON.stringify(s)])
  if (stay) await page.reload({ waitUntil: 'load' })
  else {
    await page.goto('about:blank')
    await page.goto(BASE, { waitUntil: 'load' })
  }
  await settled()
}
const RECENTS = '/src/lib/recents.ts'
const QUEUE = '/src/lib/signQueue.ts'
const SIGS = '/src/stores/signatureStore.ts'
const recents = () => mod('/src/stores/pdfStore.ts', 'return m.usePdfStore.getState().recents.map((r) => r.name).sort()')
const sigs = () => mod(SIGS, 'return m.useSignatureStore.getState().signatures.map((s) => s.name).sort()')
const active = () => mod(SIGS, 'const s = m.useSignatureStore.getState(); return s.signatures.find((x) => x.id === s.activeId)?.name ?? null')
const addSig = (name) => mod(SIGS, "m.useSignatureStore.getState().add({ name: arg, dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10 })", name)
const pdf = (title) => mod('/node_modules/.vite/deps/pdf-lib.js', 'const d = await m.PDFDocument.create(); d.setTitle(arg); d.addPage([300, 400]); return [...await d.save()]', title)
const open = async (name, title) => {
  await mod('/src/stores/pdfStore.ts', "await m.usePdfStore.getState().loadFile(new File([new Uint8Array(arg[1])], arg[0], { type: 'application/pdf' }))", [name, await pdf(title)])
  await page.waitForTimeout(400)
}
const titleOf = (name) => mod(RECENTS, "const r = (await m.listRecents()).find((x) => x.name === arg); return r ? new TextDecoder('latin1').decode(await m.getRecent(r.id)).length : null", name)
const openName = () => mod('/src/stores/pdfStore.ts', 'return m.usePdfStore.getState().fileName')
const enqueue = (token, docName) => mod(QUEUE, "await m.enqueueSubmission({ token: arg[0], docName: arg[1], bytes: new Uint8Array([37, 80, 68, 70]), annotations: [], baseSha256: null, queuedAt: Date.now(), state: 'needs_verification' })", [token, docName])
const queued = () => mod(QUEUE, 'return (await m.listQueued()).map((q) => q.docName).sort()')

console.log('\nSigned out')
await page.goto(BASE, { waitUntil: 'load' })
await settled()
await open('shared.pdf', 'shared')
await addSig('Shared')
check('its recent files', await recents(), ['shared.pdf'])

console.log('\nThe first account')
await become(A)
check('sees what was made signed out', [await recents(), await sigs()], [['shared.pdf'], ['Shared']])
await mod('/src/stores/pdfStore.ts', "const s = m.usePdfStore.getState(); await s.openRecent(s.recents.find((r) => r.name === 'shared.pdf').id)")
await open('mine.pdf', 'the first account, a longer title than the other')
await addSig('First')
await enqueue('tok-1', 'contract.pdf')
const firstSize = await titleOf('mine.pdf')
check('has its own work too', [await recents(), await sigs(), await queued()], [['mine.pdf', 'shared.pdf'], ['First', 'Shared'], ['contract.pdf']])
check('and the address names the open file', (await page.evaluate(() => location.hash)).length > 1)

console.log('\nThe second account, switched to at the same address')
await become(B, { stay: true })
await page.waitForTimeout(800)
check('the first one’s document is not opened', await openName(), null)
check('nor listed, and the one only opened by it still is', await recents(), ['shared.pdf'])
check('its signature is not offered', [await sigs(), await active()], [['Shared'], null])
check('its signed copy is not shown', [await queued(), await mod(QUEUE, "return await m.getQueued('tok-1')")], [[], null])
await open('mine.pdf', 'second')
await addSig('Second')
await enqueue('tok-1', 'contract signed again.pdf')
for (let i = 0; i < 9; i++) await mod(RECENTS, 'await m.saveRecent(arg, new Uint8Array([1, 2, 3]).buffer)', `filler ${i}.pdf`)
check('eight are kept for it', (await mod(RECENTS, 'return (await m.listRecents()).length')), 8)
check('its own copy of the same link', await queued(), ['contract signed again.pdf'])

console.log('\nBack to the first')
await become(A)
check('its file is as it left it', [(await recents()).includes('mine.pdf'), await titleOf('mine.pdf')], [true, firstSize])
check('none of the second’s', (await recents()).some((n) => n.startsWith('filler')), false)
check('its signature is back, and in use again', [await sigs(), await active()], [['First', 'Shared'], 'First'])
check('its signed copy too', await queued(), ['contract.pdf'])
check('nothing of anybody’s was sent', submits.length, 0)

console.log('\nA copy that could go by itself waits for its owner')
await mod(QUEUE, "const q = await m.getQueued('tok-1'); await m.enqueueSubmission({ ...q, state: 'queued' })")
await become(B)
await page.waitForTimeout(700)
check('not sent as the second account', submits.length, 0)
await become(A)
await page.waitForTimeout(700)
check('sent when the first is back', [submits.length, await queued()], [1, []])

console.log('\nSigning out with the first one’s file open')
await open('left open.pdf', 'left open')
await page.evaluate((k) => localStorage.removeItem(k), KEY)
await mod('/src/lib/deviceOwner.ts', 'm.setDeviceOwner(null)')
await page.waitForTimeout(300)
check('its work goes from the lists at once', [(await recents()).includes('left open.pdf'), await sigs()], [false, ['Shared']])
check('and a change to it is not kept for everybody', await mod(RECENTS, "await m.saveRecent('left open.pdf', new Uint8Array([9]).buffer); await m.updateRecentEdits('left open.pdf', { annotations: [{ id: 'x' }] }); return (await m.listRecents()).some((r) => r.name === 'left open.pdf')"), false)

console.log('\nChanging a file made signed out')
await become(null)
await mod(RECENTS, "await m.saveRecent('drafted.pdf', new Uint8Array([1, 2]).buffer)")
await become(A)
await mod(RECENTS, "await m.updateRecentEdits('drafted.pdf', { annotations: [], formValues: [] })")
await become(B)
check('looking at it took nothing from the others', (await recents()).includes('drafted.pdf'))
await become(A)
await mod(RECENTS, "await m.updateRecentEdits('drafted.pdf', { annotations: [{ id: 'x' }], formValues: [] })")
await become(B)
check('working on it made it the first account’s', (await recents()).includes('drafted.pdf'), false)

console.log('\nOffline, with a sign-in due its refresh')
await become(A)
await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
await become(session(1, true))
check('people still have their own', [(await recents()).includes('mine.pdf'), await sigs()], [true, ['First', 'Shared']])

check('no errors on the page', errors, [])
await browser.close()
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed')
process.exit(failures.length ? 1 : 0)
