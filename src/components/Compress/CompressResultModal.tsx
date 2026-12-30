import { useRef, useState } from 'react'
import {
  compressPdf,
  downloadPdfBytes,
  type CompressQuality,
  type CompressResult
} from '../../lib/export'
import DialogPanel from '../DialogPanel'
import { useT } from '../../i18n'
import { notice } from '../../lib/notice'
import { formatNumber, formatSize } from '../Export/formatSize'
import { qualityOptions } from './qualityOptions'
import { btnPrimary, btnSecondary } from '../buttons'

interface Props {
  /** Original (uncompressed) PDF bytes — used to re-compress at other qualities. */
  sourceBytes: ArrayBuffer
  /** Original input file name. */
  fileName: string
  initialResult: CompressResult
  onClose: () => void
  discardLabel?: string
}

export default function CompressResultModal({
  sourceBytes,
  fileName,
  initialResult,
  onClose,
  discardLabel
}: Props) {
  const t = useT()
  const QUALITY_OPTIONS = qualityOptions(t)
  const [result, setResult] = useState<CompressResult>(initialResult)
  const [quality, setQuality] = useState<CompressQuality>(initialResult.quality)
  const [busy, setBusy] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const reqId = useRef(0)

  const saved = result.originalSize - result.compressedSize
  const pct = result.originalSize > 0 ? (saved / result.originalSize) * 100 : 0
  const didShrink = saved > 0

  // What the bottom strip says when nothing was saved. "Try a stronger quality"
  // is only true advice for the lossless pass — on a text PDF the rasterising
  // qualities are what made it bigger, and compressPdf has already fallen back
  // to the lossless bytes rather than hand over the bloated ones.
  const noGainNote = result.fellBackToLossless
    ? t('tools.compress.kept_lossless')
    : quality === 'light'
      ? t('tools.compress.already_optimised_try')
      : t('tools.compress.already_optimised_one')

  async function changeQuality(q: CompressQuality) {
    if (q === quality || busy) return
    setQuality(q)
    const id = ++reqId.current
    setBusy(true)
    setProgressPct(0)
    try {
      // Slice so pdfjs can safely detach without consuming our kept-around copy.
      const r = await compressPdf(sourceBytes.slice(0), fileName, q, (f) => {
        if (id === reqId.current) setProgressPct(f)
      })
      if (id === reqId.current) setResult(r)
    } catch (err) {
      console.error(err)
      if (id === reqId.current) notice(t('tools.compress.failed', { message: (err as Error).message }))
    } finally {
      if (id === reqId.current) setBusy(false)
    }
  }

  function download() {
    downloadPdfBytes(result.bytes, result.fileName)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
        {/* ⚠️ Capped at the viewport and split: the title row is pinned and
            everything below it scrolls. `min(100%,100dvh)` rather than a `vh`
            cap — `vh` is the LARGE viewport on iOS, so a `vh`-capped box can
            still overrun the visible area once the browser chrome shows. */}
      <DialogPanel label={t('tools.compress.result_title')} onEscape={onClose} className="bg-white rounded-xl shadow-2xl p-5 w-full max-w-md flex max-h-[min(100%,100dvh)] flex-col">
        <div className="flex shrink-0 items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-slate-900">{t('tools.compress.result_title')}</h2>
          <button
            onClick={onClose}
            aria-label={t('tools.common.close')}
            className="text-slate-400 hover:text-slate-700 text-2xl leading-none w-8 h-8 flex items-center justify-center"
          >
            ×
          </button>
        </div>
        <div className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5">

        {/* Compression selector — re-compresses live */}
        <div className="mb-3">
          <div className="text-xs uppercase tracking-wide text-slate-500 font-medium mb-1.5">
            {t('tools.compress.compression')}
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {QUALITY_OPTIONS.map((opt) => {
              const active = opt.value === quality
              return (
                <button
                  key={opt.value}
                  onClick={() => changeQuality(opt.value)}
                  disabled={busy}
                  aria-pressed={active}
                  className={[
                    'rounded-md px-2 py-1.5 text-sm font-medium transition-colors disabled:cursor-wait',
                    active
                      ? 'bg-white text-orange-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {QUALITY_OPTIONS.find((o) => o.value === quality)?.hint}
          </div>
        </div>

        {/* The outcome: a record carrying a value, so the suite's Key box
            (BRANDING.md → Boxes, C). The tab stays neutral and names what it
            is; the green stays on the saving's line, which says it in words.
            No overflow-hidden: the tab sits half above the top edge. */}
        <div className="u-box u-box--key mt-5 p-0 pt-3">
          <span className="u-box__key">{t('tools.compress.result_key')}</span>
          <div className="grid grid-cols-2 divide-x divide-slate-200">
            <div className="p-4">
              <div className="text-xs uppercase tracking-wide text-slate-500 font-medium">{t('tools.compress.original')}</div>
              <div className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                {formatSize(t, result.originalSize)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs uppercase tracking-wide text-slate-500 font-medium">{t('tools.compress.compressed')}</div>
              <div className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                {busy ? '…' : formatSize(t, result.compressedSize)}
              </div>
            </div>
          </div>
          <div
            className={[
              'px-4 py-2.5 text-sm font-medium border-t border-slate-200 rounded-b-[9px]',
              busy
                ? 'bg-slate-50 text-slate-600'
                : didShrink
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-50 text-slate-600'
            ].join(' ')}
          >
            {busy
              ? t('tools.compress.progress', { pct: Math.round(progressPct * 100) })
              : didShrink
                ? t('tools.compress.saved', { size: formatSize(t, saved), pct: formatNumber(t, pct, 1) })
                : noGainNote}
          </div>
        </div>

        <div className="mt-4 text-xs text-slate-500 truncate" title={result.fileName}>
          {t.rich('tools.compress.output', { name: <span className="font-mono">{result.fileName}</span> })}
        </div>

        </div>
        <div className="mt-5 flex shrink-0 items-center gap-2 justify-end">
          <button
            onClick={onClose}
            className={btnSecondary}
          >
            {discardLabel ?? t('tools.compress.discard')}
          </button>
          <button
            onClick={download}
            disabled={busy}
            className={btnPrimary}
          >
            {t('tools.compress.download')}
          </button>
        </div>
      </DialogPanel>
    </div>
  )
}
