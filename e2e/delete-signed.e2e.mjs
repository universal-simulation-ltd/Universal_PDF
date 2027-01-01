// Certified signature ▸ "Your sign requests": deleting a FULLY SIGNED request
// early (the owner's decision, 2027-01-01; platform 0439). See
// src/components/SendToSignDialog.tsx and src/lib/signDelete.ts.
//
//   ./scripts/preview.sh              # or preview.ps1: Universal PDF is :5174
//   npm run test:delete-signed        # in another terminal
//   E2E_SHOTS=/some/folder npm run test:delete-signed   # also saves screenshots
//
// Signed in by seeding the SDK's session, the platform faked: the company, the
// caller's role in it, the requests, and every DELETE and storage remove
// recorded.
//
// What is pinned:
//   • an ADMIN of the company sees Delete on a completed request (no tick box:
//     it is never part of Delete selected); the app's own dialog asks first,
//     with its heading, what goes, and Delete / Keep; Keep deletes nothing;
//     Delete sends one DELETE for the row, removes the copy it was sent with,
//     and asks storage for nothing in a signed folder;
//   • a MEMBER sees no Delete on it (and still has Revoke on an unfinished one);
//   • a list that is out of date (shown as admin, refused by the platform with
//     42501) gets the app's translated sentence, never the database's English
//     one, keeps the row, and loses the Delete once the role is read again;
//     the same in German;
//   • the SENDER of a personal request (no company) sees Delete.
// Negative control: while the role read fails, nobody is shown Delete.

import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { keepAppModuleUrls } from './app-modules.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174/'
const SHOTS = process.env.E2E_SHOTS ?? null
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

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
      /* next */
    }
  }
  console.error('No usable Playwright (with Chromium) found. Install it in a sibling Universal app.')
  process.exit(2)
}

const failures = []
function check(label, condition, detail) {
  if (condition) console.log(`  ✓ ${label}`)
  else {
    console.log(`  ✗ ${label}${detail ? `: ${detail}` : ''}`)
    failures.push(label)
  }
}
const json = (v) => JSON.stringify(v)

// Node strips the types; the dictionaries are plain objects.
const dict = async (lang) => (await import(pathToFileURL(join(HERE, `../src/i18n/${lang}/sign.ts`)).href)).default
const WORDS = { en: await dict('en'), de: await dict('de') }

const UID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const ORG = '00000000-0000-4000-8000-0000000000aa'
// The platform's own sentence (0439). The app must never show it.
const DB_SENTENCE =
  'This document is fully signed and is kept with its certificate. Only an owner or admin of the company can delete it early.'
const now = Date.now()
const day = 86_400_000

const request = (id, doc_name, status, over = {}) => ({
  id,
  org_id: ORG,
  upload_id: `up-${id}`,
  created_by_id: OTHER,
  recipient_email: 'signer@example.com',
  sender_email: 'sender@example.com',
  doc_name,
  status,
  cert_id: status === 'completed' ? `cert-${id}` : null,
  original_sha256: null,
  latest_sha256: null,
  signed_at: status === 'completed' ? new Date(now - day).toISOString() : null,
  expires_at: new Date(now + 20 * day).toISOString(),
  created_at: new Date(now - 2 * day).toISOString(),
  ...over,
})

const session = {
  access_token: 'stub-access',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(now / 1000) + 3600,
  refresh_token: 'stub-refresh',
  user: {
    id: UID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'me@example.com',
    email_confirmed_at: new Date(now - 30 * day).toISOString(),
    app_metadata: {},
    user_metadata: {},
    created_at: new Date(now - 30 * day).toISOString(),
    is_anonymous: false,
  },
}

const playwright = await loadPlaywright()
const browser = await playwright.chromium.launch()

/**
 * One signed-in visit with the dialog open. `role` is the caller's role in the
 * company (a function, so it can change between reads), or undefined for an
 * account with no company. `refuse` makes the platform refuse every DELETE.
 */
