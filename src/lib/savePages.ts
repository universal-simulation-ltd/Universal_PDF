import { getT } from '../i18n'
import { useAnnotationStore } from '../stores/annotationStore'
import { usePdfStore } from '../stores/pdfStore'
import { downloadPdfBytes } from './download'
import { askText, notice } from './notice'
import { countRedactions, isRedactConfirmed, REDACT_CONFIRM_WORD } from './redactGate'

// Pages picked in the page list (the website's side pane, the phone's Pages
// page), saved as a PDF of their own: all of them in one file, or a file each
// in a ZIP. The open document is left as it is, and nothing is uploaded.

/** A picked page: its index in the open document, and quarter turns clockwise. */
export interface PickedPage {
  src: number
  q?: number
}

/** "1-3,5" for pages 1, 2, 3 and 5 (numbers from 1, in the order given). */
export function pageRuns(pages: number[]): string {
  const runs: [number, number][] = []
  for (const n of pages) {
    const last = runs[runs.length - 1]
    if (last && n === last[1] + 1) last[1] = n
    else runs.push([n, n])
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(',')
}

/** True when a file was handed over. */
export async function savePages(picked: PickedPage[], how: 'one' | 'each'): Promise<boolean> {
  const t = getT()
  const { fileName, isXfa } = usePdfStore.getState()
  if (picked.length === 0 || isXfa) return false

  // Black-out boxes on these pages are baked in for good, so the same word is
  // asked for as in the Export dialog (lib/redactGate.ts).
  const chosen = new Set(picked.map((p) => p.src))
  const boxes = countRedactions(useAnnotationStore.getState().annotations.filter((a) => chosen.has(a.pageIndex)))
  if (boxes > 0) {
    const typed = await askText(`${t.plural('tools.export.redact_body', boxes)} ${t('tools.export.redact_confirm', { word: REDACT_CONFIRM_WORD })}`)
    if (typed === null || !isRedactConfirmed(typed)) return false
  }

  try {
    const [{ currentPdfBytes }, { applyPageOrderToPdf }] = await Promise.all([import('./hostedStore'), import('./pdfPages')])
    const whole = (await currentPdfBytes()).bytes
    const cut = async (pages: PickedPage[]) => {
      const turns: Record<number, number> = {}
      for (const p of pages) if (p.q) turns[p.src] = p.q
      return new Uint8Array(await applyPageOrderToPdf(whole.slice().buffer as ArrayBuffer, pages.map((p) => p.src), turns))
    }
    const stem = (fileName ?? 'document.pdf').replace(/\.pdf$/i, '')
    if (how === 'one' || picked.length === 1) {
      const runs = pageRuns(picked.map((p) => p.src + 1))
      downloadPdfBytes(await cut(picked), `${stem}-p${runs.length <= 40 ? runs : `${runs.slice(0, 37)}...`}.pdf`)
      return true
    }
    const width = String(Math.max(...picked.map((p) => p.src + 1))).length
    const entries = []
    for (const p of picked) {
      entries.push({ name: `${stem}-p${String(p.src + 1).padStart(width, '0')}.pdf`, data: await cut([p]) })
      // Let the window breathe between pages of a long document.
      await new Promise((r) => setTimeout(r))
    }
    const { downloadZip } = await import('./zip')
    downloadZip(entries, `${stem}-pages.zip`)
    return true
  } catch (err) {
    console.error(err)
    notice(t('viewer.nav.save_failed'))
    return false
  }
}
