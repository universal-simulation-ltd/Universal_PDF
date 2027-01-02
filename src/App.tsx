import { lazy, Suspense, useEffect, useState } from 'react'
import {
  ToolbarDesktopTools,
  ToolbarMobile,
  useToolbarKeyboardShortcuts
} from './components/Toolbar/Toolbar'
import PdfViewer from './components/Viewer/PdfViewer'
import PageNavigator from './components/Viewer/PageNavigator'
import PlacementHint from './components/Viewer/PlacementHint'
import SignaturePad from './components/Signature/SignaturePad'
import MainSignatureSync from './components/Signature/MainSignatureSync'
import SignatureImport from './components/Signature/SignatureImport'
import LandingPage from './components/Landing/LandingPage'
import ProductLogo from './components/Header/ProductLogo'
import DesktopTitleBar from './components/Header/DesktopTitleBar'
import ToolbarUserProfile from './components/Header/ToolbarUserProfile'
import FileMenu from './components/Toolbar/FileMenu'
import HostedStoreDialog from './components/HostedStoreDialog'
import SignatureDefaultViewRows from './components/Signature/SignatureDefaultViewRows'
import SignatureVaultRow from './components/Signature/SignatureVaultRow'
import MobileWelcomeToast from './components/Onboarding/MobileWelcomeToast'
import UnsavedChangesDialog from './components/Exit/UnsavedChangesDialog'
import LockedFilePrompt from './components/Lock/LockedFilePrompt'
import { UniversalAppsNavBar, UniversalBar, ChangelogMenu, DropAnywhere, useFileDrop, UpdateNotice, useReceivedFiles, useUserPrefs } from '@unisim/sdk'
import { ABOUT_APP } from './lib/aboutApp'
import { clearDismissedPrompts } from './lib/resetDefaults'
import { openReceivedFiles } from './lib/receivedFiles'

// What this copy of the app is, for the changelog panel's footer and the
// landing footer. Support's first question is "which build are you on?", and
// the changelog's own version chip cannot answer it — that one is the live
// feed's latest release, identical on every install however old.
//
// The platform is half the answer: the same bundle is the website, the
// installed desktop app and the phone PWA, and they update on entirely
// different schedules.
const APP_BUILD_LABEL = (() => {
  const version = `Universal PDF ${__APP_VERSION__}`
  if (typeof window === 'undefined') return version
  const desktop = !!window.desktop
  const ua = navigator.userAgent
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X|Macintosh/i.test(ua)
      ? 'macOS'
      : /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad/i.test(ua)
          ? 'iOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : ''
  return `${version} · ${[os, desktop ? 'desktop' : 'web'].filter(Boolean).join(' ')}`
})()

// <html lang> follows the suite language — see <I18nRoot> in src/i18n.
import { usePdfStore } from './stores/pdfStore'
import { useSignatureStore } from './stores/signatureStore'
import { useAnnotationStore } from './stores/annotationStore'
import { useFormStore } from './stores/formStore'
import { useTabStore, anyDocumentAmended, exitEveryDocument, openFiles, openHandedOver } from './stores/tabStore'
import { onSavedStateChanged } from './lib/unsavedChanges'
import { CONTAINER } from './lib/layout'
import { isConvertibleName } from './lib/officeFiles'
import DocumentTabs from './components/Tabs/DocumentTabs'
import { isNativeShell, setStatusBarOverDarkChrome, subscribeNativeOpenPdf } from './lib/nativeOpen'
import { accountsOff } from './lib/accounts'
import { onDeviceOwner } from './lib/deviceOwner'
import { installExternalLinkHandler } from './lib/externalLinks'
import { getT, useT } from './i18n'
import { notice } from './lib/notice'
import { KNOWLEDGE_BASE } from './knowledge'
import PageScrollPreference from './components/Viewer/PageScrollPreference'
import ToolBehaviourRows from './components/Viewer/ToolBehaviourRows'
import { useToolPrefs } from './stores/toolPrefsStore'
import { phoneScreens } from './native/shell'
import { useThemeStore } from './stores/themeStore'
import { usePageNumberSync } from './components/PageNumbers/usePageNumberSync'

const REPO_URL = 'https://github.com/universal-simulation-ltd/Universal_PDF'

// A name ending in s takes the apostrophe alone: "James’ PDFs", not
// "James’s PDFs" (James, 2026-11-03, suite-wide). Only English says "’s",
// so the other languages' titles pass through untouched.
const whose = (title: string, name: string) => (/s$/i.test(name.trim()) ? title.replace(`${name}’s`, `${name}’`) : title)

// A document the OS handed over — the desktop's double-click / "Open with", an
// installed PWA's launchQueue, the iOS/Android share sheet — goes through the
// same front door as a drop on the landing page (`openHandedOver` / `openFiles`
// in stores/tabStore.ts). A PDF passes straight through; a Word or OpenDocument
// file is converted on this device first and opens with its notice; a
// .doc/.rtf/.pages gets the "save it as .docx" advice.
//
// ⚠️ These paths used to call `loadFile` directly, so a .docx opened from
// Finder or Explorer went to pdf.js as though it were a PDF and came back as
// "Failed to load PDF" — while the same file dropped on the window converted.

