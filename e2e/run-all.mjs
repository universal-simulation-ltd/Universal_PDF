// Run the browser specs in `e2e/` one process each — the CI entry point, and
// handy locally too.
//
//   ./scripts/preview.sh                  # Universal PDF on :5174
//   node e2e/run-all.mjs                  # every spec that needs only the dev server
//   node e2e/run-all.mjs --core           # the core flows only (see CORE below)
//   node e2e/run-all.mjs lock-pdf tabs    # just these (names without .e2e.mjs)
//   E2E_BROWSER=webkit node e2e/run-all.mjs --core
//
// Options: --jobs N (default 3), --timeout S per spec (default 300),
// --retries N (default 1). Each spec's full output goes to
// $E2E_RESULTS/<browser>-<name>.log (default: a folder in the OS temp dir; CI
// sets it and uploads the folder when a run fails), and the summary prints the
// last lines of every failure.
//
// A spec that fails and then passes on its retry is reported as FLAKY and
// does not fail the run; one that fails every attempt does. The retry exists
// because a shared GitHub runner is slower and noisier than a laptop, not to
// hide a real failure: a spec that is flaky every time belongs in SKIP with a
// reason, where it is visible, rather than retried into green.
//
// E2E_BROWSER (chromium | webkit | firefox) picks the engine for the specs
// that honour it — those in CORE launch `playwright[process.env.E2E_BROWSER ||
// 'chromium']`. Every other spec still launches Chromium whatever this says,
// so a WebKit or Firefox run is only meaningful with --core.

import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = process.env.E2E_RESULTS ?? join(tmpdir(), 'universal-pdf-e2e')

// Specs this runner never starts, each with the reason. Remove a line once the
// reason is gone — that is the whole fix-up list for e2e in CI.
export const SKIP = {
  // Electron, not a browser: they drive the desktop app through
  // `playwright._electron` and need `npm run build:desktop` plus a display.
  // They load the dev server (ELECTRON_START_URL), so in practice the desktop
  // build is not needed; their window opens before an init script can land, so
  // they reach the app's modules through e2e/app-reach.ts instead.
  'exit-guard-desktop': 'Electron desktop spec (needs a desktop build and a display)',
  'os-open-desktop': 'Electron desktop spec (needs a desktop build and a display)',
  'save-folder-desktop': 'Electron desktop spec (needs a desktop build and a display)',
  'tabs-desktop': 'Electron desktop spec (needs a desktop build and a display)',
  // This one does run on every push, in a job of its own that has Electron and
  // a display (`desktop` in .github/workflows/e2e.yml).
  'window-desktop': 'Electron desktop spec (the e2e (desktop) job runs it)',
  'packaged-desktop': 'drives a packaged build (.github/workflows/desktop-check.yml, before a release)',
  'download-staging': 'Electron desktop spec (npm run test:download-staging:desktop)',
  'hub-handoff': 'launches the Electron app for its desktop half (no display on a CI runner)',
  // Added with the desktop's browser sign-in (757e167) but never listed here,
  // so CI's chromium job ran it and it died at launch ("Missing X server or
  // $DISPLAY") on every push since. Run it on a desktop:
  // npm run build:desktop && npm run test:browser-sign-in.
  'browser-sign-in': 'Electron desktop spec (npm run build:desktop, then npm run test:browser-sign-in)',
  // Needs the real Realtime relay: CI builds against a placeholder Supabase,
  // so the pad never joins its channel there. Run it by hand against the dev
  // server (npm run test:phone-attest).
  'phone-attest': 'needs the real Supabase Realtime relay (CI builds against a placeholder)',
  // Needs its own artefacts, not the dev server.
  csp: 'drives the PRODUCTION build (npm run build first); not a dev-server spec',
  extension: 'drives extension/dist (npm run build:extension first) in a headed Chromium',
}

// Skipped only in one engine or on one OS, as { browser?, platform?, why }:
// they pass elsewhere, and what fails is the environment, not the flow. Empty
// since 2026-10-23 — link-style is font-tolerant off a Mac, sigfield-extras
// clicks the switch's row rather than its sr-only input, and flatten-export
// waits for the document to open before asking for the menu.
export const SKIP_WHERE = {}
const skipWhy = (name, browser) => {
  if (SKIP[name]) return SKIP[name]
  const w = SKIP_WHERE[name]
  if (w && (w.browser ? w.browser === browser : true) && (w.platform ? w.platform === process.platform : true)) return w.why
  return null
}

