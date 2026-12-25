import { useEffect, useRef, useState } from 'react'
import { Button, SelectCheckbox } from '@unisim/sdk'
import { usePdfStore } from '../../stores/pdfStore'
import { useT } from '../../i18n'
import { scrollToPage } from '../../lib/links'
import { usePageThumbnails } from '../../hooks/usePageThumbnails'
import { askConfirm, notice } from '../../lib/notice'
import { savePages } from '../../lib/savePages'
import { useAnnotatedThumbDoc } from '../../hooks/useAnnotatedThumbDoc'
import { useTurned } from '../../hooks/useTurnedImage'
import { useToolPrefs } from '../../stores/toolPrefsStore'
import { BinIcon, btnDanger, btnPrimarySm, btnSecondary, CheckIcon, Key } from '../buttons'

// Thumbnails — when they are drawn, how big, and how many are kept — live in
// `usePageThumbnails`. ⚠️ This component is ALWAYS mounted (App.tsx), so
// nothing here may do per-page work while the pane is closed.

type DropPosition = 'before' | 'after'

export default function PageNavigator() {
  const t = useT()
  const doc = usePdfStore((s) => s.doc)
  const numPages = usePdfStore((s) => s.numPages)
  const open = usePdfStore((s) => s.pageNavOpen)
  const setOpen = usePdfStore((s) => s.setPageNavOpen)
  const deletePage = usePdfStore((s) => s.deletePage)
  const applyPageOrder = usePdfStore((s) => s.applyPageOrder)
  const applyPageChanges = usePdfStore((s) => s.applyPageChanges)

  const isXfa = usePdfStore((s) => s.isXfa)
  const paneRef = useRef<HTMLElement>(null)
  // Refresh draws the thumbnails from an annotated copy — see the hook.
  const { thumbDoc, refresh, refreshing } = useAnnotatedThumbDoc(doc, numPages)
  const thumbFor = usePageThumbnails(thumbDoc ?? doc, numPages, open, paneRef)
  const [busy, setBusy] = useState(false)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<{ index: number; pos: DropPosition } | null>(null)

  // ── The new order is STAGED, not applied ────────────────────────────────
  // Every reorder rewrites the whole PDF and reloads it through pdf.js — a
  // second or more on a big file, which is a long time to wait for the first
  // of five drags. Dragging now only shuffles this array (thumbnails are
  // keyed by page, so nothing redraws and it is instant), and the tick at the
  // bottom of the pane commits the lot in ONE rewrite.
  //
  // `null` means "no changes staged". The entries are indices into the
  // document as it stands, which is exactly what applyPageOrder takes.
  const [order, setOrder] = useState<number[] | null>(null)
  const slots = order ?? Array.from({ length: numPages }, (_, i) => i)
  // Quarter turns clockwise, by page index, staged with the order and applied
  // by the same tick (James, 2026-11-03: "like the mobile app need an option to
  // rotate the page ... 90° all the way round"). A fourth turn is no turn.
  const [turns, setTurns] = useState<Record<number, number>>({})
  const turned = Object.values(turns).some((q) => q % 4 !== 0)
  const pending = order !== null || turned
  // The page waiting on "Delete page N?", when the question is up.
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)

  // ── Several pages at once ───────────────────────────────────────────────
  // Select puts a tick box on every page; the bar at the foot saves the ticked
  // ones as a PDF of their own (or one each), or deletes them. A tap ticks, and
  // Shift+click ticks everything since the last one. Null: not selecting.
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null)
  const lastTick = useRef<number | null>(null)
  const [saving, setSaving] = useState(false)

  // Staged moves belong to the document they were staged against — a delete
  // or reorder swaps the underlying PDFDocumentProxy.
  useEffect(() => {
    setOrder(null)
    setTurns({})
    setConfirmDelete(null)
    setPicked(null)
    lastTick.current = null
  }, [doc, numPages])

  if (!doc || !open) return null

  function goToPage(i: number) {
    scrollToPage(i)
    if (window.matchMedia('(max-width: 767px)').matches) {
      setOpen(false)
    }
  }

  function tick(i: number, range: boolean) {
    if (!picked || busy) return
    const next = new Set(picked)
    const from = lastTick.current
    if (range && from !== null) {
      const on = !picked.has(i)
      for (let k = Math.min(from, i); k <= Math.max(from, i); k++) {
        if (on) next.add(k)
        else next.delete(k)
      }
    } else if (next.has(i)) next.delete(i)
    else next.add(i)
    lastTick.current = i
    setPicked(next)
  }

  async function savePicked(how: 'one' | 'each') {
    if (!picked?.size || busy) return
    setBusy(true)
    setSaving(true)
    try {
      await savePages([...picked].sort((a, b) => a - b).map((src) => ({ src })), how)
    } finally {
      setBusy(false)
      setSaving(false)
    }
  }

  async function deletePicked() {
    if (!picked?.size || picked.size >= numPages || busy) return
    const gone = picked
    const sure =
      useToolPrefs.getState().noDeleteConfirm ||
      (await askConfirm({ message: t.plural('viewer.nav.delete_many', gone.size), confirmLabel: t('viewer.nav.delete_yes'), danger: true }))
    if (!sure) return
    setBusy(true)
    try {
      await applyPageOrder(Array.from({ length: numPages }, (_, i) => i).filter((i) => !gone.has(i)))
    } catch (err) {
      console.error(err)
      notice(t('viewer.nav.delete_failed'))
    } finally {
      setBusy(false)
    }
  }

  // Deleting mid-reorder would mean two rewrites and two sets of indices to
  // keep straight. The pane asks for the order to be settled first.
  //
  // The question is the app's own, not window.confirm, so it can carry
  // "Don't ask again" (James, 2026-11-03). Ticked, that is Tune this app ▸
  // "Don't confirm page deletes", which is also the way to have it back.
  function handleDelete(i: number) {
    if (busy || numPages <= 1 || pending) return
    if (useToolPrefs.getState().noDeleteConfirm) void deleteNow(i)
    else setConfirmDelete(i)
  }

  async function deleteNow(i: number) {
    if (busy || numPages <= 1 || pending) return
    setBusy(true)
    try {
      await deletePage(i)
    } catch (err) {
      console.error(err)
      notice(t('viewer.nav.delete_failed'))
    } finally {
      setBusy(false)
    }
  }

  // Staging only — nothing touches the PDF until the tick.
  function handleMove(from: number, to: number) {
    if (busy || from === to) return
    if (to < 0 || to >= slots.length) return
    const next = slots.slice()
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    // Back to where it started is not a change to confirm.
    setOrder(next.every((idx, i) => idx === i) ? null : next)
  }

  // A quarter turn clockwise, staged. Four come back round to none.
  function handleTurn(pageIndex: number) {
    if (busy) return
    setTurns((prev) => {
      const q = ((prev[pageIndex] ?? 0) + 1) % 4
      const next = { ...prev }
      if (q) next[pageIndex] = q
      else delete next[pageIndex]
      return next
    })
  }

  function discardChanges() {
    setOrder(null)
    setTurns({})
  }

  async function applyOrder() {
    if (!pending || busy) return
    setBusy(true)
    try {
      if (turned) await applyPageChanges(slots, turns)
      else if (order) await applyPageOrder(order)
      // applyPageOrder swaps the document, and the effect above clears the
      // staging with it — but it returns early for a no-op order, so clear it
      // here too rather than leaving a confirm bar over nothing to confirm.
      discardChanges()
    } catch (err) {
      console.error(err)
      notice(t('viewer.nav.reorder_failed'))
    } finally {
      setBusy(false)
    }
  }

  function onDragStart(e: React.DragEvent, i: number) {
    if (busy) {
      e.preventDefault()
      return
    }
    setDragIndex(i)
    e.dataTransfer.effectAllowed = 'move'
    // Required for Firefox to allow drag.
    e.dataTransfer.setData('text/plain', String(i))
  }

  function onDragOver(e: React.DragEvent, i: number) {
    if (dragIndex === null) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const pos: DropPosition = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    setDropTarget((prev) => (prev?.index === i && prev.pos === pos ? prev : { index: i, pos }))
  }

  function onDrop(e: React.DragEvent) {
    if (dragIndex === null || !dropTarget) {
      setDragIndex(null)
      setDropTarget(null)
      return
    }
    e.preventDefault()
    const from = dragIndex
    let to = dropTarget.pos === 'after' ? dropTarget.index + 1 : dropTarget.index
    // Account for the source slot disappearing when we splice it out: anything
    // landing past the original index needs to slide back by one.
    if (from < to) to -= 1
    setDragIndex(null)
    setDropTarget(null)
    if (from !== to) handleMove(from, to)
  }

  function onDragEnd() {
    setDragIndex(null)
    setDropTarget(null)
  }

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="md:hidden fixed inset-0 bg-black/30 z-30"
        onClick={() => setOpen(false)}
      />
      <aside
        ref={paneRef}
        className={`fixed z-40 bg-white shadow-2xl overflow-y-auto
          left-0 right-0 bottom-16 ${picked ? 'max-h-[80vh]' : 'max-h-[55vh]'} rounded-t-2xl border-t border-slate-200
          md:right-auto md:left-0 md:top-[calc(104px+var(--title-bar,0px))] md:bottom-0 md:w-56 md:max-h-none
          md:rounded-none md:border-t-0 md:border-r md:border-slate-200`}
      >
        <div className="sticky top-0 bg-white border-b border-slate-100 px-3 py-2 flex items-center justify-between z-10">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            {t('viewer.bar.pages')}
          </div>
          <div className="flex-1" />
          {/* Not while moves are staged (the ticks would be about pages about to
              move), nor for an XFA form, which can't be cut up. */}
          {numPages > 1 && !isXfa && !pending && (
            <button
              type="button"
              aria-pressed={!!picked}
              disabled={busy}
              onClick={() => {
                lastTick.current = null
                setPicked((p) => (p ? null : new Set()))
              }}
              className="h-7 px-2 rounded-md text-xs font-semibold text-orange-700 hover:bg-slate-100 disabled:opacity-40"
            >
              {picked ? t('phone.done') : t('viewer.nav.select')}
            </button>
          )}
          {/* Thumbnails come from the PDF, which has no annotations in it until
              export — this redraws them with the annotations baked in. Not for
              XFA forms, which the annotate pass cannot build. */}
          {!isXfa && (
            <button
              type="button"
              onClick={() => {
                void refresh().catch((err) => {
                  console.error(err)
                  notice(t('viewer.nav.refresh_failed'))
                })
              }}
              disabled={refreshing}
              title={t('viewer.nav.refresh_title')}
              aria-label={t('viewer.nav.refresh')}
              className="text-slate-400 hover:text-slate-700 w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 disabled:cursor-wait"
            >
              <svg
                viewBox="0 0 16 16"
                className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9" />
                <path d="M13.5 2.5v3h-3" />
              </svg>
            </button>
          )}
          <button
            onClick={() => setOpen(false)}
            className="md:hidden text-slate-400 hover:text-slate-700 w-7 h-7 flex items-center justify-center"
            aria-label={t('viewer.nav.close')}
          >
            {/* ⚠️ SVG, not `✕`: U+2715 has no glyph in iOS's system font, so
                the only way to close the page list on a phone — where this
                button is the ONLY one shown — was a hollow ▯?▯ box. */}
            <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
        <div
          className="p-2 flex flex-col gap-2"
          onDragLeave={(e) => {
            // Only clear when leaving the whole strip, not when crossing children.
            const next = e.relatedTarget as Node | null
            if (next && (e.currentTarget as Node).contains(next)) return
            setDropTarget(null)
          }}
        >
          {slots.map((pageIndex, i) => (
            <PageThumb
              key={pageIndex}
              index={i}
              total={numPages}
              pageIndex={pageIndex}
              thumb={thumbFor(pageIndex)}
              turns={turns[pageIndex] ?? 0}
              busy={busy}
              pending={pending}
              picked={picked ? picked.has(pageIndex) : null}
              onTick={(range) => tick(pageIndex, range)}
              dragging={dragIndex === i}
              dropIndicator={
                dropTarget && dropTarget.index === i ? dropTarget.pos : null
              }
              // The document has not moved yet, so scrolling has to aim at
              // where the page still IS, not at the slot it is being dragged to.
              onClick={() => goToPage(pageIndex)}
              onDelete={() => handleDelete(i)}
              onTurn={() => handleTurn(pageIndex)}
              onMoveUp={() => handleMove(i, i - 1)}
              onMoveDown={() => handleMove(i, i + 1)}
              onDragStart={(e) => onDragStart(e, i)}
              onDragOver={(e) => onDragOver(e, i)}
              onDrop={onDrop}
              onDragEnd={onDragEnd}
            />
          ))}
        </div>

        {/* What to do with the ticked pages. */}
        {picked && (
          <div data-pages-picked className="sticky bottom-0 z-10 bg-white border-t border-slate-200 px-2 py-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs text-slate-600" role="status">{t.plural('phone.pages_selected', picked.size)}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPicked(picked.size === numPages ? new Set() : new Set(Array.from({ length: numPages }, (_, i) => i)))}
                className="h-7 px-2 rounded-md text-xs font-semibold text-orange-700 hover:bg-slate-100 disabled:opacity-40"
              >
                {picked.size === numPages ? t('viewer.nav.select_none') : t('viewer.nav.select_all')}
              </button>
            </div>
            {picked.size > 0 && (
              <>
                <Button size="sm" disabled={busy} onClick={() => void savePicked('one')}>
                  {saving ? t('viewer.nav.saving_pages') : t('viewer.nav.save_one')}
                </Button>
                {picked.size > 1 && (
                  <Button size="sm" disabled={busy} onClick={() => void savePicked('each')}>
                    {t('viewer.nav.save_each')}
                  </Button>
                )}
                {picked.size < numPages && (
                  <Button size="sm" rank="danger" disabled={busy} onClick={() => void deletePicked()}>
                    {t('viewer.nav.delete_yes')}
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {/* The confirm bar. It only exists while something is staged, so the
            pane is unchanged for anyone who never reorders a page. */}
        {pending && (
          <div className="sticky bottom-0 z-10 bg-white border-t border-slate-200 px-2 py-2 flex items-center gap-2">
            <button
              type="button"
              onClick={discardChanges}
              disabled={busy}
              title={t('viewer.nav.discard_order')}
              className="w-8 h-8 shrink-0 rounded-md border border-slate-300 text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              ↺
            </button>
            <button
              type="button"
              onClick={applyOrder}
              disabled={busy}
              title={t('viewer.nav.apply_order_title')}
              className={`${btnPrimarySm} flex-1 justify-start`}
            >
              {busy ? t('viewer.nav.applying') : (<><Key><CheckIcon /></Key>{turned ? t('viewer.nav.apply_changes') : t('viewer.nav.apply_order')}</>)}
            </button>
          </div>
        )}
      </aside>
      {confirmDelete !== null && (
        <DeleteQuestion
          page={confirmDelete + 1}
          onCancel={() => setConfirmDelete(null)}
          onDelete={(dontAsk) => {
            const i = confirmDelete
            setConfirmDelete(null)
            if (dontAsk) useToolPrefs.getState().setNoDeleteConfirm(true)
            void deleteNow(i)
          }}
        />
      )}
    </>
  )
}

// "Delete page N?" with a "Don't ask again" tick, unticked like every tick
// box in the suite.
function DeleteQuestion({
  page,
  onCancel,
  onDelete
}: {
  page: number
  onCancel: () => void
  onDelete: (dontAsk: boolean) => void
}) {
  const t = useT()
  const [dontAsk, setDontAsk] = useState(false)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div role="alertdialog" aria-modal="true" aria-labelledby="delete-page-q" className="bg-white rounded-xl shadow-2xl p-5 w-full max-w-sm">
        <p id="delete-page-q" className="text-sm text-slate-800">
          {t('viewer.nav.delete_confirm', { page })}
        </p>
        <label className="mt-4 flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontAsk}
            onChange={(e) => setDontAsk(e.target.checked)}
            className="h-4 w-4 accent-orange-700"
          />
          {t('viewer.nav.delete_dont_ask')}
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={btnSecondary}
          >
            {t('tools.common.cancel')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => onDelete(dontAsk)}
            className={btnDanger}
          >
            <Key><BinIcon /></Key>
            {t('viewer.nav.delete_yes')}
          </button>
        </div>
      </div>
    </div>
  )
}

interface ThumbProps {
  index: number
  /** The page's index in the document as it stands — what the thumbnail is of,
   *  and what `usePageThumbnails` watches it by. Differs from `index` while a
   *  reorder is staged. */
  pageIndex: number
  total: number
  thumb?: string
  /** Quarter turns clockwise staged for this page. */
  turns: number
  busy: boolean
  /** Moves are staged and unconfirmed — deleting is off until they settle. */
  pending: boolean
  /** Null when not selecting; otherwise whether this page is ticked. */
  picked: boolean | null
  onTick: (range: boolean) => void
  dragging: boolean
  dropIndicator: DropPosition | null
  onClick: () => void
  onDelete: () => void
  onTurn: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDragStart: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  onDragEnd: () => void
}

function PageThumb({
  index,
  pageIndex,
  total,
  thumb,
  turns,
  busy,
  pending,
  picked,
  onTick,
  dragging,
  dropIndicator,
  onClick,
  onDelete,
  onTurn,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: ThumbProps) {
  const t = useT()
  const turnedThumb = useTurned(thumb, turns % 4)
  const shown = turns % 4 ? turnedThumb : thumb
  const canDelete = total > 1 && !busy && !pending
  const canMoveUp = index > 0 && !busy
  const canMoveDown = index < total - 1 && !busy

  // Stop click-through on action buttons so they don't also scroll the document.
  function actionHandler(fn: () => void) {
    return (e: React.MouseEvent) => {
      e.stopPropagation()
      fn()
    }
  }

  return (
    <div
      data-thumb-page={pageIndex}
      className={`relative group ${dragging ? 'opacity-40' : ''}`}
      draggable={!busy && picked === null}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      style={{ cursor: busy ? 'wait' : picked !== null ? 'pointer' : 'grab' }}
      title={picked === null ? t('viewer.nav.drag_to_reorder') : undefined}
    >
      {dropIndicator === 'before' && (
        <div className="absolute left-1 right-1 -top-1 h-0.5 bg-orange-500 rounded pointer-events-none z-10" />
      )}
      {dropIndicator === 'after' && (
        <div className="absolute left-1 right-1 -bottom-1 h-0.5 bg-orange-500 rounded pointer-events-none z-10" />
      )}
      <button
        type="button"
        onClick={(e) => (picked === null ? onClick() : onTick(e.shiftKey))}
        aria-pressed={picked ?? undefined}
        className="w-full flex flex-col items-center gap-1 rounded-md p-1.5 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-colors"
      >
        {shown ? (
          <img
            src={shown}
            alt={t('viewer.nav.page', { page: index + 1 })}
            className={`block w-full max-w-[180px] shadow-sm border ${picked ? 'border-orange-600 ring-2 ring-orange-600' : 'border-slate-200'}`}
            draggable={false}
          />
        ) : (
          <div className="w-full max-w-[180px] aspect-[1/1.41] bg-slate-100 animate-pulse rounded" />
        )}
        <span className="text-xs text-slate-500">{t('viewer.nav.page', { page: index + 1 })}</span>
      </button>

      {picked !== null && (
        <span className="absolute top-3.5 left-[calc(50%-80px)] z-20">
          <SelectCheckbox checked={picked} onChange={() => onTick(false)} label={t('viewer.nav.select_page', { page: index + 1 })} disabled={busy} />
        </span>
      )}

      {/* Action overlay — always visible so the controls are discoverable,
          except while pages are being ticked. */}
      {picked === null && (<>
      <div className="absolute top-2 right-2 flex flex-col gap-1 z-20">
        <button
          type="button"
          onClick={actionHandler(onDelete)}
          disabled={!canDelete}
          title={pending ? t('viewer.nav.delete_blocked') : t('viewer.nav.delete_page_title')}
          aria-label={t('viewer.nav.delete_page', { page: index + 1 })}
          className="w-6 h-6 rounded-full bg-white text-red-600 hover:bg-red-600 hover:text-white border border-slate-300 shadow text-xs leading-none flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {/* SVG, not `✕` — see the note on the Close pages button above. */}
          <svg viewBox="0 0 16 16" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
        <button
          type="button"
          onClick={actionHandler(onTurn)}
          disabled={busy}
          title={t('viewer.nav.turn_title')}
          aria-label={t('viewer.nav.turn', { page: index + 1 })}
          className={`w-6 h-6 rounded-full border shadow text-xs leading-none flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed ${
            turns % 4 ? 'bg-orange-600 text-white border-orange-600 hover:bg-orange-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-700 hover:text-white'
          }`}
        >
          <svg viewBox="0 0 16 16" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M13 8a5 5 0 1 1-1.5-3.6" />
            <path d="M13 2.5v3h-3" />
          </svg>
        </button>
      </div>
      <div className="absolute top-2 left-2 flex flex-col gap-1 z-20">
        <button
          type="button"
          onClick={actionHandler(onMoveUp)}
          disabled={!canMoveUp}
          title={t('viewer.nav.move_up_title')}
          aria-label={t('viewer.nav.move_up', { page: index + 1 })}
          className="w-6 h-6 rounded-full bg-white text-slate-700 hover:bg-slate-700 hover:text-white border border-slate-300 shadow text-xs leading-none flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={actionHandler(onMoveDown)}
          disabled={!canMoveDown}
          title={t('viewer.nav.move_down_title')}
          aria-label={t('viewer.nav.move_down', { page: index + 1 })}
          className="w-6 h-6 rounded-full bg-white text-slate-700 hover:bg-slate-700 hover:text-white border border-slate-300 shadow text-xs leading-none flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ↓
        </button>
      </div>
      </>)}
    </div>
  )
}
