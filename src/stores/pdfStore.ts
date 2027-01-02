import { create } from 'zustand'
import { loadPdf, type PDFDocumentProxy } from '../lib/pdfjs'
import { listRecents, saveRecent, getRecent, getRecentOriginal, getRecentBySlug, getRecentEdits, updateRecentEdits, deleteRecent, renameRecent, type RecentMeta, type RecentEdits } from '../lib/recents'
import { isEncryptedPdf, WrongPasswordError } from '../lib/pdfEncryptSniff'
// ⚠️ pdf-lib is NOT imported statically anywhere on the start-up path. Every
// module below that needs it (export, page order, metadata scrub, decryption)
// is loaded on first use.
//
// The one load that still reaches for it on OPEN is the signature-request boxes
// a previous export embedded in the catalog (`readEmbeddedSigFields`): pdf.js
// can't read an arbitrary catalog key, and pdf-lib's default save packs the
// catalog into a compressed object stream, so a byte scan would miss them. So
// opening a document fetches the pdf-lib chunk in the background, AFTER the
// first page is on screen — never before the landing page can be used.
async function readEmbeddedSigFields(bytes: ArrayBuffer) {
  const { readEmbeddedSigFields: read } = await import('../lib/export')
  return read(bytes)
}
import { useAnnotationStore } from './annotationStore'
import { useFormStore } from './formStore'
import { useSearchStore } from './searchStore'
import { useSignatureStore } from './signatureStore'
import { markSaved, noteStructuralEdit } from '../lib/unsavedChanges'
import { rememberOpenFolder } from '../lib/openFolder'
import type { QrPlacement } from '../lib/qr/design'
import type { Annotation } from '../types/annotations'
import type { FormFieldValue } from './formStore'
import { getT } from '../i18n'

// Restore a recent's saved edits into the live stores. Applies whenever the
// stored arrays EXIST (even when empty) so a deliberately-cleared document
// stays cleared on reopen — `undefined` means "never persisted", in which case
// we leave whatever loadFile hydrated from the PDF (e.g. embedded sig fields).
// Returns true if annotations were applied.
function applyRecentEdits(edits: RecentEdits): boolean {
  let applied = false
  if (edits.annotations) {
    useAnnotationStore.setState({
      annotations: edits.annotations,
      selectedId: null,
      selectedIds: [],
      past: [],
      future: []
    })
    applied = true
  }
  if (edits.formValues) {
    useFormStore.setState({ values: edits.formValues })
  }
  return applied
}

// Wipe every piece of per-document editing state so nothing from the PDF being
// closed (annotations, drawings, signatures, highlights, form values, find
// results, in-progress signature placement) leaks onto the next one. Called
// when a different PDF is opened and when the document is closed/reset. The
// saved signature *library* is intentionally left alone — it is a reusable,
// cross-document collection.
//
// ⚠️ Not an edit: the auto-save below must not file this emptying under the
// document being closed. It did — `reset` clears the stores while `doc` and
// `fileName` still name the old document, so 600 ms later its saved
// annotations were overwritten with nothing, and reopening it showed a clean
// page (found 2026-10-22, while making the phone leave without asking).
let clearingDocument = false
function clearDocumentState() {
  clearingDocument = true
  try {
    useAnnotationStore.getState().resetDocument()
    useFormStore.getState().clearAll()
    useSearchStore.getState().reset()
    useSignatureStore.getState().setPendingExtras([])
  } finally {
    clearingDocument = false
  }
}

export function setHashSlug(slug: string | null) {
  if (typeof window === 'undefined') return
  const target = slug ? `#${slug}` : ''
  if (window.location.hash === target) return
  // Use replaceState so the user's browser history doesn't fill up with
  // every PDF they open in this session.
  const url = window.location.pathname + window.location.search + target
  window.history.replaceState(null, '', url)
}