// The flows the iPhone app lives on, which therefore also run in WebKit (the
// iPhone's engine) and Firefox: open → annotate → export, redact, sign, lock.
export const CORE = [
  // open → annotate → export (each opens a PDF through the app's own picker)
  'draw-tools',
  'highlight-saves',
  'flatten-export',
  'export-variants',
  'scrub-export',
  'word-export',
  // a sticky note's words stay where the editor left them when it closes —
  // the WebKit shift was 0.58pt in 2026-11 (the iPhone's engine)
  'sticky-note',
  // redact
  'redact-shape',
  'redact-circle',
  'redact-covers-match',
  // sign
  'offline-sign',
  'sigfield-extras',
  // lock
  'lock-pdf',
  // the phone app's own pages and sheets (the phone app IS WebKit)
  'phone-pages',
  // a document arrives at its fitted width in one paint — it was 300px then
  // 326px on every WebKit open until 2026-10-23
  'open-at-fit',
]
// Not in CORE although they are core flows, because they cannot run outside
// Chromium as written: phone-markup opens a CDP session (Chromium only) and
// export-fidelity makes its WebP fixture with canvas.toDataURL('image/webp'),
// which WebKit does not encode.

// edge-swipe and phone-knowledge launch WebKit themselves whatever
// E2E_BROWSER says, so the Chromium job (whose image has every engine) runs
// them.

// Specs that need a particular environment to run at all.
const ENV = {
  // The About sheet is shared by every Universal App; the spec is told which.
  'about-app': { SETUP: 'pdf', NAME: 'PDF' },
}

const args = process.argv.slice(2)
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`)
  if (i === -1) return dflt
  const v = args[i + 1]
  args.splice(i, 2)
  return Number(v)
}
const jobs = opt('jobs', 3)
const timeoutS = opt('timeout', 300)
const retries = opt('retries', 1)
const coreOnly = args.includes('--core')
const named = args.filter((a) => !a.startsWith('--'))

const all = readdirSync(HERE)
  .filter((f) => f.endsWith('.e2e.mjs'))
  .map((f) => f.slice(0, -'.e2e.mjs'.length))
  .sort()
const browser = process.env.E2E_BROWSER ?? 'chromium'
const pool = coreOnly ? CORE : all
const skipped = named.length ? [] : pool.filter((n) => skipWhy(n, browser))
const specs = named.length ? named : pool.filter((n) => !skipped.includes(n))
for (const n of specs) {
  if (!all.includes(n)) {
    console.error(`no such spec: e2e/${n}.e2e.mjs`)
    process.exit(2)
  }
}

mkdirSync(OUT, { recursive: true })
console.log(
  `${specs.length} spec(s), ${jobs} at a time, ${browser}, against ${process.env.E2E_BASE_URL ?? 'http://localhost:5174/'}`,
)
for (const n of skipped) console.log(`  skip ${n}: ${skipWhy(n, browser)}`)

function runOnce(name) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [join(HERE, `${name}.e2e.mjs`)], {
      env: { ...process.env, ...ENV[name] },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutS * 1000)
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({
        ok: code === 0 && !timedOut,
        code: timedOut ? `timed out after ${timeoutS}s` : `exit ${code}`,
        secs: Math.round((Date.now() - started) / 1000),
        out,
      })
    })
  })
}

const results = {}
async function run(name) {
  let log = ''
  for (let attempt = 0; attempt <= retries; attempt++) {
    const r = await runOnce(name)
    log += `===== attempt ${attempt + 1}: ${r.code}, ${r.secs}s\n${r.out}\n`
    if (r.ok) {
      results[name] = { status: attempt ? 'FLAKY' : 'pass', secs: r.secs }
      break
    }
    results[name] = { status: 'FAIL', secs: r.secs, code: r.code, tail: r.out.trim().split('\n').slice(-15).join('\n') }
  }
  writeFileSync(join(OUT, `${browser}-${name}.log`), log)
  const r = results[name]
  console.log(`${r.status.padEnd(5)} ${String(r.secs).padStart(4)}s  ${name}`)
}

const queue = [...specs]
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) await run(queue.shift())
  }),
)

const failed = specs.filter((n) => results[n].status === 'FAIL')
const flaky = specs.filter((n) => results[n].status === 'FLAKY')
console.log(`\n${specs.length - failed.length - flaky.length} passed, ${flaky.length} flaky (passed on retry), ${failed.length} failed`)
for (const n of failed) console.log(`\n── ${n} (${results[n].code}) ──\n${results[n].tail}`)
process.exit(failed.length ? 1 : 0)
