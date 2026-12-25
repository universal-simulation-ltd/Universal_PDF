import { getT } from '../i18n'
import { openFiles } from '../stores/tabStore'
import { notice } from './notice'

// Files another Universal app sent here (Images ▸ "Open in Universal PDF",
// SDK `useReceivedFiles`). They pass through this browser's own storage and
// nothing is uploaded. Checked and opened like files picked here, with one
// difference: pictures become ONE PDF, a page each, in the order they were
// sent, since a picture is what Universal Images has to send and no editor
// here opens one by itself.

const isPicture = (f: File) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(f.name)

export async function openReceivedFiles(files: File[]): Promise<void> {
  const pictures = files.filter(isPicture)
  const rest = files.filter((f) => !isPicture(f))
  if (pictures.length > 0) {
    try {
      const { imagesToPdf } = await import('./convert')
      const bytes = await imagesToPdf(pictures)
      const name = `${pictures[0].name.replace(/\.[^.]+$/, '') || 'images'}.pdf`
      rest.unshift(new File([bytes as BlobPart], name, { type: 'application/pdf' }))
    } catch (err) {
      console.error(err)
      notice(err instanceof Error && err.message ? err.message : getT()('lib.open_failed'))
    }
  }
  if (rest.length > 0) await openFiles(rest)
}