// ⚠️ Loaded the first time each is opened, not at start-up. These are the
// app's occasional tools — the QR designer alone brings @unisim/qr with it —
// and every one of them was parsed before the first page could paint. Once
// opened, each STAYS mounted (`useOpenedOnce`), exactly as it always was, so
// anything a dialog keeps while closed (the QR text being designed, say) is
// still there the second time.
const StampPicker = lazy(() => import('./components/Signature/StampPicker'))
const LivePreview = lazy(() => import('./components/Preview/LivePreview'))
const PresentMode = lazy(() => import('./components/Present/PresentMode'))
const SendToSignDialog = lazy(() => import('./components/SendToSignDialog'))
const SendForSignatureDialog = lazy(() => import('./components/Signature/SendForSignatureDialog'))
const AdvancedExportDialog = lazy(() => import('./components/Export/AdvancedExportDialog'))
const MetadataDialog = lazy(() => import('./components/Metadata/MetadataDialog'))
const PageNumbersDialog = lazy(() => import('./components/PageNumbers/PageNumbersDialog'))
const WordExportDialog = lazy(() => import('./components/Word/WordExportDialog'))
const CompareDialog = lazy(() => import('./components/Compare/CompareDialog'))
// These three carry pdf-lib (OCR's text layer, merge, conversion): lazy so it
// stays out of the start-up bundle. Each is mounted only while open.
const OcrModal = lazy(() => import('./components/Ocr/OcrModal'))
const MergeDialog = lazy(() => import('./components/Convert/MergeDialog'))
const ConvertDialog = lazy(() => import('./components/Convert/ConvertDialog'))
// Phone app only: Shortcuts / share-sheet actions (lib/appActions.ts).
const ShortcutRunner = lazy(() => import('./components/Shortcuts/ShortcutRunner'))
const QrDialog = lazy(() => import('./components/Qr/QrDialog'))
// The phone app's own screens (src/native/, James 2026-10-16). Lazy, so the
// website and the desktop app never download them.
const NativeApp = lazy(() => import('./native/NativeApp'))

/** True from the first time `open` is, for good. */
function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  return opened || open
}