async function visit({ rows, role, refuse = false, lang = 'en', width = 1280, height = 900, roleFails = false, expectDelete = false }) {
  const state = { rows: [...rows], deletes: [], removed: [], roleReads: 0 }
  const context = await browser.newContext({ viewport: { width, height }, locale: lang === 'de' ? 'de-DE' : 'en-GB' })
  await keepAppModuleUrls(context)
  await context.addInitScript(
    ([s, org, language]) => {
      window.localStorage.setItem('universal-suite-auth', JSON.stringify(s))
      if (org) window.localStorage.setItem('universal:active_org_id', org)
      window.localStorage.setItem('universal:language:pdf', language)
      window.localStorage.setItem('universal:language', language)
    },
    [session, role ? ORG : null, lang],
  )
  await context.route('**/rest/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const table = url.pathname.split('/rest/v1/')[1]
    const one = (req.headers().accept ?? '').includes('vnd.pgrst.object')
    const reply = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: json(body) })
    if (table === 'pdf_sign_requests' && req.method() === 'DELETE') {
      const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '')
      state.deletes.push(id)
      if (refuse) return reply({ code: '42501', details: null, hint: null, message: DB_SENTENCE }, 403)
      state.rows = state.rows.filter((r) => r.id !== id)
      return route.fulfill({ status: 204, body: '' })
    }
    if (table === 'pdf_sign_requests') return reply(state.rows)
    if (table === 'org_members') {
      const select = url.searchParams.get('select') ?? ''
      if (select === 'role') {
        state.roleReads += 1
        if (roleFails) return reply({ code: '57014', message: 'canceling statement due to statement timeout' }, 500)
        return reply(role ? { role: role(state) } : null)
      }
      if (select.startsWith('organisations(')) {
        return reply(role ? [{ organisations: { id: ORG, slug: 'acme', name: 'Acme Ltd', logo_url: null, icon_url: null, brand_color: null } }] : [])
      }
      return reply(role ? [{ org_id: ORG }] : [])
    }
    if (table === 'hosted_uploads') {
      const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '')
      const row = { id, org_id: role ? ORG : null, storage_path: role ? `${ORG}/pdf_sign/obj-${id}.pdf` : `personal/${UID}/pdf_sign/obj-${id}.pdf`, file_name: 'doc.pdf' }
      return reply(one ? row : [row])
    }
    if (table === 'profiles') {
      const row = { id: UID, display_name: 'Me', avatar_url: null, locale: lang }
      return reply(one ? row : [row])
    }
    if (table.startsWith('rpc/')) return reply({ ok: true })
    return reply(one ? null : [])
  })
  await context.route('**/storage/v1/**', async (route) => {
    const req = route.request()
    if (req.method() === 'DELETE') {
      try {
        state.removed.push(...(JSON.parse(req.postData() ?? '{}').prefixes ?? []))
      } catch {
        /* not a remove */
      }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  await context.route('**/functions/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await context.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: json({ user: session.user, session }) }),
  )

  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push('page error: ' + e.message))
  try {
    await page.goto(BASE, { waitUntil: 'load' })
  } catch {
    console.error(`Could not reach ${BASE}. Start the dev server first (npm run dev).`)
    await browser.close()
    process.exit(2)
  }
  await page.waitForTimeout(1500)
  await page.evaluate(async () => {
    const { usePdfStore } = await (globalThis.__appImport ?? ((p) => import(p)))('/src/stores/pdfStore.ts')
    usePdfStore.getState().setSendToSignOpen(true)
  })
  await page.waitForSelector('[data-sign-request]', { timeout: 15000 }).catch(() => {})
  // The role read answers a moment after the list does: wait for what it
  // brings, or (where no Delete is expected) for the read itself and a beat.
  if (expectDelete) await page.waitForSelector('[data-testid="delete-signed"]', { timeout: 15000 }).catch(() => {})
  else {
    const until = Date.now() + 15000
    while (role && state.roleReads === 0 && Date.now() < until) await page.waitForTimeout(100)
    await page.waitForTimeout(500)
  }

  const read = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('li[data-sign-request]')].map((li) => ({
        id: li.getAttribute('data-sign-request'),
        box: !!li.querySelector('input[type=checkbox]'),
        del: !!li.querySelector('[data-testid="delete-signed"]'),
        buttons: [...li.querySelectorAll('button')].map((b) => b.textContent.trim()),
        // Nothing in the row is pushed out of it or squeezed to nothing.
        fits: [...li.querySelectorAll('button, a, span.block')].every((el) => {
          const a = el.getBoundingClientRect()
          const b = li.getBoundingClientRect()
          return a.width > 20 && a.left >= b.left - 0.5 && a.right <= b.right + 0.5
        }),
      })),
    )
  const shot = async (name) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
  }
  const showList = () =>
    page.evaluate(() => document.querySelector('li[data-sign-request]')?.scrollIntoView({ block: 'center' }))
  const question = page.locator('[data-question="confirm"]')
  return { page, context, state, read, shot, showList, question }
}

const byId = (rows, id) => rows.find((r) => r.id === id)
const companyRows = () => [request('c1', 'Contract.pdf', 'completed'), request('p1', 'Lease.pdf', 'pending')]

