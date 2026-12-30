import { useEffect, useRef, useState } from 'react'
import { useSignatureStore } from '../../stores/signatureStore'
import { useAnnotationStore } from '../../stores/annotationStore'
import { importImageAsSignature, type ImportedSignature } from '../../lib/imageSignature'
import DialogPanel from '../DialogPanel'
import { useT } from '../../i18n'
import { btnPrimary, btnSecondary } from '../buttons'

export default function SignatureImport() {
  const t = useT()
  const open = useSignatureStore((s) => s.importOpen)
  const importTarget = useSignatureStore((s) => s.importTarget)
  const closeImport = useSignatureStore((s) => s.closeImport)
  const add = useSignatureStore((s) => s.add)
  const isStamp = importTarget === 'stamp'

  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportedSignature | null>(null)
  // ⚠️ Bound INVERTED, not defaulted on. Suite rule: every tick box starts
  // unticked (James, 2026-09-16). Removing the white behind a photographed
  // signature is still what happens by default — the box was reworded to the
  // exception ("Keep the white background") rather than the behaviour changed.
  const [keepBg, setKeepBg] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setName('')
      setFile(null)
      setPreview(null)
      setKeepBg(false)
      setBusy(false)
      setError(null)
    }
  }, [open])

  useEffect(() => {
    if (!file) return
    let cancelled = false
    setBusy(true)
    setError(null)
    importImageAsSignature(file, { removeBg: !keepBg })
      .then((res) => {
        if (cancelled) return
        setPreview(res)
        setName((current) => {
          if (current) return current
          const base = file.name.replace(/\.[^.]+$/, '').trim()
          if (base) return base
          const list = useSignatureStore.getState().signatures
          if (isStamp) {
            const stampCount = list.filter((s) => s.name.endsWith(' Stamp')).length
            return t('sign.default_stamp_name', { n: stampCount + 1 })
          }
          return t('sign.default_signature_name', { n: list.length + 1 })
        })
      })
      .catch((e: Error) => {
        if (cancelled) return
        setError(e.message || t('sign.import_could_not'))
        setPreview(null)
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [file, keepBg, isStamp])

  if (!open) return null

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) {
      if (!/^image\//.test(f.type)) {
        setError(t('sign.import_not_image'))
      } else {
        setFile(f)
      }
    }
    e.target.value = ''
  }

  function save() {
    if (!preview) return
    const list = useSignatureStore.getState().signatures
    const trimmed = name.trim()
    let finalName: string
    if (isStamp) {
      const stampCount = list.filter((s) => s.name.endsWith(' Stamp')).length
      const base = trimmed || t('sign.default_stamp_name', { n: stampCount + 1 })
      finalName = base.endsWith(' Stamp') ? base : `${base} Stamp`
    } else {
      finalName = trimmed || t('sign.default_signature_name', { n: list.length + 1 })
    }
    add({
      name: finalName,
      dataUrl: preview.dataUrl,
      width: preview.width,
      height: preview.height
    })
    closeImport()
    // Arm the signature tool so the user can immediately drop the new
    // signature — the active signature was set by add() above.
    useAnnotationStore.getState().setTool('signature')
  }

  const previewBg =
    'repeating-conic-gradient(#f1f5f9 0% 25%, #ffffff 0% 50%) 50% / 16px 16px'

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeImport()
      }}
    >
      {/* ⚠️ Capped at the viewport and split: the title row is pinned and
          everything below it scrolls. `min(100%,100dvh)` rather than a `vh`
          cap — `vh` is the LARGE viewport on iOS, so a `vh`-capped box can
          still overrun the visible area once the browser chrome shows. */}
      <DialogPanel label={isStamp ? t('sign.import_title_stamp') : t('sign.import_title_signature')} onEscape={closeImport} className="bg-white rounded-lg shadow-2xl p-5 w-full max-w-lg flex max-h-[min(100%,100dvh)] flex-col">
        <div className="flex shrink-0 items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-slate-900">
            {isStamp ? t('sign.import_title_stamp') : t('sign.import_title_signature')}
          </h2>
          <button
            onClick={closeImport}
            className="text-slate-400 hover:text-slate-700 text-2xl leading-none w-8 h-8 flex items-center justify-center"
            aria-label={t('sign.close')}
          >
            ×
          </button>
        </div>
        <div className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5">

        {!file ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="w-full p-8 border-2 border-dashed border-slate-300 hover:border-orange-500 rounded-lg text-slate-500 hover:text-orange-700 transition-colors flex flex-col items-center gap-2"
          >
            <div className="text-3xl" aria-hidden="true">🖼️</div>
            <div className="font-medium">{t('sign.import_choose')}</div>
            <div className="text-xs opacity-70">PNG, JPG, JPEG, GIF, WEBP</div>
          </button>
        ) : (
          <div>
            <div
              className="border-2 border-dashed border-slate-300 rounded p-3 flex items-center justify-center"
              style={{ minHeight: 160, background: previewBg }}
            >
              {busy ? (
                <div className="text-slate-500 text-sm">{t('sign.import_processing')}</div>
              ) : preview ? (
                <img
                  src={preview.dataUrl}
                  alt={t('sign.import_preview_alt')}
                  className="max-h-40 max-w-full object-contain"
                />
              ) : (
                <div className="text-slate-400 text-sm">{t('sign.import_no_preview')}</div>
              )}
            </div>
            <div className="flex items-center gap-3 mt-3 text-sm">
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepBg}
                  onChange={(e) => setKeepBg(e.target.checked)}
                />
                {t('sign.import_keep_bg')}
              </label>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="ml-auto text-xs text-slate-500 hover:text-orange-700 underline-offset-2 hover:underline"
              >
                {t('sign.import_choose_different')}
              </button>
            </div>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={onFile}
        />

        {error && <div className="mt-3 text-sm text-red-600">{error}</div>}

        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 mt-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('sign.import_name_placeholder')}
            aria-label={t('sign.import_name_placeholder')}
            className="flex-1 min-w-40 px-3 py-2 border border-slate-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <button
            onClick={closeImport}
            className={btnSecondary}
          >
            {t('sign.cancel')}
          </button>
          <button
            onClick={save}
            disabled={!preview || busy}
            className={btnPrimary}
          >
            {t('sign.save')}
          </button>
        </div>
      </DialogPanel>
    </div>
  )
}