export default function App() {
  const t = useT()
  // Decided once: whether this copy runs the phone screens never changes.
  const [native] = useState(phoneScreens)
  // The landing navbar's "Reset to defaults" (foot of Tune this app) — the
  // same reset the open-document bar's ToolbarUserProfile offers; see there.
  const { reset: resetPrefs } = useUserPrefs()
  // Light / Dark / Match my device, resolved: what the chrome is painted in.
  // The choice itself is the SDK's App preferences (`themeStore` on the bars).
  const theme = useThemeStore((s) => s.effective)
  const loadFile = usePdfStore((s) => s.loadFile)
  const doc = usePdfStore((s) => s.doc)
  const loading = usePdfStore((s) => s.loading)
  // See `firstPaint` in the store: the placeholder stays up over the empty page
  // frames until page 1 has drawn (or the store's grace period gives up), so a
  // document opened from the OS goes loading → document rather than
  // loading → outlines → document.
  const firstPaint = usePdfStore((s) => s.firstPaint)
  const refreshRecents = usePdfStore((s) => s.refreshRecents)
  const loadFromCurrentUrl = usePdfStore((s) => s.loadFromCurrentUrl)

  const ocrOpen = usePdfStore((s) => s.ocrOpen)
  const setOcrOpen = usePdfStore((s) => s.setOcrOpen)
  const mergeOpen = usePdfStore((s) => s.mergeOpen)
  const setMergeOpen = usePdfStore((s) => s.setMergeOpen)
  const convertOpen = usePdfStore((s) => s.convertOpen)
  const setConvertOpen = usePdfStore((s) => s.setConvertOpen)
  const advancedExportOpen = usePdfStore((s) => s.advancedExportOpen)
  const setAdvancedExportOpen = usePdfStore((s) => s.setAdvancedExportOpen)
  const advancedExportMounted = useOpenedOnce(advancedExportOpen)
  const metadataOpen = usePdfStore((s) => s.metadataOpen)
  const previewMounted = useOpenedOnce(usePdfStore((s) => s.previewOpen))
  const presentMounted = useOpenedOnce(usePdfStore((s) => s.presentOpen))
  const sendToSignMounted = useOpenedOnce(usePdfStore((s) => s.sendToSignOpen))
  const sendForSignatureMounted = useOpenedOnce(usePdfStore((s) => s.sendForSignatureOpen))
  const qrMounted = useOpenedOnce(usePdfStore((s) => s.qrOpen))
  const setMetadataOpen = usePdfStore((s) => s.setMetadataOpen)
  const pageNumbersOpen = usePdfStore((s) => s.pageNumbersOpen)
  const setPageNumbersOpen = usePdfStore((s) => s.setPageNumbersOpen)
  const wordExportOpen = usePdfStore((s) => s.wordExportOpen)
  const setWordExportOpen = usePdfStore((s) => s.setWordExportOpen)
  usePageNumberSync()
  const compareOpen = usePdfStore((s) => s.compareOpen)
  const setCompareOpen = usePdfStore((s) => s.setCompareOpen)
  const sourceBytes = usePdfStore((s) => s.sourceBytes)
  const fileName = usePdfStore((s) => s.fileName)
  const importNotice = usePdfStore((s) => s.importNotice)
  const dismissImportNotice = usePdfStore((s) => s.dismissImportNotice)

  // Two or more documents in this window. A lone document has no tab strip —
  // see stores/tabStore.ts.
  const hasTabs = useTabStore((s) => s.tabs.length > 1)

  // The currently-open document as a File, for the Advanced-menu dialogs that
  // start from it (Merge with another PDF, Convert into images). A fresh copy of
  // sourceBytes each time — pdf-lib / pdf.js detach the ArrayBuffer they consume.
  const currentDocFile =
    sourceBytes && fileName ? new File([sourceBytes.slice(0)], fileName, { type: 'application/pdf' }) : null

  const stampPickerOpen = useSignatureStore((s) => s.stampPickerOpen)

  // Electron adds `?launching=1` when the app was started by the OS handing it
  // a PDF (double-click / "Open with"). The file itself cannot arrive until the
  // bundle has loaded, so without this the first paint is the landing page —
  // which then vanishes. The user picked a document; show them a document
  // opening, not the front door on the way past.
  //
  // On iOS and Android there is no such flag to pass — the OS hands the file to
  // the native side, which can only be asked for it asynchronously — so a
  // native shell holds the loading state on every launch and releases it a
  // bridge round-trip later. A few milliseconds of "Loading PDF…" on an
  // ordinary launch is a better trade than the landing page appearing and
  // vanishing on a launch that did carry a document.
  const [launching, setLaunching] = useState(
    () => new URLSearchParams(window.location.search).has('launching') || isNativeShell()
  )

  // While the launch file is in flight the app is heading for the document
  // view, so it wears that view's chrome. Half the flash was the landing page's
  // navbar and footer, not just its body.
  // With tabs, a tab asking for its password has no document yet either —
  // and it is still a tab, not the front door.
  const showLanding = !doc && !launching && !hasTabs

  useToolbarKeyboardShortcuts(!!doc)

  useEffect(() => {
    refreshRecents()
    // If we landed on /#abc12345, try to reopen that PDF straight from
    // IndexedDB so a refresh restores the editor state.
    loadFromCurrentUrl().catch(() => {})
    function onHashChange() {
      loadFromCurrentUrl().catch(() => {})
    }
    window.addEventListener('hashchange', onHashChange)
    // Each account sees its own recent files.
    const off = onDeviceOwner(() => void refreshRecents())
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      off()
    }
  }, [refreshRecents, loadFromCurrentUrl])

  // Desktop (Electron) only — PDFs opened via the OS ("Open with → Universal
  // PDF" / double-click) arrive from the main process as bytes. Load them
  // straight away so the app opens onto the document, not the landing page.
  useEffect(() => {
    const desktop = window.desktop
    if (!desktop) return
    const offOpen = desktop.onOpenPdf(({ name, bytes }) => {
      // Untyped when the name says Word/OpenDocument (or .doc/.rtf/.pages), so
      // `toViewablePdf` judges it by that name and converts it. Anything else
      // keeps the PDF type it has always been given, so a PDF saved without
      // `.pdf` on its name still opens.
      //
      // Several opened together arrive one message each; the first goes on
      // screen and the rest join it as tabs. The main process decides which
      // window each file goes to — see electron/main.cjs.
      const type = isConvertibleName(name) ? '' : 'application/pdf'
      openHandedOver(new File([bytes], name, { type }))
        // Cleared only once the load (and any conversion) has settled, so the
        // launch placeholder covers a LibreOffice run too. Dropping it the moment the
        // bytes arrive would hand one frame back to the landing page before
        // the store's own `loading` picks up — the same flash, one step later.
        .finally(() => setLaunching(false))
    })
    const offNone = desktop.onNoPdf(({ unreadable }) => {
      setLaunching(false)
      if (unreadable) notice(getT()('app.could_not_open', { name: unreadable }))
    })
    return () => {
      offOpen()
      offNone()
    }
  }, [loadFile])

  // Web only — an INSTALLED PWA registered as a `.pdf` handler (Chromium
  // desktop) is handed the file on `launchQueue`, the browser's equivalent of
  // the IPC message above. The manifest's `file_handlers.action` carries the
  // same `?launching=1`, so this path holds the loading state from the first
  // paint too.
  //
  // ⚠️ `isNativeShell()` is the guard, NOT `window.launchQueue`. Android's
  // WebView has no launchQueue, so this effect used to fall straight into the
  // `!queue` branch below and `setLaunching(false)` on mount — clearing, one
  // tick after the first paint, the very hold `isNativeShell()` had just put
  // up. The landing page then showed on EVERY native launch, including one
  // carrying a document, which is the "it only opened the front page" half of
  // the WhatsApp report. On native the effect below owns the placeholder.
  useEffect(() => {
    if (window.desktop || isNativeShell()) return
    const queue = window.launchQueue
    if (!queue) {
      // No file handling here at all, so a `?launching=1` that reached this
      // page (a bookmark, a shared link) must not strand it on the placeholder.
      setLaunching(false)
      return
    }
    queue.setConsumer((params) => {
      // Several PDFs opened together ("Open with" on a multi-selection) arrive
      // in ONE launch — the first on screen, the rest as tabs behind it.
      const handles = params.files ?? []
      if (handles.length === 0) {
        setLaunching(false)
        return
      }
      Promise.all(handles.map((h) => h.getFile()))
        .then((files) => openFiles(files))
        .catch((err) => {
          console.error(err)
          notice(getT()('app.failed_to_load_pdf'))
        })
        .finally(() => setLaunching(false))
    })
  }, [loadFile])

  // "Open in Universal PDF" from another Universal App (Universal Invoices'
  // Sign window, 2026-11-03): it opens `/pdf/?receive` in a new tab, waits for
  // this tab to say it is ready, then posts the PDF. Only a page of this same
  // site that opened this tab is listened to — a stranger cannot push a file in.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('receive') || !window.opener) return
    const trusted = (origin: string) => origin === window.location.origin || import.meta.env.DEV
    const onMessage = (e: MessageEvent) => {
      const m = e.data as { type?: string; name?: string; mime?: string; bytes?: ArrayBuffer } | null
      if (e.source !== window.opener || !trusted(e.origin) || m?.type !== 'unisim-open/file' || !(m.bytes instanceof ArrayBuffer)) return
      window.removeEventListener('message', onMessage)
      void openFiles([new File([m.bytes], m.name || 'document.pdf', { type: m.mime || 'application/pdf' })])
    }
    window.addEventListener('message', onMessage)
    ;(window.opener as Window).postMessage({ type: 'unisim-open/ready' }, import.meta.env.DEV ? '*' : window.location.origin)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // The same for every other Universal web app, through the SDK: the file waits
  // in this browser's storage, and the address carries only a one-use id that
  // the SDK takes out before `loadFromCurrentUrl` could read it as a recent.
  useReceivedFiles('pdf', ({ files }) => void openReceivedFiles(files), !launching)

  // ⚠️ Native only, and it must be installed for the WHOLE session rather than
  // by the components that own the links: nearly every external link in the app
  // belongs to an `@unisim/sdk` dialog or to a PDF's own link annotations. See
  // `lib/externalLinks.ts` for why leaving the app at all is the bug.
  useEffect(() => installExternalLinkHandler(), [])

  // Phone app: "Lock saved signatures" locks again whenever the app leaves the
  // screen (lib/signatureLock.ts).
  useEffect(() => {
    if (window.desktop || !isNativeShell()) return
    let off: (() => void) | null = null
    let cancelled = false
    void import('./lib/signatureLock').then(({ installSignatureAutoLock }) =>
      installSignatureAutoLock().then((u) => {
        if (cancelled) u()
        else off = u
      })
    )
    return () => {
      cancelled = true
      off?.()
    }
  }, [])

  // iOS / Android — a PDF opened through the share sheet or the chooser. Same
  // shape as the two paths above: a file turns up, or word that none is coming.
  useEffect(() => {
    if (window.desktop || !isNativeShell()) return
    let unsubscribe: (() => void) | null = null
    let cancelled = false
    void subscribeNativeOpenPdf(
      (file) => {
        // `openFiles`, not `openHandedOver`: a phone has no second window to
        // send an independent document to, so one shared while another is
        // open comes to the front in a tab of its own — the one behind it
        // is kept, where it used to be replaced without a word.
        openFiles([file]).finally(() => setLaunching(false))
      },
      () => setLaunching(false)
    ).then((off) => {
      if (cancelled) off()
      else unsubscribe = off
    })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [loadFile])

  // ⚠️ Backstop for the browser and native paths. The PWA's consumer fires when
  // the browser has launch parameters and stays silent when it does not, so a
  // `?launching=1` opened by hand would otherwise wait on a file that is never
  // coming; on iOS/Android it catches a bridge that never answers. The desktop
  // needs no equivalent — its main process says so explicitly over `no-pdf`.
  useEffect(() => {
    if (!launching || window.desktop) return
    const timer = window.setTimeout(() => setLaunching(false), 3000)
    return () => window.clearTimeout(timer)
  }, [launching])

  // Keep the system clock/battery legible against whichever chrome is at the
  // top right now — dark strip with a document open, the SDK bar's white
  // surface on the landing page (dark too in the Dark theme). See
  // `setStatusBarOverDarkChrome`.
  // The phone screens set it themselves (NativeApp), per screen; this effect
  // runs after theirs, so it must stand down there or it wins every time.
  useEffect(() => {
    if (native) return
    void setStatusBarOverDarkChrome(!showLanding || theme === 'dark', theme)
  }, [showLanding, native, theme])

  // ── Leaving a document that has amendments ───────────────────────────────
  // Three ways out, one question. `requestExit` runs its action outright when
  // there is nothing unsaved, so these are guards rather than prompts.

  // Desktop (Electron): the main process holds the window's × until the
  // renderer has answered, and it can only do that if it knows there is
  // something to ask about. Push the answer on every change — including a save,
  // which changes it without touching either store (hence `onSavedStateChanged`).
  useEffect(() => {
    const bridge = window.desktop?.unsaved
    if (!bridge) return
    // Every tab, not just the one on screen: the × takes all of them with it.
    const push = () => bridge.set(anyDocumentAmended())
    push()
    const offs = [
      useAnnotationStore.subscribe(push),
      useFormStore.subscribe(push),
      usePdfStore.subscribe(push),
      useTabStore.subscribe(push),
      onSavedStateChanged(push),
      // The window is closing for real — main asks, the popup answers (once
      // for each amended tab, brought forward in turn), and `allowClose` is
      // what lets the close through the second time.
      bridge.onCloseRequest(() => exitEveryDocument('quit', () => bridge.allowClose()))
    ]
    return () => offs.forEach((off) => off())
  }, [])

  // Desktop: whether this window is showing anything. A PDF opened from the OS
  // later goes to a window sitting on the start screen if there is one, and to
  // a new window otherwise — and only this side knows which this one is.
  useEffect(() => {
    const report = window.desktop?.setDocumentOpen
    if (!report) return
    const push = () => {
      const s = usePdfStore.getState()
      report(!!s.doc || !!s.lockedFile || s.loading || launching || useTabStore.getState().tabs.length > 0)
    }
    push()
    const offs = [usePdfStore.subscribe(push), useTabStore.subscribe(push)]
    return () => offs.forEach((off) => off())
  }, [launching])

  // Web: a browser tab can only be stopped by `beforeunload`, and only with the
  // browser's own wording — no three-button popup exists for it.
  //
  // ⚠️ A REAL BROWSER ONLY. Everywhere else this can refuse a close and show
  // nothing for it, which is worse than not guarding at all.
  //
  // Electron does not show a dialog for `beforeunload`; it just silently
  // refuses to close the window, so this would cancel the close before the
  // popup above was ever asked for and the × would look broken.
  //
  // ⚠️ The two Capacitor shells behave the SAME WAY and were missed when that
  // was written. Checked in the plugin sources rather than assumed:
  // `BridgeWebChromeClient` (Android) implements `onJsAlert` and `onJsConfirm`
  // and no `onJsBeforeUnload`, and `WebViewDelegationHandler` (iOS) implements
  // the alert / confirm / text-input panels and no beforeunload panel either.
  // Neither can therefore ever put the question to the user. Nothing is lost by
  // standing down: a native app is not closed by unloading its document — the
  // OS tears the Activity or the view controller down — so the only unload
  // reachable in a shell is one the app did not ask for (a WebView reload after
  // the content process is jettisoned, say), and silently blocking THAT is the
  // failure mode, not the protection. In-app exits are covered by `requestExit`
  // above on every platform, which is where the real three-button popup lives.
  //
  // The SDK's account switcher asks the same question with an event of its own
  // (not a trusted one) before it reloads the page, and that is answered
  // everywhere.
  useEffect(() => {
    const installed = !!window.desktop || isNativeShell()
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (installed && e.isTrusted) return
      if (!anyDocumentAmended()) return
      e.preventDefault()
      // Chromium still wants the legacy assignment to raise the prompt.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  // Drop a PDF anywhere on the page and it opens — the SDK's `pageWide`, not the
  // hand-rolled `window` listener this used to be. That copy predated the hook
  // and carried the whole of its cost: a depth counter, a bubble-phase drop
  // handler, and a SECOND capture-phase one whose only job was to clear the
  // overlay after a zone stopped the event so one file was not loaded twice. All
  // three now live once, in `useFileDrop`, which skips any drop that landed
  // inside a `data-unisim-dropzone` instead of asking the zone to stop the event.
  //
  // This one covers the OPEN DOCUMENT only. The landing page runs its own
  // page-wide zone around the drop circle (see `Landing/LandingPage.tsx`), and
  // `disabled` here hands the page to it — the hook picks the last-mounted zone
  // that isn't disabled, and the landing page mounts inside this component.
  //
  // Merge and Convert take a file of their own while a document is open, so the
  // page belongs to the dialog rather than the viewer behind it.
  const dialogOwnsDrop = mergeOpen || convertOpen
  const pageDrop = useFileDrop({
    // A page-wide target takes whatever lands on it; `accept` only ever
    // filtered the picker, and there is no picker here — so `openFiles` does
    // the checking, converting a Word or OpenDocument file on the way through
    // and refusing anything else with a message worth reading.
    //
    // Every file dropped onto an open document gets a tab of its own beside
    // it. This used to REPLACE the document, behind the exit guard; nothing is
    // thrown away now, so there is nothing to ask.
    onFiles: (files) => {
      void openFiles(files)
    },
    multiple: true,
    clickToBrowse: false,
    pageWide: true,
    disabled: !doc || dialogOwnsDrop,
  })
  // ⚠️ `pageOver` goes true for any page drag whether or not this zone is
  // disabled — the hook lights every page-wide zone and only checks `disabled`
  // when deciding who TAKES the file. Promising a drop that will not be taken is
  // a lie, so the hint is gated on the same condition.
  const showDropHint = pageDrop.pageOver && !!doc && !dialogOwnsDrop

  // The phone app: its own screens, built for a phone (src/native/). Every
  // effect above still runs — the launch hold, the OS handing over a file,
  // the share sheet, the signature lock — only the layout is different.
  if (native) {
    return (
      <Suspense fallback={null}>
        <NativeApp launching={launching} />
      </Suspense>
    )
  }

  return (
    // ⚠️ pt-[env(safe-area-inset-top)] is for the native (Capacitor) builds, not
    // the web one. Capacitor runs the app in a FULL-SCREEN WKWebView / Android
    // WebView, so without it the top bar renders underneath the iOS status bar
    // and Dynamic Island — "Universal PDF" sitting on top of the clock, which is
    // exactly what the first simulator run showed. In a browser the inset is 0,
    // so this is a no-op on the web and on desktop.
    //
    // It lives here rather than in @unisim/sdk's UniversalAppsNavBar because
    // that bar is shared by every Universal App, and the padding belongs to
    // whichever of them is wrapped for a phone — currently only this one.
    <div className="flex flex-col h-full bg-slate-100 pdf-desk">
      {window.desktop && (
        <DesktopTitleBar overDocument={!showLanding} theme={theme} title={doc && !hasTabs ? fileName : null} />
      )}
      {/* ⚠️ THE NOTCH SPACER IS DARK ON PURPOSE, and the reason is the system
          clock rather than taste. Android and iOS draw the status bar's own
          clock/signal/battery glyphs over whatever the app paints up there,
          and nothing in this app chooses their colour — there is no
          @capacitor/status-bar here, so the icons are whatever the platform
          decided at install time, which on Android is WHITE. This strip used
          to be the shell's `bg-slate-100`, so a white clock sat on a near-white
          band and simply vanished (measured on a Nothing Phone, Android 16).

          slate-900 is not an arbitrary dark: it is exactly what sits directly
          under this strip whenever a document is open — the UniversalBar strip
          and the tools bar are both `bg-slate-900` — so the chrome now reads as
          one unbroken bar from the top of the screen. On the landing page the
          navbar below is white (BAR.light.surface), so there the strip reads as
          a deliberate status band instead. Either way the glyphs are legible,
          which is the thing that was broken.

          It is a flow child rather than padding on the shell because padding
          takes its parent's background and the parent has to stay light. */}
      <div
        aria-hidden="true"
        className="shrink-0 bg-slate-900"
        style={{ height: 'env(safe-area-inset-top)' }}
      />
      {!window.desktop && isNativeShell() && (
        <Suspense fallback={null}>
          <ShortcutRunner />
        </Suspense>
      )}
      {showLanding && (
        // ⚠️ `relative z-50` is load-bearing, and it is what spares this app the
        // z-index trap the rest of the suite hit on 2026-08-30. The SDK's
        // UniversalAppsNavBar sets an inline `zIndex: 1000` on itself, which no
        // Tailwind class can outrank — elsewhere that put the bar on top of
        // open dialogs. Here the wrapper confines it to a z-50 stacking
        // context, so the app's own `fixed … z-50` dialogs tie with the WRAPPER
        // and win on document order.
        //
        // Which means the tie is what protects the dialogs: every dialog must
        // keep rendering AFTER this block in App's tree (they all live at the
        // bottom of the return), and nothing that must sit above the bar may
        // drop below z-50. Measured at 390x844 against the built app: a probe
        // box at z-40 is painted over by the bar, z-50 and above are not.
        <div className="relative z-50" data-start-bar>
          <UniversalAppsNavBar
            product="pdf"
            productLogo={<ProductLogo />}
            suiteSwitcherIconSrc={`${import.meta.env.BASE_URL}unisim-icon.png`}
            contentClassName={CONTAINER}
            // About + Reset to defaults sit at the foot of Tune this app
            // (SDK 0.161.0) — the same pair ToolbarUserProfile passes.
            about={ABOUT_APP}
            // Tune this app ▸ Knowledge base (SDK 0.308.0): this app's own
            // articles, bundled from ./knowledge so they read offline.
            knowledgeBase={KNOWLEDGE_BASE}
            onResetDefaults={() => { clearDismissedPrompts(); useToolPrefs.getState().reset(); void resetPrefs() }}
            // Tune this app ▸ Colour scheme (Light / Dark / Match my device, or
            // follow Global Tuning). `theme` is the RESOLVED value the bar
            // paints with; `themeStore` is the choice.
            theme={theme}
            themeStore={useThemeStore}
            // Tune this app ▸ Page scrolling, then the double-tap defaults' rows
            // (SDK 0.170.0) — the same rows ToolbarUserProfile passes, so they
            // can be set before a document is opened. Reset to defaults clears
            // the double-tap defaults via the SDK.
            appPreferences={<><PageScrollPreference /><ToolBehaviourRows /><SignatureDefaultViewRows /><SignatureVaultRow /></>}
            // Signed in = personalised (James, 2026-10-26: "Bradley's PDFs"):
            // no avatar or greeting, the bar names the app for them, and the
            // account (email, the hub, Sign out) is in Tune this app (SDK
            // 0.206.0). PDF asks nobody to sign in; someone signed in to any
            // unisim.co.uk app is recognised through the shared cookie.
            accountInTune
            personalTitle={(name) => (name ? whose(t('app.personal_title', { name }), name) : t('app.personal_title_mine'))}
            // The SDK's "Delete my account" stays ON here (its default in a
            // native shell): this is the menu a phone opens first. It was
            // switched off to stop the row doubling — but the double was in
            // the toolbar's menu, so this one had none, and App Review could
            // not find it (5.1.1(v), 1.0.4, 2026-09-25). The toolbar's
            // <UserProfile /> is the one that turns the SDK row off now.
          />
          {/* The desktop app says when a newer version is out, with a Download
              button and a ✕ (James, 2026-12-22). Not on the website, where the
              same component invites a reload: off since 2026-08-27, and the PWA
              updates itself on the next natural reload. */}
          {window.desktop && <UpdateNotice style={{ margin: '12px 16px 0' }} />}
        </div>
      )}
      {/* The full navbar is landing-page only. While a doc is open we keep just
          the suite brand strip up top for cross-app visual continuity; profile
          + changelog move down into the dark tools bar below.

          The strip takes the colour of what it sits ON TOP OF, which here is
          the slate-900 tools bar — its gradient fades to transparent at both
          ends precisely so it can sit on either. On the shell's own bg-slate-100
          it read as a white sliver capping a black bar; on slate-900 the bar
          starts at the top of the window and the orange pulse is the only thing
          in it. The landing page keeps the light treatment, because what is
          under the bar there is a light page. */}
      {(doc || launching || hasTabs) && (
        <div className="bg-slate-900" data-document-bar>
          <UniversalBar />
        </div>
      )}
      {/* Several documents in this window: one tab each, above the tools that
          act on whichever is in front. See stores/tabStore.ts. */}
      {hasTabs && <DocumentTabs />}
      {doc && (
        <div className="bg-slate-900 text-white relative z-[45] overflow-x-auto" style={{ paddingRight: 'var(--doc-scrollbar-width, 0px)' }}>
          {/* No home button on this bar. Leaving an open document is
              Actions → File → Close PDF, in the profile pill at the far right —
              one control, one dropdown, matching the other Universal Apps. A
              second way out pinned to the far left (and a third inside the tool
              cluster on mobile) spent the bar's scarcest space on a control the
              menu already carries. Actions used to sit out here too, and moved
              into the same pill for the same reason. */}
          {/* ⚠️ This row spans the WINDOW, not the document. It used to be
              `mx-auto` + `min-w-max` capped at the document's width, which grew
              the row to fit the tools and then centred the overflow: the tools
              and Actions ended up shoulder to shoulder in the middle of the bar
              with empty black either side, and Actions hung past the document's
              right edge into the bargain. Aligning the two clusters to the
              PAGE's edges instead (a shrinkable gutter sized to the page margin)
              was tried next and is not what is wanted either — at a 75% zoom the
              page is only ~600px wide, so that still parks both clusters in the
              middle of a wide window.

              So: tools hard left, Actions hard right, one flexible gap between
              them. The bar is chrome for the window, and it now uses all of it.
              The page/zoom strip at the bottom of the viewer is the one that
              lines up with the document — that is deliberate, it carries
              document state (page count, name, zoom) rather than app controls. */}
          {/* ⚠️ Three columns with EXPLICIT `col-start-*`, not auto-placement.
              `ToolbarDesktopTools` is `hidden lg:flex`, and a `display:none`
              grid child is not placed at
              all — so on a phone auto-placement would slide whatever is left
              into column 1 and the layout would silently differ from the one you
              designed. Pinning each cell makes the two breakpoints the same
              structure with different cells filled.

              The outer columns are both `1fr`, which is what centres the tools:
              column 3's content (Actions, the profile pill and the
              changelog icon) sets its width, and the equal `1fr` on column 1
              mirrors that width as empty space. */}
          <div className="w-full grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2 min-h-[52px] px-3">
            {/* Brand mark, phones and tablets only. Below lg the whole tool
                cluster moves to the bottom bar, leaving this end of the row
                empty — so on a phone the app's own name was nowhere on screen
                while a document was open. On lg+ the tools own the middle column
                and this one is the empty counterweight, hence lg:hidden.

                ⚠️ Deliberately NOT a link or a button. The comment above is
                explicit that this bar has no home control: leaving a document
                is Actions → File → Close PDF, one way out, and a second one
                hiding behind the logo is exactly what was removed. It is a
                label.

                The mark's own tile is #0f172a, which is bg-slate-900 — so it
                disappears into the bar and what reads is the white page and
                the orange fold, not a square sitting on a square. */}
            <span className="col-start-1 justify-self-start lg:hidden flex items-center gap-2 pl-1 select-none">
              <ProductLogo />
              <span className="text-sm font-semibold tracking-tight whitespace-nowrap">
                Universal PDF
              </span>
            </span>

            {/* The tools themselves — centred in the window on lg+, and nothing
                at all below it (they move to the bottom bar). */}
            <div className="col-start-2 justify-self-center flex items-center gap-2 [&>*]:shrink-0">
              <ToolbarDesktopTools />
            </div>
            {/* Profile + changelog previously lived in the top navbar; with
                that bar gone while viewing, they carry the whole of the
                document's chrome and sit at the end of this row.

                ⚠️ They must stay IN THE FLOW. They were once a second copy,
                absolutely positioned against the bar's right edge, while the row
                itself was centred at the document's width — and the two collided
                whenever the window was about as wide as the document (~1280px, a
                maximised window on a 13" screen): the pinned cluster painted
                straight over Actions and over the open Actions menu. As a grid
                cell they cannot overlap anything, and the width they take is
                also what sizes the empty column that centres the tools. */}
            <div className="col-start-3 flex items-center gap-2 [&>*]:shrink-0">
              {/* Export used to lead this cell, anchored to the page's right
                  edge by a measured strip. It is in the tool cluster now (James,
                  2026-10-07), so the cell is just the profile and changelog,
                  pinned to the window's right.

                  ⚠️ This cell must stay STRETCHED (no `justify-self`) — it
                  spans the whole right-hand `1fr`, which is also what keeps the
                  tool cluster on the window's centre line. */}
              <div className="ml-auto flex items-center gap-2 [&>*]:shrink-0">
                  <ToolbarUserProfile actions={<FileMenu variant="rows" />} />
                  {/* The build this actually is, in the one panel that is
                      reachable with a document open. ⚠️ NOT the version chip in
                      the panel's header — that is the changelog FEED's latest
                      release, fetched live, and identical on every install
                      however old. */}
                  <ChangelogMenu
                    iconSrc={`${import.meta.env.BASE_URL}unisim-icon.png`}
                    productFilter="pdf"
                    appVersion={APP_BUILD_LABEL}
                    theme={theme}
                  />
              </div>
            </div>
          </div>
        </div>
      )}

      {doc && <ToolbarMobile />}
      {doc && <MobileWelcomeToast />}

      {/* Converted-from-Word notice. It sits in the flow above the viewer rather
          than floating over it: what it says changes how you should read the
          document, so it should not be something you dismiss by accident before
          reading, nor cover the first line of the page it is describing. */}
      {doc && importNotice && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900">
          <div className="mx-auto w-full max-w-5xl px-4 py-2 flex items-start gap-3 text-[13px]">
            <span aria-hidden="true">ℹ</span>
            <p className="flex-1">{importNotice}</p>
            <button
              type="button"
              onClick={dismissImportNotice}
              className="shrink-0 rounded px-2 py-0.5 hover:bg-amber-100 font-medium"
              aria-label={t('app.dismiss_notice_aria')}
            >
              {t('app.dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* When a PDF is open, isolate the viewer in its own stacking context so
          its positioned layers (Konva canvas, annotation/form overlays, the
          zoom menu) stay below the navbar — otherwise they bubble up to the
          root context and can paint over the navbar's open dropdowns. */}
      <main className={`flex-1 min-h-0 md:pb-0 relative ${doc ? 'pb-[calc(4rem_+_env(safe-area-inset-bottom))] z-0 isolate' : 'overflow-auto'}`}>
        {doc ? (
          /* ⚠️ PlacementHint is a sibling of the viewer, absolutely positioned
             against this `relative` <main> — so it floats at the top of the
             document area without being inside the viewer's own scroller (where
             it would scroll away from the state it is describing). */
          <>
            <PdfViewer />
            <PlacementHint />
          </>
        ) : loading || launching || hasTabs ? null : (
          <LandingPage />
        )}
        {/* ⚠️ AN OVERLAY OVER THE MOUNTED VIEWER, NOT A BRANCH INSTEAD OF IT —
            and that is the whole point. The store's `firstPaint` hold waits for
            page 1 to be PAINTED, and page 1 is painted by `PdfPage`, which only
            exists while `PdfViewer` is mounted. Rendering the placeholder
            *instead of* the viewer therefore made the hold unsatisfiable: the
            only thing that could ever release it was its own 1.2s deadline, and
            the viewer then mounted and drew its empty page frames afterwards —
            the exact stage the hold was added to hide, moved later rather than
            removed. Mounting the viewer underneath lets it rasterize behind the
            placeholder, so page 1 really has drawn (and, see `fittedDoc` in the
            viewer, drawn at its fit-to-screen zoom) by the time this lifts.
            Above every layer inside the viewer, including AnnotationLayer's own
            z-[100] dialogs, and bg-slate-100 because that is the shell colour
            this placeholder has always sat on. */}
        {(loading || launching || (doc && !firstPaint)) && (
          <div className="absolute inset-0 z-[120] bg-slate-100 pdf-desk flex items-center justify-center text-slate-500">
            {t('app.loading_pdf')}
          </div>
        )}
      </main>

      {showLanding && !loading && (
        <footer className="mt-auto border-t border-slate-200 bg-white">
          <div className={`${CONTAINER} py-4 flex flex-row items-center gap-3 sm:gap-4 text-xs text-slate-500`}>
            <div className="flex items-center gap-2">
              <span>
                {t.rich('app.footer_with_love', {
                  heart: (
                    <>
                      <span aria-hidden="true" className="text-orange-600">&hearts;</span>
                      <span className="sr-only">{t('app.footer_love_sr')}</span>
                    </>
                  ),
                  link: (
                    <a href="https://www.unisim.co.uk" target="_blank" rel="noreferrer" className="text-slate-700 hover:text-orange-700 underline-offset-2 hover:underline">
                      UNISIM.co.uk
                    </a>
                  )
                })}
              </span>
              {/* The build you are actually running. The changelog cannot tell
                  you this: the SDK fetches it live from changelog.unisim.co.uk,
                  so a desktop app three versions behind still lists today's
                  entries. Diagnosing a stale install otherwise means Windows
                  Settings or the exe's properties — see how long it took to
                  establish which build was installed on 2026-08-27. */}
              <span className="text-slate-500 tabular-nums" title={APP_BUILD_LABEL}>
                v{__APP_VERSION__}
              </span>
            </div>
            <div className="ml-auto flex items-center gap-3">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                aria-label={t('app.github_aria')}
                title={t('app.github_title')}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 transition-colors"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="w-5 h-5"
                  aria-hidden="true"
                >
                  <path d="M12 .5C5.65.5.5 5.65.5 12.02c0 5.09 3.29 9.4 7.86 10.92.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.95.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.18 1.82 1.18 3.08 0 4.42-2.69 5.39-5.26 5.68.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.21.66.79.55 4.57-1.52 7.86-5.83 7.86-10.92C23.5 5.65 18.35.5 12 .5z" />
                </svg>
                <span className="hidden sm:inline">GitHub</span>
              </a>
            </div>
          </div>
        </footer>
      )}

      {/* The suite's shared page-wide hint, replacing a per-app overlay. Same
          sentence, same orange, but now identical to the one Compress, Video and
          Signatures show — and it steps aside on its own over a drop zone, which
          the old copy could not do. */}
      <DropAnywhere
        show={showDropHint}
        title={t('app.drop_title')}
        hint={t('app.drop_hint')}
        icon={<span aria-hidden="true">📄</span>}
      />


      <PageNavigator />
      <SignaturePad />
      {/* The main signature saved in your Universal ID — website and desktop.
          With no accounts (phone, extension) it reads nothing and only takes
          away an entry an older, signed-in version left behind. */}
      <MainSignatureSync />
      <SignatureImport />
      <Suspense fallback={null}>
        {stampPickerOpen && <StampPicker />}
        {previewMounted && <LivePreview />}
        {presentMounted && <PresentMode />}
      </Suspense>
      <HostedStoreDialog />
      <Suspense fallback={null}>
        {sendForSignatureMounted && <SendForSignatureDialog />}
        {/* The certified route needs an account and an upload: website and desktop. */}
        {sendToSignMounted && !accountsOff() && <SendToSignDialog />}
        {qrMounted && <QrDialog />}
      </Suspense>
      <Suspense fallback={null}>
      {ocrOpen && sourceBytes && (
        <OcrModal
          sourceBytes={sourceBytes}
          fileName={fileName ?? 'document.pdf'}
          onClose={() => setOcrOpen(false)}
          onOpen={(file) => {
            loadFile(file).catch((err) => {
              console.error(err)
              notice(getT()('app.failed_to_load_searchable'))
            })
          }}
        />
      )}
      {/* Advanced-menu dialogs, seeded with the open document so they act on it. */}
      {mergeOpen && <MergeDialog initialFile={currentDocFile} onClose={() => setMergeOpen(false)} />}
      {convertOpen && (
        <ConvertDialog initialMode="pdf-to-images" initialPdf={currentDocFile} onClose={() => setConvertOpen(false)} />
      )}
      </Suspense>
      <Suspense fallback={null}>
        {advancedExportMounted && (
          <AdvancedExportDialog open={advancedExportOpen} onClose={() => setAdvancedExportOpen(false)} />
        )}
        {metadataOpen && sourceBytes && (
          <MetadataDialog sourceBytes={sourceBytes} onClose={() => setMetadataOpen(false)} />
        )}
        {pageNumbersOpen && (
          <PageNumbersDialog onClose={() => setPageNumbersOpen(false)} />
        )}
        {wordExportOpen && (
          <WordExportDialog onClose={() => setWordExportOpen(false)} />
        )}
        {compareOpen && sourceBytes && (
          <CompareDialog
            firstBytes={sourceBytes}
            firstName={fileName ?? 'document.pdf'}
            onClose={() => setCompareOpen(false)}
          />
        )}
      </Suspense>
      {/* Last in the list and highest in the stack: the question about leaving
          has to be answerable whatever else is open on top of the document. */}
      <UnsavedChangesDialog />
      {/* Renders only when `pdfStore.lockedFile` is set — i.e. somebody opened
          a password-locked PDF and has not supplied the password yet. */}
      <LockedFilePrompt />
    </div>
  )
}
