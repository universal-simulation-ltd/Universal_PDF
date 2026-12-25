import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { DropAnywhere, DropRing, useFileDrop } from '@unisim/sdk'
import { openFiles as openFilesInTabs } from '../../stores/tabStore'
import { usePdfStore } from '../../stores/pdfStore'
import { useAnnotationStore } from '../../stores/annotationStore'
import type { CompressQuality, CompressResult } from '../../lib/export'
import { isPdfFile, PDF_OR_OFFICE_ACCEPT } from '../../lib/officeFiles'
import type { BatchSource } from '../Compress/BatchCompressModal'
import type { ConvertMode } from '../Convert/ConvertDialog'
import RecentFilesList from '../RecentFiles/RecentFilesList'
import TransformPanel from '../Transform/TransformPanel'
import type { ScanSource } from '../Scan/ScanDialog'
import { isDocumentScanAvailable, scanWithCamera } from '../../lib/documentScanner'
import type { ScanPage } from '../../lib/scan'
import PdfIllustration from './PdfIllustration'
import DownloadRow from './DownloadRow'
import DropRingWatermark from './DropRingWatermark'
import { RedactIcon } from '../icons/RedactIcon'
import { DefaultAppPill } from '../Onboarding/DefaultAppOffer'
import { useDefaultPdfApp } from '../../hooks/useDefaultPdfApp'
import { PreviewPanePill } from '../Onboarding/PreviewPaneOffer'
import { usePreviewPane } from '../../hooks/usePreviewPane'
import { useCoarsePointer } from '../../hooks/useCoarsePointer'
import { CONTAINER } from '../../lib/layout'
import FreeListPopover from './FreeListPopover'
import JobRow, { type JobCard } from './JobRow'
import { PATHS as JOB_ICON } from '../../native/icons'
import { useShortcutStore } from '../../stores/shortcutStore'
import { useT } from '../../i18n'
import { notice } from '../../lib/notice'

// ⚠️ Every tool below carries pdf-lib, and the landing page is the first thing
// anybody sees — so each is its own chunk, fetched when the tool is used
// (`compressPdf`, the example document and the camera scan likewise import
// their modules on the click). Start-up downloads and parses none of it.
const CompressResultModal = lazy(() => import('../Compress/CompressResultModal'))
const BatchCompressModal = lazy(() => import('../Compress/BatchCompressModal'))
const MergeDialog = lazy(() => import('../Convert/MergeDialog'))
const ConvertDialog = lazy(() => import('../Convert/ConvertDialog'))
const OcrModal = lazy(() => import('../Ocr/OcrModal'))
const ScanDialog = lazy(() => import('../Scan/ScanDialog'))
const compressPdf: typeof import('../../lib/export').compressPdf = async (...args) =>
  (await import('../../lib/export')).compressPdf(...args)

// Balanced is the default when compressing — 'light' is lossless but usually
// barely shrinks, so people expect the "Compress PDF(s)" default to actually
// make the file smaller. Stronger/lighter are still one tap away in the modal.
const DEFAULT_COMPRESS_QUALITY: CompressQuality = 'balanced'