// ── An admin ────────────────────────────────────────────────────────────────
for (const [label, width, height] of [['desktop', 1280, 900], ['390', 390, 844]]) {
  console.log(`\nan admin of the company (${label})`)
  const v = await visit({ rows: companyRows(), role: () => 'admin', width, height, expectDelete: true })
  let rows = await v.read()
  check('Delete on the completed request, and no tick box on it', byId(rows, 'c1')?.del && !byId(rows, 'c1')?.box, json(rows))
  check('the unfinished one keeps its tick box and Revoke, with no such Delete', byId(rows, 'p1')?.box && !byId(rows, 'p1')?.del && byId(rows, 'p1')?.buttons.includes('Revoke'), json(rows))
  check('every part of each row is inside it', rows.every((r) => r.fits), json(rows))
  await v.showList()
  await v.shot(`admin-list-${label}`)

  await v.page.click('li[data-sign-request="c1"] [data-testid="delete-signed"]')
  await v.question.waitFor({ timeout: 5000 })
  const title = await v.question.locator('[data-question-title]').textContent()
  const body = await v.question.locator('label').textContent()
  const buttons = await v.question.locator('button').allTextContents()
  check('the app’s own dialog asks: "Delete this signed document?"', title === 'Delete this signed document?', json(title))
  check(
    'it says what goes: signed copies, the signing record, the certificate link, overnight, for good',
    ['fully signed', 'signed copies', 'signing record', 'certificate link will stop working', 'removed overnight', 'cannot be undone'].every((w) => body.includes(w)),
    json(body),
  )
  check('its buttons are Keep and Delete (the danger rank)', json(buttons.map((b) => b.trim())) === json(['Keep', 'Delete']) && (await v.question.locator('.u-btn--danger').count()) === 1, json(buttons))
  check('no long dash in it', !/[—–]/.test(title + body))
  const box = await v.question.boundingBox()
  check('the dialog is inside the window', box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height, json(box))
  await v.shot(`admin-confirm-${label}`)

  await v.question.getByRole('button', { name: 'Keep' }).click()
  await v.page.waitForTimeout(300)
  check('Keep deletes nothing', v.state.deletes.length === 0 && (await v.read()).length === 2, json(v.state.deletes))

  await v.page.click('li[data-sign-request="c1"] [data-testid="delete-signed"]')
  await v.question.locator('.u-btn--danger').click()
  await v.page.waitForFunction(() => document.querySelectorAll('li[data-sign-request]').length === 1, null, { timeout: 5000 }).catch(() => {})
  await v.page.waitForTimeout(500)
  rows = await v.read()
  check('Delete sends one DELETE for that request', json(v.state.deletes) === json(['c1']), json(v.state.deletes))
  check('the row goes from the list', rows.length === 1 && rows[0].id === 'p1', json(rows))
  check('the copy it was sent with is removed', v.state.removed.some((p) => p.includes('/pdf_sign/obj-up-c1')), json(v.state.removed))
  check('nothing in a signed folder is asked of storage', v.state.removed.length > 0 && !v.state.removed.some((p) => /\/signed\//.test(p)), json(v.state.removed))
  check('no error is shown', (await v.page.locator('p.text-rose-600').count()) === 0)
  await v.context.close()
}

// ── A member ────────────────────────────────────────────────────────────────
console.log('\na member of the company')
{
  const v = await visit({ rows: companyRows(), role: () => 'member' })
  const rows = await v.read()
  check('no Delete on the completed request', rows.length === 2 && !byId(rows, 'c1')?.del, json(rows))
  check('the only things on it are the certificate link', json(byId(rows, 'c1')?.buttons) === json([]), json(rows))
  check('Revoke on the unfinished one, as before', byId(rows, 'p1')?.buttons.includes('Revoke'), json(rows))
  await v.showList()
  await v.shot('member-list-desktop')
  await v.context.close()
}
{
  const v = await visit({ rows: companyRows(), role: () => 'member', width: 390, height: 844 })
  const rows = await v.read()
  check('the same at 390 wide', rows.length === 2 && !byId(rows, 'c1')?.del && rows.every((r) => r.fits), json(rows))
  await v.showList()
  await v.shot('member-list-390')
  await v.context.close()
}

console.log('\nnegative control: the role read fails')
{
  const v = await visit({ rows: companyRows(), role: () => 'admin', roleFails: true })
  const rows = await v.read()
  check('nobody is shown Delete on a guess', rows.length === 2 && !byId(rows, 'c1')?.del, json(rows))
  await v.context.close()
}

// ── A list that is out of date: shown as admin, refused by the platform ─────
for (const [lang, width, height, label] of [['en', 1280, 900, 'desktop'], ['en', 390, 844, '390'], ['de', 1280, 900, 'desktop-de']]) {
  console.log(`\na member whose list still shows Delete (${label})`)
  // Admin when the list was drawn; a member from the delete on.
  // Eight requests, the signed one last: the dialog's top is scrolled away
  // by the time its Delete is pressed.
  const many = [...Array.from({ length: 7 }, (_, i) => request(`p${i + 1}`, `Lease ${i + 1}.pdf`, 'pending')), request('c1', 'Contract.pdf', 'completed')]
  const v = await visit({ rows: many, role: (s) => (s.deletes.length ? 'member' : 'admin'), refuse: true, lang, width, height, expectDelete: true })
  const words = WORDS[lang]
  check('Delete is there (the list is out of date)', byId(await v.read(), 'c1')?.del)
  await v.page.click('li[data-sign-request="c1"] [data-testid="delete-signed"]')
  await v.question.waitFor({ timeout: 5000 })
  if (lang === 'de') {
    check(
      'the question is asked in German',
      (await v.question.locator('[data-question-title]').textContent()) === words.send_delete_signed_title &&
        json((await v.question.locator('button').allTextContents()).map((b) => b.trim())) === json([words.send_delete_signed_keep, words.send_delete_many_button]),
    )
    await v.shot('confirm-desktop-de')
  }
  await v.question.locator('.u-btn--danger').click()
  const shown = v.page.locator('li[data-sign-request="c1"] [data-testid="request-error"]')
  await shown.waitFor({ timeout: 5000 }).catch(() => {})
  const text = (await shown.textContent().catch(() => '')) ?? ''
  // Where the person is looking, with no scrolling: inside the window and
  // inside the dialog's scrolling body.
  const inView = await shown
    .evaluate((el) => {
      const a = el.getBoundingClientRect()
      const body = el.closest('.overflow-y-auto').getBoundingClientRect()
      return a.height > 0 && a.top >= body.top && a.bottom <= body.bottom && a.bottom <= window.innerHeight && a.left >= 0 && a.right <= window.innerWidth
    })
    .catch(() => false)
  await v.shot(`member-refused-${label}`)
  const all = await v.page.evaluate(() => document.body.innerText)
  check('the delete was asked of the platform', json(v.state.deletes) === json(['c1']), json(v.state.deletes))
  check('the app’s own sentence is shown, in the request’s own row', text === words.send_delete_signed_refused, json(text))
  check('and it is on screen without scrolling', inView)
  if (lang === 'en') check('which is: only an owner or admin of the company can delete a signed document', text === 'Only an owner or admin of the company can delete a signed document.', json(text))
  check('the database’s English sentence is nowhere on the page', !all.includes('kept with its certificate') && !all.includes('delete it early'))
  await v.page.waitForTimeout(600)
  const rows = await v.read()
  check('the request is still listed', rows.length === 8 && !!byId(rows, 'c1'), json(rows))
  check('nothing was removed from storage', v.state.removed.length === 0, json(v.state.removed))
  check('the role is read again and the Delete goes', v.state.roleReads >= 2 && !byId(rows, 'c1')?.del, json({ reads: v.state.roleReads, rows }))
  await v.context.close()
}

// ── The sender of a personal request ────────────────────────────────────────
for (const [label, width, height] of [['desktop', 1280, 900], ['390', 390, 844]]) {
  console.log(`\nthe sender of a personal request, no company (${label})`)
  const v = await visit({
    rows: [request('s1', 'My agreement.pdf', 'completed', { org_id: null, created_by_id: UID }), request('s2', 'Old form.pdf', 'signed', { org_id: null, created_by_id: UID, cert_id: null })],
    width,
    height,
    expectDelete: true,
  })
  let rows = await v.read()
  check('Delete on their completed request, and on one with the older word "signed"', byId(rows, 's1')?.del && byId(rows, 's2')?.del, json(rows))
  check('every part of each row is inside it', rows.every((r) => r.fits), json(rows))
  await v.showList()
  await v.shot(`personal-list-${label}`)
  await v.page.click('li[data-sign-request="s1"] [data-testid="delete-signed"]')
  await v.question.locator('.u-btn--danger').click()
  await v.page.waitForFunction(() => document.querySelectorAll('li[data-sign-request]').length === 1, null, { timeout: 5000 }).catch(() => {})
  await v.page.waitForTimeout(500)
  rows = await v.read()
  check('confirming deletes it: one DELETE, the row gone', json(v.state.deletes) === json(['s1']) && rows.length === 1, json({ deletes: v.state.deletes, rows }))
  check('their own copy is removed, and nothing in a signed folder', v.state.removed.some((p) => p.startsWith(`personal/${UID}/pdf_sign/obj-`)) && !v.state.removed.some((p) => /\/signed\//.test(p)), json(v.state.removed))
  await v.context.close()
}

await browser.close()
console.log(failures.length ? `\n${failures.length} failed:\n  ${failures.join('\n  ')}` : '\nall checks passed')
process.exit(failures.length ? 1 : 0)