export function readHashSlug(): string | null {
  if (typeof window === 'undefined') return null
  const h = window.location.hash.replace(/^#/, '').trim()
  return /^[a-z0-9]{4,16}$/i.test(h) ? h : null
}

interface PdfState {
  doc: PDFDocumentProxy | null
  numPages: number
  fileName: string | null
  sourceBytes: ArrayBuffer | null
  // True for Adobe LiveCycle/Designer XFA forms — the viewer renders these via
  // the XFA HTML layer (XfaPage) and saves filled values with saveDocument().
  isXfa: boolean
  loading: boolean
  // ⚠️ False from the moment a document is handed to the viewer until page 1
  // has actually been PAINTED — not merely parsed. `loading` goes false as
  // soon as pdf.js resolves the document, but the viewer then mounts a box for
  // every page and rasterizes them three at a time (see `renderQueue.ts`), so
  // for a beat the reader gets a screen of empty white page frames. On a phone
  // opening a PDF from WhatsApp that beat is a visible stage of its own —
  // "splash, loading, outline pdf, pdf" — and it reads as the app stalling
  // halfway. Holding the existing placeholder over it collapses two stages
  // into one.
  //
  // ⚠️ It is a HOLD, NOT A GATE: `firstPaintDeadline` below flips it true
  // regardless after a beat, so a page that never paints (a render failure, a
  // pure-XFA document, which draws through XfaPage and never reaches
  // `markFirstPaint` at all) can never strand the viewer behind a spinner. The
  // worst case is exactly today's behaviour, arriving a moment later.
  firstPaint: boolean
  /** Page 1 has drawn. Called by `PdfPage`; idempotent. */
  markFirstPaint: () => void
  pageNavOpen: boolean
  previewOpen: boolean
  presentOpen: boolean
  hostedStoreOpen: boolean
  sendToSignOpen: boolean
  /** The plain "Send for signature" dialog: share the PDF with real signature fields, no upload. */
  sendForSignatureOpen: boolean
  ocrOpen: boolean
  // True while two fingers are down on the viewer for a pinch-zoom. The
  // annotation layer watches this so a pinch is only ever a zoom: any drag /
  // stroke / rubber-band already in flight is abandoned, and no new one can
  // start until the fingers lift. Lives here (not in the annotation store)
  // because the gesture belongs to the viewport, and it has to be readable
  // across every page's layer — a pinch can straddle two pages.
  pinching: boolean
  // Advanced-menu dialogs that act on the currently-open document.
  mergeOpen: boolean
  convertOpen: boolean
  advancedExportOpen: boolean
  metadataOpen: boolean
  pageNumbersOpen: boolean
  wordExportOpen: boolean
  compareOpen: boolean
  // The "Add QR code" generator (toolbar, next to the image button).
  qrOpen: boolean
  // Tune this app ▸ Knowledge base, with a document open. Here and not
  // in the menu, because the menu unmounts as it closes. See ToolbarUserProfile.
  knowledgeBaseOpen: boolean
  setKnowledgeBaseOpen: (open: boolean) => void
  // Set when the generator was opened by the ✏️ on a code already on the page
  // rather than by the toolbar: the annotation to write back to, and the editor
  // state it was placed with. Null for a fresh code.
  qrEdit: { id: string; placement: QrPlacement } | null
  recents: RecentMeta[]
  // Set when the open document was converted from Word/OpenDocument rather than
  // opened as a PDF, so the viewer can say so — what is on screen is a
  // re-typeset version, not a facsimile. Cleared by the next load.
  importNotice: string | null
  dismissImportNotice: () => void
  // Set when the file the user just opened is password-locked. The document is
  // NOT loaded until a password arrives; `LockedFilePrompt` renders from this
  // and calls `loadFile` again with one.
  //
  // ⚠️ The File is held, not its bytes: the prompt may sit on screen for a
  // while and a File is a handle to something the browser already has, whereas
  // an ArrayBuffer of a big PDF is a copy we would be pinning in memory for as
  // long as somebody is hunting for their password.
  lockedFile: { file: File; notice?: string; error: string | null } | null
  cancelLockedFile: () => void
  // True while the open document came from a password-locked file — or was
  // made from one (a merge or convert of it). Its bytes are plaintext by then,
  // so every path that would write them, or edits keyed to them, into recents
  // checks this first. See `saveToRecents`.
  //
  // ⚠️ It has to outlive `loadFile`. Opening a locked file was always kept out
  // of recents, but deleting a page, stripping metadata or undoing then saved
  // the unlocked bytes anyway, because nothing remembered the lock by then.
  openedLocked: boolean
  loadFile: (
    file: File,
    options?: {
      notice?: string
      password?: string
      /**
       * Keep the whole-document undo stack across this load. Set ONLY by the
       * operations that transform the open document into this one — merge and
       * convert — which take their snapshot first and then arrive here. Every
       * other load is a different document, and inherits an empty stack:
       * undoing a merge onto a file you have since closed is the bug the
       * annotation history avoids by clearing on load.
       */
      keepDocUndo?: boolean
    }
  ) => Promise<void>
  loadFromSlug: (slug: string) => Promise<boolean>
  loadFromCurrentUrl: () => Promise<boolean>
  reset: () => void
  togglePageNav: () => void
  setPageNavOpen: (open: boolean) => void
  setPreviewOpen: (open: boolean) => void
  setPresentOpen: (open: boolean) => void
  setHostedStoreOpen: (open: boolean) => void
  setSendToSignOpen: (open: boolean) => void
  setSendForSignatureOpen: (open: boolean) => void
  setOcrOpen: (open: boolean) => void
  setPinching: (pinching: boolean) => void
  setMergeOpen: (open: boolean) => void
  setConvertOpen: (open: boolean) => void
  setAdvancedExportOpen: (open: boolean) => void
  setMetadataOpen: (open: boolean) => void
  setPageNumbersOpen: (open: boolean) => void
  setWordExportOpen: (open: boolean) => void
  setCompareOpen: (open: boolean) => void
  setQrOpen: (open: boolean) => void
  /** Reopen the generator on a code already placed on a page. */
  openQrEditor: (id: string, placement: QrPlacement) => void
  /** Strip the Info dictionary + XMP packet from the open document, in place. */
  scrubMetadata: () => Promise<void>
  refreshRecents: () => Promise<void>
  openRecent: (id: string) => Promise<void>
  removeRecent: (id: string) => Promise<void>
  renameFile: (newName: string) => Promise<void>
  applyPageOrder: (newOrder: number[]) => Promise<void>
  /**
   * Pages in `newOrder` (as applyPageOrder) and turned: `turns` maps an
   * ORIGINAL page index to quarter turns clockwise. One rewrite, one undo step;
   * the marks on a turned page turn with it (lib/rotateAnnotations).
   */
  applyPageChanges: (newOrder: number[], turns: Record<number, number>) => Promise<void>
  deletePage: (pageIndex: number) => Promise<void>
  movePage: (from: number, to: number) => Promise<void>
  // Whole-document undo. See DocSnapshot.
  docUndo: DocSnapshot[]
  snapshotDocument: (label: string) => void
  undoDocument: () => Promise<void>
  /**
   * Put the open document back as it was first opened on this device: its
   * original pages, no annotations, no answers. One document-level step, so
   * Undo brings everything back (James, 2026-10-22). False when there is no
   * original to go back to.
   */
  revertToOriginal: () => Promise<boolean>
}

/**
 * The open document, and the editing state belonging to it, as it was just
 * before something replaced or rewrote the whole thing.
 *
 * ⚠️ WHY THIS EXISTS SEPARATELY FROM THE ANNOTATION HISTORY (James, 2026-09-08:
 * "I had annotations and then used the merge option thinking it would keep my
 * annotations but it destroyed them", and "allow the undo option to undo things
 * like merge too"). Ctrl+Z walks `annotationStore.past`, which is a list of
 * annotation arrays for ONE set of bytes. A merge, a convert, a page delete or
 * a metadata scrub replaces the bytes — and `resetDocument` then empties that
 * history precisely so a stroke drawn on the old document cannot be undone back
 * onto the new one. Correct, and it leaves the biggest change in the app as the
 * only one nothing can take back.
 *
 * So document-level changes get their own stack, and undo falls through to it
 * when the annotation history is empty — which, after any of these operations,
 * is exactly the state it is in.
 */
interface DocSnapshot {
  /** What was about to happen, for the wording of anything that offers it. */
  label: string
  fileName: string
  bytes: ArrayBuffer
  annotations: Annotation[]
  formValues: FormFieldValue[]
}

// How many document-level steps are kept, and how many bytes they may hold
// between them.
//
// ⚠️ Bounded by BYTES, not just by count. Every entry pins a whole PDF in
// memory — merge a dozen scans and a count-only cap would hold hundreds of
// megabytes of documents nobody is looking at any more. The newest snapshot is
// always kept even if it alone busts the budget: an undo that silently does not
// exist because the file was big is worse than the memory.
const MAX_DOC_UNDO = 5
const MAX_DOC_UNDO_BYTES = 150 * 1024 * 1024

function trimDocUndo(stack: DocSnapshot[]): DocSnapshot[] {
  let next = stack.length > MAX_DOC_UNDO ? stack.slice(-MAX_DOC_UNDO) : stack
  let total = next.reduce((n, s) => n + s.bytes.byteLength, 0)
  while (next.length > 1 && total > MAX_DOC_UNDO_BYTES) {
    total -= next[0].bytes.byteLength
    next = next.slice(1)
  }
  return next
}

// How long the "page 1 is drawing" hold may last before the viewer is shown
// regardless. Sized to cover the rasterization of one page on a phone, not the
// whole document — the rest of the pages carry on filling in behind the reader
// exactly as they did before. Overshooting it costs nothing worse than the
// empty page frames this hold exists to hide.
const FIRST_PAINT_GRACE_MS = 1200

/**
 * Record the open document's current bytes in recents, and point the URL at
 * it. The one door every document rewrite goes through, so the lock check
 * below cannot be forgotten by the next one added.
 *
 * ⚠️ A document opened from a locked file is NEVER written — see the note in
 * `loadFile` for why, and `openedLocked` for how that used to leak.
 */
function saveToRecents(fileName: string, bytes: ArrayBuffer, opened = false) {
  if (usePdfStore.getState().openedLocked) return
  saveRecent(fileName, bytes, opened)
    .then((slug) => {
      if (slug) setHashSlug(slug)
      return usePdfStore.getState().refreshRecents()
    })
    .catch(() => {})
}
let firstPaintDeadline: ReturnType<typeof setTimeout> | null = null

export const usePdfStore = create<PdfState>((set, get) => ({
  doc: null,
  numPages: 0,
  fileName: null,
  sourceBytes: null,
  isXfa: false,
  loading: false,
  // True when idle: with no document there is no first paint to wait for, and
  // the landing page must never sit behind this.
  firstPaint: true,
  pageNavOpen: false,
  previewOpen: false,
  presentOpen: false,
  hostedStoreOpen: false,
  sendToSignOpen: false,
  sendForSignatureOpen: false,
  ocrOpen: false,
  pinching: false,
  mergeOpen: false,
  convertOpen: false,
  advancedExportOpen: false,
  metadataOpen: false,
  pageNumbersOpen: false,
  wordExportOpen: false,
  compareOpen: false,
  qrOpen: false,
  qrEdit: null,
  knowledgeBaseOpen: false,
  setKnowledgeBaseOpen: (knowledgeBaseOpen) => set({ knowledgeBaseOpen }),
  recents: [],
  docUndo: [],
  importNotice: null,
  dismissImportNotice: () => set({ importNotice: null }),
  lockedFile: null,
  openedLocked: false,
  cancelLockedFile: () => set({ lockedFile: null }),
  togglePageNav: () => set((s) => ({ pageNavOpen: !s.pageNavOpen })),
  setPageNavOpen: (pageNavOpen) => set({ pageNavOpen }),
  setPreviewOpen: (previewOpen) => set({ previewOpen }),
  setPresentOpen: (presentOpen) => set({ presentOpen }),
  setHostedStoreOpen: (hostedStoreOpen) => set({ hostedStoreOpen }),
  setSendToSignOpen: (sendToSignOpen) => set({ sendToSignOpen }),
  setSendForSignatureOpen: (sendForSignatureOpen) => set({ sendForSignatureOpen }),
  setOcrOpen: (ocrOpen) => set({ ocrOpen }),
  setPinching: (pinching) => set({ pinching }),
  setMergeOpen: (mergeOpen) => set({ mergeOpen }),
  setConvertOpen: (convertOpen) => set({ convertOpen }),
  setAdvancedExportOpen: (advancedExportOpen) => set({ advancedExportOpen }),
  setMetadataOpen: (metadataOpen) => set({ metadataOpen }),
  setPageNumbersOpen: (pageNumbersOpen) => set({ pageNumbersOpen }),
  setWordExportOpen: (wordExportOpen) => set({ wordExportOpen }),
  setCompareOpen: (compareOpen) => set({ compareOpen }),
  // Clearing the edit target on every open AND close is what keeps the toolbar
  // button meaning "a new code": without it, closing an edit and pressing QR
  // again would come back up still pointed at the annotation it last wrote to.
  setQrOpen: (qrOpen) => set({ qrOpen, qrEdit: null }),
  openQrEditor: (id, placement) => set({ qrOpen: true, qrEdit: { id, placement } }),
  // Remember the whole document as it stands, so whatever is about to replace
  // it can be taken back. A no-op with nothing open — there is no state worth
  // returning to, and an empty snapshot would light up the Undo button.
  snapshotDocument: (label) => {
    const { sourceBytes, fileName } = get()
    if (!sourceBytes || !fileName) return
    set((s) => ({
      docUndo: trimDocUndo([
        ...s.docUndo,
        {
          label,
          fileName,
          // ⚠️ Copied. `sourceBytes` is handed to pdf.js and to pdf-lib, both of
          // which may take ownership of the buffer; a snapshot sharing it would
          // come back detached.
          bytes: sourceBytes.slice(),
          annotations: useAnnotationStore.getState().annotations,
          formValues: useFormStore.getState().values
        }
      ])
    }))
  },

  revertToOriginal: async () => {
    const fileName = get().fileName
    if (!fileName || get().openedLocked) return false
    const original = await getRecentOriginal(fileName)
    if (!original) return false
    // Same atomic shape as applyPageOrder: the new doc first, state after.
    const doc = await loadPdf(original.slice(0)).promise
    get().snapshotDocument('revert')
    get().doc?.destroy()
    set({ doc, numPages: doc.numPages, sourceBytes: original, isXfa: doc.isPureXfa })
    // An empty history, so Undo falls through to the snapshot just taken and
    // puts the bytes, the annotations and the answers back together.
    useAnnotationStore.getState().resetDocument()
    useFormStore.getState().clearAll()
    useSearchStore.getState().reset()
    noteStructuralEdit()
    saveToRecents(fileName, original)
    return true
  },

  undoDocument: async () => {
    const stack = get().docUndo
    const snap = stack[stack.length - 1]
    if (!snap) return
    // Built first, swapped after — the same atomic shape as every other
    // document rewrite here. A failed load must leave what is on screen alone
    // rather than half-replacing it.
    const doc = await loadPdf(snap.bytes.slice()).promise
    get().doc?.destroy()
    set({
      doc,
      numPages: doc.numPages,
      isXfa: doc.isPureXfa,
      sourceBytes: snap.bytes,
      fileName: snap.fileName,
      docUndo: stack.slice(0, -1)
    })
    // ⚠️ The annotations come back WITH their bytes. Restoring one without the
    // other is what made the merge destructive in the first place.
    useAnnotationStore.setState({
      annotations: snap.annotations,
      selectedId: null,
      selectedIds: [],
      past: [],
      future: []
    })
    useFormStore.setState({ values: snap.formValues })
    useSearchStore.getState().reset()
    noteStructuralEdit()

    saveToRecents(snap.fileName, snap.bytes)
  },

  scrubMetadata: async () => {
    const bytes = get().sourceBytes
    const fileName = get().fileName
    if (!bytes || !fileName) return
    get().snapshotDocument('strip metadata')

    // Same atomic shape as applyPageOrder: build the replacement document
    // first, and only swap state once it has loaded. Annotations and form
    // values are deliberately left alone — stripping metadata doesn't touch a
    // single page, so the user's work in progress survives it.
    const { scrubPdfMetadata } = await import('../lib/pdfMetadata')
    const newBytes = await scrubPdfMetadata(bytes.slice(0))
    const doc = await loadPdf(newBytes.slice(0)).promise
    get().doc?.destroy()
    set({ doc, numPages: doc.numPages, sourceBytes: newBytes, isXfa: doc.isPureXfa })
    // Rewrote the bytes without touching either edit store, so the exit guard
    // would never see it. Same for the page operations below.
    noteStructuralEdit()

    saveToRecents(fileName, newBytes)
  },
  loadFile: async (file, options) => {
    set({ loading: true })
    try {
      get().doc?.destroy()
      let buf = await file.arrayBuffer()

      // ⚠️ A locked PDF is unlocked HERE, before anything else sees it, and
      // the rest of this function then runs on ordinary bytes. Every tool
      // downstream — annotating, flattening, compressing, reading embedded
      // signature boxes — is pdf-lib, which cannot decrypt; letting the
      // ciphertext through would give a document that renders (pdf.js can cope)
      // and then fails, differently, in every other feature.
      const encrypted = isEncryptedPdf(new Uint8Array(buf))
      if (encrypted) {
        if (!options?.password) {
          // Not an error — nobody has been asked yet.
          set({ loading: false, lockedFile: { file, notice: options?.notice, error: null } })
          return
        }
        try {
          const { decryptPdf } = await import('../lib/pdfEncrypt')
          buf = (await decryptPdf(new Uint8Array(buf), options.password)).slice().buffer as ArrayBuffer
        } catch (e) {
          set({
            loading: false,
            lockedFile: {
              file,
              notice: options?.notice,
              error:
                e instanceof WrongPasswordError
                  ? getT()('lib.unlock_wrong_password')
                  : (e as Error).message || getT()('lib.unlock_failed'),
            },
          })
          return
        }
      }

      const renderCopy = buf.slice(0)
      const doc = await loadPdf(renderCopy).promise
      // A different document is now in hand — drop the outgoing PDF's
      // annotations/drawings/signatures/form/find state before showing it.
      clearDocumentState()
      // ⚠️ The deadline is armed in the same breath as the hold, never later.
      // Arming it from the viewer (on mount, say) would mean a document that
      // fails between here and there holds the placeholder for ever.
      if (firstPaintDeadline) clearTimeout(firstPaintDeadline)
      firstPaintDeadline = setTimeout(() => {
        firstPaintDeadline = null
        get().markFirstPaint()
      }, FIRST_PAINT_GRACE_MS)
      set({
        doc,
        numPages: doc.numPages,
        fileName: file.name,
        sourceBytes: buf,
        isXfa: doc.isPureXfa,
        loading: false,
        // Page 1 has not drawn yet; hold the placeholder over the empty page
        // frames rather than showing them. See the field's own note.
        firstPaint: false,
        // Always assigned, never merged: opening a PDF normally has to clear a
        // notice left over from the converted document before it.
        importNotice: options?.notice ?? null,
        lockedFile: null,
        // A merge or convert of a locked document carries its contents, so it
        // inherits the lock's "keep out of recents" — those are the only loads
        // that pass `keepDocUndo`.
        openedLocked: encrypted || (!!options?.keepDocUndo && get().openedLocked),
        ...(options?.keepDocUndo ? {} : { docUndo: [] })
      })
      // Desktop only: the folder this document came off the disk from, which is
      // where the Save dialog will start rather than ~/Downloads. Said here,
      // once the document is genuinely open, so a file that failed to parse
      // never redirects the next save. See lib/openFolder.ts.
      rememberOpenFolder(file)
      // Re-hydrate any signature-request boxes embedded in the PDF (from a prior
      // export) so a reopened / shared file's boxes are interactive again. The
      // doc is already on screen; this just drops the boxes in a beat later.
      // Callers that restore saved edits (openRecent / loadFromSlug / backup)
      // replace these afterwards, so there's no duplication.
      try {
        const fields = await readEmbeddedSigFields(buf.slice(0))
        if (fields.length > 0) {
          useAnnotationStore.setState((s) => ({ annotations: [...s.annotations, ...fields] }))
        }
      } catch {
        // Best-effort — a parse failure just means no boxes are recovered.
      }
      // Whatever is on screen now IS the document as it arrived, so the exit
      // guard has nothing to offer to save until the user amends it. Boxes
      // recovered from the PDF above are part of the file, not an amendment.
      markSaved()
      // ⚠️ A LOCKED DOCUMENT IS NEVER ADDED TO RECENTS. `buf` is plaintext by
      // this point, and `saveRecent` writes it to IndexedDB — so recording it
      // would leave an unlocked copy of a deliberately locked file on the disk
      // of whatever machine opened it, reachable afterwards with no password
      // at all. Someone who locks a PDF has said what they want; silently
      // keeping a readable copy is the opposite of it.
      //
      // The cost is that a locked document does not survive a refresh and has
      // no shareable slug. That is the right trade, and it is why the hash is
      // cleared rather than left pointing at the previous document.
      if (get().openedLocked) {
        setHashSlug(null)
      } else {
        // Persist to recents in the background — never blocks loading.
        // The returned slug becomes the URL hash so a refresh reloads the
        // same PDF straight from IndexedDB.
        saveToRecents(file.name, buf, true)
      }
    } catch (e) {
      set({ loading: false })
      throw e
    }
  },
  loadFromSlug: async (slug) => {
    const hit = await getRecentBySlug(slug)
    if (!hit) return false
    const file = new File([hit.bytes], hit.meta.name, { type: 'application/pdf' })
    await get().loadFile(file)
    // Restore the edits saved for this document (supersedes anything loadFile
    // hydrated from the PDF), so a refresh brings back the user's work.
    applyRecentEdits(hit.edits)
    // ⚠️ Restored marks are the baseline, not amendments. They were already
    // there when the document opened, so closing it again without touching
    // anything must not ask about saving a file nothing has changed.
    markSaved()
    return true
  },
  loadFromCurrentUrl: async () => {
    const slug = readHashSlug()
    if (!slug) return false
    const ok = await get().loadFromSlug(slug)
    if (!ok) {
      // Stale slug — clear the hash so we fall back to the landing page.
      setHashSlug(null)
    }
    return ok
  },
  markFirstPaint: () => {
    if (firstPaintDeadline) {
      clearTimeout(firstPaintDeadline)
      firstPaintDeadline = null
    }
    if (!get().firstPaint) set({ firstPaint: true })
  },
  reset: () => {
    get().doc?.destroy()
    clearDocumentState()
    // Nothing is open, so nothing is unsaved. Re-baselining here is also what
    // keeps the structural-edit counter in step across documents.
    markSaved()
    // ⚠️ `docUndo` goes with it. Undoing a merge back onto a document that is
    // no longer open would be the same bug the annotation history avoids by
    // clearing on load.
    set({ doc: null, numPages: 0, fileName: null, sourceBytes: null, isXfa: false, firstPaint: true, previewOpen: false, presentOpen: false, ocrOpen: false, mergeOpen: false, convertOpen: false, advancedExportOpen: false, metadataOpen: false, pageNumbersOpen: false, wordExportOpen: false, compareOpen: false, qrOpen: false, qrEdit: null, importNotice: null, lockedFile: null, openedLocked: false, docUndo: [] })
    setHashSlug(null)
  },
  refreshRecents: async () => {
    const recents = await listRecents()
    set({ recents })
  },
  openRecent: async (id) => {
    const bytes = await getRecent(id)
    if (!bytes) return
    const meta = get().recents.find((r) => r.id === id)
    if (!meta) return
    const file = new File([bytes], meta.name, { type: 'application/pdf' })
    await get().loadFile(file)
    // Restore the edits saved for this document (see loadFromSlug).
    applyRecentEdits(await getRecentEdits(id))
    markSaved()
  },
  removeRecent: async (id) => {
    // Optimistic update, then drop from IndexedDB.
    set((s) => ({ recents: s.recents.filter((r) => r.id !== id) }))
    await deleteRecent(id)
  },
  renameFile: async (newName) => {
    const next = newName.trim()
    if (!next) return
    const cleaned = /\.pdf$/i.test(next) ? next : `${next}.pdf`
    const current = get().fileName
    if (!current || current === cleaned) return
    set({ fileName: cleaned })
    // Recents are matched by name, so renaming a locked document's entry would
    // rename some OTHER recent that happens to share its name.
    if (get().openedLocked) return
    await renameRecent(current, cleaned)
    await get().refreshRecents()
  },
  applyPageOrder: async (newOrder) => get().applyPageChanges(newOrder, {}),
  applyPageChanges: async (newOrder, turnsIn) => {
    const bytes = get().sourceBytes
    const fileName = get().fileName
    if (!bytes || !fileName) return
    if (newOrder.length === 0) return

    const current = get().numPages
    // Only the pages that stay, and only real turns.
    const turns: Record<number, number> = {}
    for (const idx of newOrder) {
      const q = (((turnsIn[idx] ?? 0) % 4) + 4) % 4
      if (q) turns[idx] = q
    }
    const turned = Object.keys(turns).length > 0
    const isNoop =
      !turned && newOrder.length === current && newOrder.every((idx, i) => idx === i)
    if (isNoop) return

    // After the no-op test, so reordering back to where you started does not
    // push a step that undoes to the same thing. deletePage / movePage come
    // through here too, so this one call covers all three.
    get().snapshotDocument('page change')

    const { applyPageOrderToPdf, buildPageIndexMap } = await import('../lib/pdfPages')
    const newBytes = await applyPageOrderToPdf(bytes, newOrder, turns)
    const indexMap = buildPageIndexMap(newOrder)

    // The size of each page being turned as the reader sees it now, for
    // turning its marks with it. Read before the old document goes.
    const sizes = new Map<number, { w: number; h: number }>()
    const turnAnnotations = turned ? (await import('../lib/rotateAnnotations')).turnAnnotations : null
    const oldDoc = get().doc
    if (turned && oldDoc) {
      for (const idx of Object.keys(turns).map(Number)) {
        const vp = (await oldDoc.getPage(idx + 1)).getViewport({ scale: 1 })
        sizes.set(idx, { w: vp.width, h: vp.height })
      }
    }

    // Build the new doc FIRST, before touching any state. Previously the
    // annotation/form remap and the old doc's destroy() ran ahead of this
    // getDocument call, so a transient first-attempt failure left annotations
    // remapped and the old doc destroyed — a half-applied state that a second
    // "delete" appeared to fix. Doing all the destructive work only after the
    // new doc is in hand makes the operation atomic: it either fully succeeds
    // or leaves everything untouched. One retry covers a flaky worker init.
    let doc: Awaited<ReturnType<typeof loadPdf>['promise']> | null = null
    for (let attempt = 0; attempt < 2 && !doc; attempt++) {
      try {
        doc = await loadPdf(newBytes.slice(0)).promise
      } catch (err) {
        if (attempt === 1) throw err
      }
    }
    if (!doc) return

    // Now commit, in order: remap annotations/forms (before React renders the
    // new doc so they land on the right pages), swap out the old doc, set state.
    noteStructuralEdit()
    if (turnAnnotations) {
      useAnnotationStore.setState((st) => ({
        annotations: st.annotations.map((a) => {
          const size = sizes.get(a.pageIndex)
          return size ? turnAnnotations([a], turns[a.pageIndex], size)[0] : a
        }),
      }))
    }
    useAnnotationStore.getState().remapPages(indexMap)
    useFormStore.getState().remapPages(indexMap)
    get().doc?.destroy()
    set({ doc, numPages: doc.numPages, sourceBytes: newBytes, isXfa: doc.isPureXfa })

    saveToRecents(fileName, newBytes)
  },
  deletePage: async (pageIndex) => {
    const total = get().numPages
    if (total <= 1) return
    if (pageIndex < 0 || pageIndex >= total) return
    const newOrder = Array.from({ length: total }, (_, i) => i).filter(
      (i) => i !== pageIndex
    )
    await get().applyPageOrder(newOrder)
  },
  movePage: async (from, to) => {
    const total = get().numPages
    if (from === to) return
    if (from < 0 || from >= total) return
    if (to < 0 || to >= total) return
    const order = Array.from({ length: total }, (_, i) => i)
    const [moved] = order.splice(from, 1)
    order.splice(to, 0, moved)
    await get().applyPageOrder(order)
  }
}))

/**
 * A document opened straight into a BACKGROUND tab — parsed, recorded in
 * recents, its signature boxes recovered — without touching any of the live
 * stores, which belong to the tab on screen. `loadFile` is the on-screen
 * equivalent; the two must agree on what "opening a file" does, so a change to
 * one wants the same change here.
 *
 * A locked file comes back with `lockedFile` set and no document: the password
 * is asked for when its tab is first brought forward, not while the user is
 * reading something else.
 */
export interface OffscreenDocument {
  doc: PDFDocumentProxy | null
  numPages: number
  fileName: string
  sourceBytes: ArrayBuffer | null
  isXfa: boolean
  importNotice: string | null
  lockedFile: PdfState['lockedFile']
  /** Signature-request boxes recovered from the file — its starting annotations. */
  annotations: Annotation[]
  /** The recents slug, once IndexedDB has answered. Null for a locked file. */
  slug: Promise<string | null>
}

export async function openDocumentOffscreen(
  file: File,
  options?: { notice?: string }
): Promise<OffscreenDocument> {
  const notice = options?.notice ?? null
  const buf = await file.arrayBuffer()
  if (isEncryptedPdf(new Uint8Array(buf))) {
    return {
      doc: null,
      numPages: 0,
      fileName: file.name,
      sourceBytes: null,
      isXfa: false,
      importNotice: notice,
      lockedFile: { file, notice: options?.notice, error: null },
      annotations: [],
      slug: Promise.resolve(null)
    }
  }
  // Started alongside the pdf.js load, so fetching the pdf-lib chunk the first
  // time overlaps with parsing the document instead of following it.
  const sigFields = readEmbeddedSigFields(buf.slice(0)).catch(() => [] as Annotation[])
  const doc = await loadPdf(buf.slice(0)).promise
  rememberOpenFolder(file)
  let annotations: Annotation[] = []
  try {
    annotations = await sigFields
  } catch {
    // Best-effort, as in loadFile.
  }
  const slug = saveRecent(file.name, buf, true)
    .then(async (s) => {
      await usePdfStore.getState().refreshRecents()
      return s
    })
    .catch(() => null)
  return {
    doc,
    numPages: doc.numPages,
    fileName: file.name,
    sourceBytes: buf,
    isXfa: doc.isPureXfa,
    importNotice: notice,
    lockedFile: null,
    annotations,
    slug
  }
}

// ── Edit auto-save ─────────────────────────────────────────────────────────
// Persist the open document's annotations + form values to its recents entry,
// debounced, whenever they change — so closing and reopening the file (from the
// recents list or a refresh) restores the work, signature-request boxes and
// all. Selection / tool changes don't touch the annotation array reference, so
// they're skipped here.
//
// ⚠️ The write is captured at SCHEDULE time — name and edits together — and
// flushed at once if a different document turns up before the debounce runs
// out. Reading both at FIRE time was fine while a window held one document;
// with tabs, switching away inside the 600 ms wrote the incoming tab's edits
// and silently dropped the last half-second of the outgoing one's.
let flushPendingEdits: () => void = () => {}

/**
 * Write the open document's latest edits to this device now, instead of at
 * the end of the debounce. The phone leaves a document without asking (its
 * edits are kept here as they are made), so the last half-second must not be
 * lost on the way out (James, 2026-10-22).
 */
export function flushRecentEdits(): void {
  flushPendingEdits()
}

if (typeof window !== 'undefined') {
  let timer: number | null = null
  let lastAnns: unknown = null
  let lastForms: unknown = null
  let pending: { name: string; edits: RecentEdits } | null = null

  const flush = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const write = pending
    pending = null
    if (write) void updateRecentEdits(write.name, write.edits)
  }
  flushPendingEdits = flush

  const schedule = () => {
    const anns = useAnnotationStore.getState().annotations
    const forms = useFormStore.getState().values
    if (anns === lastAnns && forms === lastForms) return
    lastAnns = anns
    lastForms = forms
    // Emptied because the document is going, not by the user: nothing to save.
    if (clearingDocument) return
    const { doc, fileName, openedLocked } = usePdfStore.getState()
    if (!doc || !fileName) return
    // No recent exists for a locked document, and `updateRecentEdits` matches by
    // name — so writing here would file its edits under an unrelated recent
    // that shares the name.
    if (openedLocked) return
    if (pending && pending.name !== fileName) flush()
    pending = { name: fileName, edits: { annotations: anns, formValues: forms } }
    if (timer !== null) clearTimeout(timer)
    timer = window.setTimeout(flush, 600)
  }

  useAnnotationStore.subscribe(schedule)
  useFormStore.subscribe(schedule)
}