export default function LandingPage() {
  const t = useT()
  // The default-app offer, now surfaced only as the "System options" pill —
  // the top-of-page bar it used to share this with is gone (2026-08-27).
  const defaultApp = useDefaultPdfApp()
  const previewPane = usePreviewPane()
  // "Click to browse" under a finger: the phone apps and phone browsers open on
  // this circle, and there is nothing to click there.
  const touch = useCoarsePointer()
  const compressInputRef = useRef<HTMLInputElement>(null)
  const ocrInputRef = useRef<HTMLInputElement>(null)
  const redactInputRef = useRef<HTMLInputElement>(null)
  const loadFile = usePdfStore((s) => s.loadFile)
  const hasRecents = usePdfStore((s) => s.recents.length > 0)
  const [opening, setOpening] = useState(false)
  const [converting, setConverting] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [compressProgress, setCompressProgress] = useState('')
  const [compressJob, setCompressJob] = useState<{
    sourceBytes: ArrayBuffer
    fileName: string
    result: CompressResult
  } | null>(null)
  const [batchJob, setBatchJob] = useState<{
    files: BatchSource[]
    results: CompressResult[]
  } | null>(null)
  const [dragOverCompress, setDragOverCompress] = useState(false)
  // The extra tools, behind "More tools ▾" on the end of the example row.
  // Compress is the first of them since 2026-10-12 (the cobalt pass, from
  // James's canvas): the card used to carry it as a full-width pill of its own
  // under an "or", and the board keeps the card to the drop circle and one row.
  const [advancedOpen, setAdvancedOpen] = useState(false)
  // The recent-files list, opened from the slot the example button takes until
  // there is history. State rather than a `<details>`: the slot now shares a
  // row with More tools, and a `<details>` there would unfold the list inside
  // the half-width slot instead of under the row.
  const [recentsOpen, setRecentsOpen] = useState(false)
  const [transformOpen, setTransformOpen] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [convertMode, setConvertMode] = useState<ConvertMode | null>(null)
  const [ocrJob, setOcrJob] = useState<{ bytes: ArrayBuffer; name: string } | null>(null)
  const [scanJob, setScanJob] = useState<{ source: ScanSource; pages?: ScanPage[] } | null>(null)
  // The camera scanner is the phone apps' own (VisionKit / ML Kit), so the
  // pill for it exists only there — and only once the device has said it can.
  // The browser gets the photo road instead, under the advanced options.
  const [canScan, setCanScan] = useState(false)
  const [scanning, setScanning] = useState(false)
  useEffect(() => {
    let live = true
    void isDocumentScanAvailable().then((ok) => {
      if (live) setCanScan(ok)
    })
    return () => {
      live = false
    }
  }, [])

  // The suite's shared drop mechanics — drag depth, the hidden input, click and
  // Enter and Space, resetting the value so the same file can be picked twice.
  // `openFiles` is a hoisted declaration, so referring to it here is fine.
  //
  // `pageWide`: the circle is where to aim, not where you have to land. A PDF let
  // go two pixels outside the ring used to be handed to the browser, which
  // navigates away from the tab — on this page that costs nothing, but the same
  // gesture over the compress pill or the recents list is a plain miss and the
  // app should just take the file. It replaces the `window` listener App.tsx used
  // to keep for this, and with it the stopPropagation wrappers this zone needed
  // to stop that listener loading the same file a second time: the hook skips any
  // drop that landed inside a `data-unisim-dropzone`, which this is.
  //
  // Not while one of this page's own dialogs is up: every one of them is either
  // showing a result for a file already chosen or asking for a different file of
  // its own, and swapping the document out from behind it would leave the dialog
  // describing something that is no longer there.
  const modalOpen =
    !!compressJob || !!batchJob || transformOpen || mergeOpen || !!convertMode || !!ocrJob || !!scanJob
  const drop = useFileDrop({
    // Wrapped rather than passed straight through: `openFiles` reports whether
    // the document actually opened (the redact entry point below only arms the
    // tool if it did), and a `Promise<boolean>` isn't a `Promise<void>`.
    onFiles: (files) => { void openFiles(files) },
    accept: PDF_OR_OFFICE_ACCEPT,
    // Several at once open as tabs — the first on screen, the rest behind it.
    multiple: true,
    pageWide: true,
    disabled: modalOpen,
    label: t('app.landing_drop_label'),
  })
  // ⚠️ `over`/`pageOver` go true for a page drag whether or not the zone is
  // disabled — the hook lights every page-wide zone and only checks `disabled`
  // when deciding who TAKES the file. Lighting a ring that will not take
  // anything is a lie, so gate the visuals on the same condition. The compress
  // pill below is the other case: it is its own drop target with its own
  // meaning, so the "drop anywhere to open" hint has no business over it.
  const over = drop.over && !modalOpen
  const showDropHint = drop.pageOver && !modalOpen && !dragOverCompress

  async function runCompress(fileList: File[] | FileList) {
    const files = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    )
    if (files.length === 0) {
      notice(t('app.landing_choose_pdfs'))
      return
    }
    setCompressing(true)
    setCompressProgress('')
    try {
      if (files.length === 1) {
        const buf = await files[0].arrayBuffer()
        // Slice so the kept-around source survives pdfjs detaching its copy.
        // The percentage is the page counter: rasterising a long scan is
        // minutes of work, and a pill that just says "Compressing…" for all of
        // it is indistinguishable from one that has crashed.
        const result = await compressPdf(
          buf.slice(0),
          files[0].name,
          DEFAULT_COMPRESS_QUALITY,
          (f) => setCompressProgress(t('app.landing_compressing_pct', { pct: Math.round(f * 100) }))
        )
        setCompressJob({ sourceBytes: buf, fileName: files[0].name, result })
        return
      }
      // Batch: compress each at the default quality (re-tunable in the modal).
      const sources: BatchSource[] = []
      const results: CompressResult[] = []
      for (let i = 0; i < files.length; i++) {
        setCompressProgress(t('app.landing_compressing_batch', { n: i + 1, total: files.length }))
        const buf = await files[i].arrayBuffer()
        const result = await compressPdf(
          buf.slice(0),
          files[i].name,
          DEFAULT_COMPRESS_QUALITY,
          (f) => setCompressProgress(t('app.landing_compressing_batch_pct', { n: i + 1, total: files.length, pct: Math.round(f * 100) }))
        )
        sources.push({ sourceBytes: buf, fileName: files[i].name })
        results.push(result)
      }
      setBatchJob({ files: sources, results })
    } catch (err) {
      console.error(err)
      notice(t('app.landing_compression_failed', { message: (err as Error).message }))
    } finally {
      setCompressing(false)
      setCompressProgress('')
    }
  }

  // Shared by the circle's picker and its drop. The picker is filtered by
  // `accept`, a drop is not — so the check has to live here.
  //
  // A Word or OpenDocument file is converted first, on this device, and the
  // PDF that comes out is what gets opened. `convertOfficeFile` throws a
  // message written to be read, so anything it says is shown as-is — including
  // its "save it as .docx first" answer for a legacy .doc, which is the whole
  // point of not simply rejecting everything that isn't a PDF here.
  // Returns whether a document ended up open, so a caller that wants to hand
  // the user straight to a tool doesn't arm it over a failed load.
  //
  // Several files at once open as tabs: the first on screen, the rest behind
  // it (see stores/tabStore.ts, which also reports any that fail).
  async function openFiles(files: File[]): Promise<boolean> {
    if (files.length === 0) return false
    setConverting(files.some((f) => !isPdfFile(f)))
    try {
      return await openFilesInTabs(files)
    } finally {
      setConverting(false)
    }
  }

  // "Redact text" opens the PDF with the redact tool already in hand, so the
  // first drag on the page draws a box. Coming through a door labelled Redact
  // and landing on the Select tool would mean hunting for the tool in a menu
  // the user has never opened — the door IS the instruction.
  //
  // Black, and nothing selected: the tool's colour is the toolbar's colour, and
  // whatever the pencil was last set to is not a sane default for a redaction.
  async function onRedactFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (await openFiles([file])) {
      const s = useAnnotationStore.getState()
      s.setSelected(null)
      s.setColor('#000000')
      s.setTool('redact')
    }
  }

  async function openExample() {
    if (opening) return
    setOpening(true)
    try {
      const { createExamplePdfFile } = await import('../../lib/examplePdf')
      const file = await createExamplePdfFile()
      await loadFile(file)
    } catch (err) {
      console.error(err)
      notice(t('app.landing_example_failed', { message: String((err as Error).message || err) }))
    } finally {
      setOpening(false)
    }
  }

  async function onCompressFile(e: React.ChangeEvent<HTMLInputElement>) {
    // ⚠️ `input.files` is a LIVE FileList, not a snapshot. Clearing `value` (so
    // the same file can be re-picked) empties the very list you are holding —
    // so reading `files.length` afterwards gave 0 and "Compress PDF(s)" did
    // nothing at all when you picked a file through the browser (dropping one
    // still worked, which is why it went unnoticed). Materialise first.
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length > 0) await runCompress(files)
  }

  async function onOcrFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      notice(t('app.landing_choose_pdf'))
      return
    }
    setOcrJob({ bytes: await file.arrayBuffer(), name: file.name })
  }

  // The phone's scanner first, the dialog after: it opens straight onto the
  // camera, and the dialog only appears once there are pages to show. Backing
  // out of the camera leaves the landing page exactly as it was.
  async function scanDocument() {
    if (scanning) return
    setScanning(true)
    try {
      const jpegs = await scanWithCamera()
      if (!jpegs) return
      const { pageFromJpeg } = await import('../../lib/scan')
      setScanJob({ source: 'camera', pages: await Promise.all(jpegs.map(pageFromJpeg)) })
    } catch (err) {
      console.error(err)
      notice(t('app.landing_scan_failed', { message: (err as Error).message }))
    } finally {
      setScanning(false)
    }
  }

  // ── The row of jobs under the hero (JobRow.tsx): the phone app's carousel,
  // on the web. A job that works on one PDF picks it, opens it, and then puts
  // the tool for that job in the hand — the same doors as "Redact text" above,
  // one per job. The jobs that make a new PDF (merge, photos, scan) or have a
  // dialog of their own here (compress, OCR) go straight to it.
  const [jobBusy, setJobBusy] = useState<string | null>(null)

  /** The system file picker for one PDF, straight from the click that asked. */
  function pickPdf(): Promise<File | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = PDF_OR_OFFICE_ACCEPT
      input.style.display = 'none'
      const done = (file: File | null) => {
        resolve(file)
        input.remove()
      }
      input.addEventListener('change', () => done(input.files?.[0] ?? null))
      input.addEventListener('cancel', () => done(null))
      document.body.appendChild(input)
      input.click()
    })
  }

  /** Pick a PDF, open it, then `then()` once it is on screen. */
  async function openThen(id: string, then: () => void) {
    if (jobBusy) return
    const file = await pickPdf()
    if (!file) return
    setJobBusy(id)
    try {
      if (await openFiles([file])) then()
    } finally {
      setJobBusy(null)
    }
  }
  const arm = (tool: Parameters<ReturnType<typeof useAnnotationStore.getState>['setTool']>[0], colour?: string) => {
    const a = useAnnotationStore.getState()
    a.setSelected(null)
    if (colour) a.setColor(colour)
    a.setTool(tool)
  }
  const pdf = () => usePdfStore.getState()
  const job = (id: string, key: string, icon: string, run: () => void): JobCard => ({
    id,
    label: t(`phone.${key}` as never),
    note: t(`phone.${key}_note` as never),
    icon,
    run,
  })
  const jobCards: JobCard[] = [
    {
      id: 'open',
      label: t('menu.open_pdf'),
      note: '.pdf, .docx, .odt',
      icon: JOB_ICON.folder,
      primary: true,
      run: () => void openThen('open', () => {}),
    },
    // The phone's own scanner where there is one; a photo of the page otherwise.
    job('scan', 'scan', JOB_ICON.scan, () => (canScan ? void scanDocument() : setScanJob({ source: 'photo' }))),
    { ...job('example', 'example', JOB_ICON.example, () => void openExample()), busyLabel: t('app.landing_opening_example') },
    job('compress', 'job_compress', JOB_ICON.compress, () => compressInputRef.current?.click()),
    job('sign', 'job_sign', JOB_ICON.sign, () => void openThen('sign', () => useShortcutStore.getState().ask('sign'))),
    job('send-sign', 'job_send_sign', JOB_ICON.send, () => void openThen('send-sign', () => pdf().setSendForSignatureOpen(true))),
    job('fill', 'job_fill', JOB_ICON.fill, () => void openThen('fill', () => arm('form'))),
    job('merge', 'job_merge', JOB_ICON.merge, () => setMergeOpen(true)),
    job('blackout', 'job_blackout', JOB_ICON.blackout, () => redactInputRef.current?.click()),
    job('pages', 'job_pages', JOB_ICON.pages, () => void openThen('pages', () => pdf().setPageNavOpen(true))),
    job('photos', 'job_photos', JOB_ICON.photos, () => setConvertMode('images-to-pdf')),
    // Locking is part of Save here: the Export box has the password fields.
    job('lock', 'job_lock', JOB_ICON.lock, () => void openThen('lock', () => useShortcutStore.getState().ask('export'))),
    job('ocr', 'job_ocr', JOB_ICON.search, () => ocrInputRef.current?.click()),
    job('compare', 'job_compare', JOB_ICON.compare, () => void openThen('compare', () => pdf().setCompareOpen(true))),
    job('markup', 'job_markup', JOB_ICON.markup, () => void openThen('markup', () => arm('highlight'))),
  ]

  // Universal Images' front door is a stack of full-width centred pills with an
  // "or" between them, and this box now speaks the same language. The old rows
  // here were chunky cards — 48px icon tile, title, subtitle, trailing arrow —
  // which made every option shout as loudly as the drop circle above them.
  const PILL =
    'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors'
  const PILL_IDLE =
    'border-slate-300 hover:border-orange-400 hover:bg-orange-50/40 text-slate-700'
  // The one coloured button on the card: Universal PDF's cobalt, outlined on a
  // pale-blue fill (the canvas, 2026-10-12). Kept to this one so the page does
  // not turn blue — the drop circle beside it stays UNI·SIM orange.
  const PILL_COBALT =
    'min-h-[46px] w-full inline-flex items-center justify-center gap-2 px-2.5 sm:px-4 rounded-xl border-[1.5px] border-cobalt bg-cobalt-tint text-cobalt-deep text-sm sm:text-[15px] font-bold transition-colors hover:bg-[#e2e9fb] focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt focus-visible:ring-offset-2'

  const exampleButton = (
    <button
      type="button"
      onClick={openExample}
      disabled={opening}
      className={`${PILL_COBALT} disabled:opacity-60 disabled:cursor-wait`}
    >
      {opening ? t('app.landing_opening_example') : t('app.landing_try_example')}
    </button>
  )

  return (
    <div className="min-h-full flex items-center">
      <div className={`${CONTAINER} py-8 lg:py-14`}>
        {/* No top banners for now (James, 2026-08-27): the default-app bar
            kept showing after the answer was given, so the offer lives only
            in "System options" below until the detection is trustworthy. */}
        <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          {/* Left: animated PDF illustration */}
          {/* Desktop keeps the illustration as its own column. On a phone it
              moves BEHIND the drop circle instead (see below): as a stacked
              block it was a full screen-height of scrolling before the primary
              action, which is what stopped the landing page fitting on one
              screen. */}
          <div className="hidden lg:flex flex-col items-center lg:items-start gap-4 order-2 lg:order-1 min-w-0">
            <PdfIllustration />
          </div>

          {/* ⚠️ min-w-0 is load-bearing, not tidying. A grid item defaults to
              `min-width: auto`, so its MIN-CONTENT width becomes a floor the
              track cannot go below — and `truncate` further down does not
              reduce that contribution, it only clips once a width is settled.
              One recent file with a long unbreakable name (no spaces to wrap
              at) therefore set the width of this whole column, and the h1, the
              lead and the card were all laid out wider than the phone: the
              heading was cut off mid-word with nothing on screen to explain
              why. Reported from an iPhone; the recents list has to be OPEN to
              see it, which is why it survived earlier mobile passes.
              Right: open / create cards */}
          <div className="order-1 lg:order-2 min-w-0">
            {/* One line on a phone, deliberately. "Universal PDFs that just
                work." wrapped to two lines on every phone width, and the app's
                name is already in the navbar directly above it — so the word
                was costing a whole line to repeat something on screen. */}
            {/* "just work" under the orange highlighter, in the same ink as
                the rest — the app icon's mark, drawn on the headline. It was
                orange text until 2026-10-12. The full stop is outside the
                span, so it sits outside the stroke. */}
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-slate-900">
              {t.rich('app.landing_headline', {
                em: (
                  <span className="relative z-0 whitespace-nowrap">
                    {t('app.landing_headline_em')}
                    <span
                      aria-hidden="true"
                      className="pdf-highlighter -z-10 left-[-0.14em] right-[0.02em] bottom-[0.09em] h-[44%] rounded-[0.1em_0.28em_0.14em_0.07em] -rotate-[1.4deg]"
                    />
                  </span>
                )
              })}
            </h1>
            <p className="mt-3 text-slate-600 max-w-md">
              {t('app.landing_lead')}
            </p>

            {/* One box, read top to bottom: upload → recent → compress →
                more options. Compress and the power-user tools used to sit in
                a second card below this one, which read as a separate, lesser
                panel — Universal Images keeps everything in a single card and
                this now matches it.

                It is where the PDF comes in, with nothing in frame yet: the
                suite's Viewfinder box, empty (BRANDING.md → Boxes, D), all four
                corners muted and no outline, as on Universal Compress's and
                Universal Video's front doors. It keeps its white fill, which
                the drop circle is drawn for. */}
            <div className="u-box u-box--frame u-box--empty mt-7 rounded-lg bg-white p-5 text-left sm:p-6">
              {/* Open existing — primary action, wearing the suite's shared
                  drop circle (`DropRing` + `useFileDrop` from @unisim/sdk)
                  rather than a copy, so it is the same front door Universal
                  Compress and the Converter's All tab open on. It replaced a
                  dashed rectangle: one look for "drop a file here" across the
                  suite. Always `idle` — nothing runs on this page, and a busy
                  chase on an empty page reads as "still loading".

                  The drag handlers used to stop the event so App.tsx's own
                  `window` listener would not put the same file through
                  `loadFile` twice. That listener is gone — this zone is
                  `pageWide` now, and the hook recognises its own zones by the
                  `data-unisim-dropzone` marker it spreads on, so a drop that
                  lands here is never picked up a second time. */}
              <div className="flex flex-col items-center">
                <div
                  {...drop.dropzoneProps}
                  className={`relative w-full max-w-[260px] cursor-pointer rounded-full transition-transform focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-600 ${
                    over ? 'scale-[1.02]' : ''
                  }`}
                >
                  <DropRing size="100%" over={over} motion="idle" watermark={<DropRingWatermark />}>
                    <svg
                      viewBox="0 0 24 24"
                      className={`mb-1 h-9 w-9 ${over ? 'text-orange-500' : 'text-slate-400'}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      {/* A page with its corner turned — the thing you drop,
                          not an upload tray. Nothing is uploaded. */}
                      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                      <path d="M14 3v5h5" />
                      <path d="M9 13h6" />
                      <path d="M9 17h4" />
                    </svg>
                    <span className="text-[15px] font-bold text-slate-900">
                      {converting ? t('app.landing_converting') : over ? t('app.drop_title') : t('app.landing_drop_here')}
                    </span>
                    {/* Word and OpenDocument files are converted here rather
                        than turned away, so the circle has to say so — nobody
                        drops a .docx on a thing labelled "PDF" to find out. */}
                    <span className="mt-1 text-[11px] text-slate-400">
                      {t(touch ? 'app.landing_tap_to_browse' : 'app.landing_click_to_browse', { types: '.pdf, .docx, .odt' })}
                    </span>
                  </DropRing>
                </div>
                <input {...drop.inputProps} className="hidden" />
              </div>

              {/* Two buttons on one row: the example (or, once there is
                  history, Recent files) and More tools. The example slot is
                  the same place either way — a first-time visitor has nothing
                  to be recent, and someone with history rarely wants the sample
                  again, so it moves inside the list. */}
              <div className="mt-5 flex items-stretch gap-2.5">
                <div className="flex-1 min-w-0">
                  {hasRecents ? (
                    <button
                      type="button"
                      onClick={() => setRecentsOpen((o) => !o)}
                      aria-expanded={recentsOpen}
                      aria-controls="pdf-recent-files"
                      className={PILL_COBALT}
                    >
                      {t('app.recent_files')}
                      <svg
                        viewBox="0 0 24 24"
                        className={`w-4 h-4 transition-transform ${recentsOpen ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                  ) : (
                    exampleButton
                  )}
                </div>

                <button
                  type="button"
                  // No scroll of our own: `aria-expanded` + `aria-controls` below
                  // are what the SDK's reveal-on-expand keys on, and it brings the
                  // options into view itself. A local `scrollIntoView` here scrolled
                  // twice, and its `block: 'end'` pushed this button off the top of
                  // a phone.
                  onClick={() => setAdvancedOpen(o => !o)}
                  aria-expanded={advancedOpen}
                  aria-controls="pdf-advanced-options"
                  aria-label={advancedOpen ? t('app.landing_hide_advanced') : t('app.landing_show_advanced')}
                  title={t('app.landing_advanced_title')}
                  className={`shrink-0 min-h-[46px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 rounded-xl border bg-white text-sm sm:text-[15px] font-semibold text-slate-800 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt focus-visible:ring-offset-2 ${
                    advancedOpen ? 'border-slate-400 bg-slate-50' : 'border-slate-300 hover:border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  {/* A visible word beside the chevron (James, 2026-10-09): a bare
                      chevron read as decoration, not as "there is more here". The
                      aria-label above contains the same words, so the accessible
                      name still matches what is on screen. */}
                  <span>{t('app.landing_more_tools')}</span>
                  {/* An SVG chevron, not the `⌄` character the old summary row
                      used: alone in a button it fell back to a font that draws it
                      as a plain "<". */}
                  <svg
                    viewBox="0 0 24 24"
                    className={`w-3.5 h-3.5 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              </div>

              {hasRecents && recentsOpen && (
                <div id="pdf-recent-files" className="mt-3">
                  <RecentFilesList className="" />
                  <div className="mt-3">{exampleButton}</div>
                </div>
              )}

              {/* Phone apps only (see `canScan`). Up here rather than in the
                  advanced options: on a phone, pointing the camera at a letter
                  is as everyday a way to start as opening a file. */}
              {canScan && (
                <button
                  type="button"
                  onClick={() => void scanDocument()}
                  disabled={scanning}
                  className={`${PILL} ${PILL_IDLE} mt-3 disabled:opacity-60 disabled:cursor-wait`}
                >
                  <span aria-hidden="true">📷</span>
                  {t('app.landing_scan')}
                </button>
              )}

              <input
                ref={compressInputRef}
                type="file"
                accept="application/pdf"
                multiple
                hidden
                onChange={onCompressFile}
              />
              {/* Out here, not inside "More tools": the row of jobs under the
                  hero opens these pickers too, whether that fold is open or not. */}
              <input ref={ocrInputRef} type="file" accept="application/pdf" hidden onChange={onOcrFile} />
              <input ref={redactInputRef} type="file" accept="application/pdf" hidden onChange={onRedactFile} />

              {advancedOpen && (
              <div id="pdf-advanced-options">

                {/* Compress, first of the tools (it was its own pill under
                    the example until 2026-10-12). Pick one file for the single
                    result, several for the batch — the file picker is
                    `multiple`, and `runCompress` branches on the count.

                    `data-unisim-dropzone` says out loud what this already is: a
                    drop target with its own meaning, sitting on a page whose
                    circle is page-wide. It is how the hook recognises a drop
                    another target has claimed.

                    It is belt-and-braces TODAY — measured, not assumed: strip
                    the marker at runtime and a file dropped here still
                    compresses, because `onDrop` below stops the event and
                    React's synthetic stopPropagation reaches the native event
                    before it gets past the root container to the hook's
                    `window` listener. The marker is what keeps that true if
                    the stopPropagation is ever tidied away as redundant —
                    which, on its own, it would then not be. */}
                <button
                  type="button"
                  data-unisim-dropzone=""
                  onClick={() => compressInputRef.current?.click()}
                  disabled={compressing}
                  onDragEnter={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setDragOverCompress(true)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!dragOverCompress) setDragOverCompress(true)
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation()
                    setDragOverCompress(false)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setDragOverCompress(false)
                    const files = e.dataTransfer.files
                    if (files && files.length > 0) runCompress(files)
                  }}
                  className={[
                    PILL,
                    'mt-3 disabled:opacity-60 disabled:cursor-wait',
                    // Dashed + amber while a file is over it: this pill is a
                    // drop target as well as a button and nothing else in the
                    // list is.
                    dragOverCompress
                      ? 'border-amber-500 border-dashed bg-amber-50 text-amber-900'
                      : PILL_IDLE
                  ].join(' ')}
                >
                  <span aria-hidden="true">⬇</span>
                  {compressing
                    ? compressProgress || t('app.landing_compressing')
                    : dragOverCompress
                      ? t('app.landing_drop_to_compress')
                      : t('app.landing_compress')}
                </button>

                {/* The other tools wear the same pill as the two above, so
                    expanding this doesn't drop a stack of chunky cards into a
                    box of slim buttons. Each label carries its old subtitle
                    after an em dash — "what it is — what it does" — which is
                    the shape Images uses on its Convert pill. */}
                <button
                  type="button"
                  onClick={() => setMergeOpen(true)}
                  className={`${PILL} ${PILL_IDLE} mt-3`}
                >
                  <span aria-hidden="true">⧉</span>
                  {t('app.landing_merge')}
                </button>

                <button
                  type="button"
                  onClick={() => setConvertMode('pdf-to-images')}
                  className={`${PILL} ${PILL_IDLE} mt-3`}
                >
                  <span aria-hidden="true">⇄</span>
                  {t('app.landing_convert')}
                </button>

                {/* Make searchable (OCR) — scanned/image-only PDF → text layer */}
                <button
                  type="button"
                  onClick={() => ocrInputRef.current?.click()}
                  className={`${PILL} ${PILL_IDLE} mt-3`}
                >
                  <span aria-hidden="true">🔎</span>
                  {t('app.landing_ocr')}
                </button>

                {/* Photo to PDF — the browser's road to a scan: pick a photo of
                    a page, line up its corners, and it is straightened into a
                    page here. Advanced, because most people never need it; the
                    phone apps have the camera scanner above as well. */}
                <button
                  type="button"
                  onClick={() => setScanJob({ source: 'photo' })}
                  className={`${PILL} ${PILL_IDLE} mt-3`}
                >
                  <span aria-hidden="true">📷</span>
                  {t('app.landing_photo_scan')}
                </button>

                {/* Redact — the one entry here that opens the editor rather
                    than running a job, so it says what it will do to the
                    document ("unreadable to humans and machines") rather than
                    naming a tool. The PDF opens with the redact tool armed. */}
                <button
                  type="button"
                  onClick={() => redactInputRef.current?.click()}
                  className={`${PILL} ${PILL_IDLE} mt-3`}
                >
                  <RedactIcon size={16} className="shrink-0" />
                  {t('app.landing_redact')}
                </button>

                <button
                  type="button"
                  onClick={() => setTransformOpen(true)}
                  className={`${PILL} ${PILL_IDLE} mt-3`}
                >
                  <span aria-hidden="true">✎</span>
                  {t('app.landing_transform')}
                </button>
              </div>
              )}

              {/* OS-integration switches, apart from the document tools:
                  things that change how this MACHINE treats PDFs rather than
                  what happens to one file. Desktop-only in practice — both
                  pills render nothing in the browser — so the whole section
                  hides where it would be empty. The title names the OS
                  ("[Windows] System options") because every switch inside is
                  a promise about this machine, not about the app. */}
              {(defaultApp.available || previewPane.available) && (() => {
                const os =
                  defaultApp.platform === 'win32' || previewPane.available
                    ? 'Windows'
                    : defaultApp.platform === 'darwin'
                      ? 'macOS'
                      : defaultApp.platform === 'linux'
                        ? 'Linux'
                        : null
                // No onToggle scroll on the fold below any more: @unisim/sdk
                // >= 0.139.0 scrolls an opening fold into view for every
                // product, and it does it better than the `block: 'end'` this
                // used to do — that aligned the BOTTOM to the bottom, which
                // shoves the summary you just clicked off the top of a phone.
                return (
                <details className="group mt-3">
                  <summary className="flex items-center gap-2 cursor-pointer select-none list-none px-1 py-1 text-xs uppercase tracking-wide font-medium text-slate-500 hover:text-slate-700 transition-colors">
                    <span>{os ? t('app.landing_system_options_os', { os }) : t('app.landing_system_options')}</span>
                    <span
                      className="ml-auto text-base text-slate-400 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    >
                      ⌄
                    </span>
                  </summary>

                  {/* Desktop only, and only while it isn't already the
                      default. */}
                  <DefaultAppPill offer={defaultApp} className={`${PILL} ${PILL_IDLE} mt-3`} />

                  {/* Windows only, and only where the preview handler shipped
                      with the app. Not a proactive offer: it costs an
                      administrator prompt, so it waits to be looked for. */}
                  <PreviewPanePill offer={previewPane} className={`${PILL} ${PILL_IDLE} mt-3`} />
                </details>
                )
              })()}

            </div>

            {/* Under the card, outside the box: the page's privacy promise,
                in James's words (2026-10-12), with the "?" at its end that
                opens what the card's tick list used to say (FreeListPopover).

                Our own line rather than the SDK's <PrivacyNote>: that one can
                be closed, and closing it hides it in EVERY Universal app — so
                for anyone who had, the "?" sat on its own with nothing before
                it. This one always shows. "Unless you decide otherwise" is what
                keeps it true: backup and send-to-sign do send a file, and only
                when you choose to. */}
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-100 py-3 pl-3.5 pr-3">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0 self-start mt-px text-cobalt"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3 5 6v5.5c0 4.3 2.9 8.2 7 9.5 4.1-1.3 7-5.2 7-9.5V6z" />
                <path d="m9.2 11.8 2 2 3.6-3.9" />
              </svg>
              <p className="flex-1 min-w-0 text-[13px] leading-snug text-slate-600">
                <span className="font-semibold text-slate-900">{t('app.landing_privacy_head')}</span>{' '}
                {t('app.landing_privacy_body')}
              </p>
              <FreeListPopover className="shrink-0" />
            </div>

          </div>

        </div>

        {/* ⚠️ Outside the grid, not inside it: as a third child of a
            two-column grid this became a grid ITEM and landed in the left
            column above the headline. Under the whole hero, never above it —
            the browser is the product, and nothing here should imply this
            page is the lesser version. */}
        <JobRow cards={jobCards} busy={jobBusy ?? (opening ? 'example' : scanning ? 'scan' : compressing ? 'compress' : null)} />

        <DownloadRow />
      </div>

      <Suspense fallback={null}>
      {compressJob && (
        <CompressResultModal
          sourceBytes={compressJob.sourceBytes}
          fileName={compressJob.fileName}
          initialResult={compressJob.result}
          onClose={() => setCompressJob(null)}
          discardLabel={t('app.discard')}
        />
      )}

      {batchJob && (
        <BatchCompressModal
          files={batchJob.files}
          initialResults={batchJob.results}
          initialQuality={DEFAULT_COMPRESS_QUALITY}
          onClose={() => setBatchJob(null)}
        />
      )}

      <TransformPanel open={transformOpen} onClose={() => setTransformOpen(false)} />

      {mergeOpen && <MergeDialog onClose={() => setMergeOpen(false)} />}

      {convertMode && (
        <ConvertDialog initialMode={convertMode} onClose={() => setConvertMode(null)} />
      )}

      {ocrJob && (
        <OcrModal
          sourceBytes={ocrJob.bytes}
          fileName={ocrJob.name}
          onClose={() => setOcrJob(null)}
          onOpen={(file) => {
            loadFile(file).catch((err) => {
              console.error(err)
              notice(t('app.failed_to_load_searchable'))
            })
          }}
        />
      )}

      {scanJob && (
        <ScanDialog source={scanJob.source} initialPages={scanJob.pages} onClose={() => setScanJob(null)} />
      )}
      </Suspense>

      {/* The other half of `pageWide` — the circle lights up wherever the drag
          is, and this says why, in the margin where the pointer actually is. */}
      <DropAnywhere
        show={showDropHint}
        title={t('app.drop_title')}
        hint={t('app.landing_drop_hint')}
        icon={<span aria-hidden="true">📄</span>}
      />
    </div>
  )
}
