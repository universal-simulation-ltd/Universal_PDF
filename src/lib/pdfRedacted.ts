// The file that leaves after something has been blacked out.
//
// Each blacked-out page is emptied and given its picture, IN PLACE: the page
// stays the same object, so a contents page's links still lead to it, and
// anything else that points at it finds the picture and nothing more.
//
// Everything around the pages is then kept only if it is on a short list. A PDF
// has many places that can repeat what a page says (bookmarks, form answers,
// the accessibility tree, attachments, thumbnails, the document's own details),
// and a list of what may stay does not have to know them all.
//
// A page whose drawing can't be read becomes a picture as well: what it brings
// with it can't be told. So does a page that shows one part of a drawing whose
// other part is on a blacked-out page.

import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNull, PDFNumber, PDFRef, PDFStream, PDFString,
  type PDFObject, type PDFPage,
} from 'pdf-lib'
import { keepInherited, namedPlaces, sweep } from './pdfLeftovers'
import { ResourcePruner, Unreadable, namesIn, streamText } from './pdfResources'

const N = (s: string) => PDFName.of(s)

/** A page as a picture, sized as the reader sees it. */
export interface PagePicture {
  jpeg: Uint8Array
  width: number
  height: number
}

/**
 * The document in `bytes` with the pages in `redacted` replaced by their
 * pictures and nothing left of what was on them.
 */
export async function rebuildRedacted(
  bytes: Uint8Array,
  redacted: ReadonlySet<number>,
  picture: (pageIndex: number) => Promise<PagePicture>
): Promise<PDFDocument> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const { context, catalog } = pdf
  const pages = pdf.getPages()
  const refs = new Set(pages.map((p) => p.ref))
  const places = namedPlaces(pdf)
  const redactedRefs = new Set([...redacted].flatMap((i) => (pages[i] ? [pages[i].ref] : [])))
  const isRedacted = (ref: PDFRef) => redactedRefs.has(ref)
  const hidden = hiddenLayers(pdf)

  for (const page of pages) keepInherited(page)
  const cropped = sharesACroppedDrawing(pages, redacted)
  const pruner = new ResourcePruner({ strict: true })
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    let asPicture = redacted.has(i) || cropped.has(i)
    if (!asPicture) {
      onlyKeys(page.node, PAGE_KEYS)
      try {
        pruner.page(page)
        tidyAnnotations(page, pruner, { refs, places, isRedacted })
      } catch (e) {
        if (!(e instanceof Unreadable)) throw e
        asPicture = true
      }
    }
    if (!asPicture) continue
    const { jpeg, width, height } = await picture(i)
    onlyKeys(page.node, ['Type', 'Parent'])
    page.node.set(N('MediaBox'), context.obj([0, 0, width, height]))
    page.drawImage(await pdf.embedJpg(jpeg), { x: 0, y: 0, width, height })
  }

  // The page tree: every page now carries its own settings.
  const tidyTree = (node: PDFObject | undefined, depth = 0) => {
    if (!(node instanceof PDFDict) || node.lookup(N('Type')) === N('Page') || depth > 50) return
    onlyKeys(node, ['Type', 'Kids', 'Count', 'Parent'])
    const kids = node.lookup(N('Kids'))
    if (kids instanceof PDFArray) for (const k of kids.asArray()) tidyTree(context.lookup(k), depth + 1)
  }
  tidyTree(catalog.Pages())

  onlyKeys(catalog, ['Type', 'Pages', 'Lang'])
  context.trailerInfo.Info = undefined
  context.trailerInfo.ID = undefined
  keepLayersHidden(pdf, hidden)
  sweep(pdf)
  return pdf
}

const PAGE_KEYS = [
  'Type', 'Parent', 'Resources', 'Contents', 'Annots', 'MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox',
  'Rotate', 'UserUnit', 'Group', 'Tabs',
]

function onlyKeys(dict: PDFDict, keys: readonly string[]): void {
  const keep = new Set(keys.map(N))
  for (const key of dict.keys()) if (!keep.has(key)) dict.delete(key)
}

// ── One drawing, two pages ───────────────────────────────────────────────────

/**
 * Pages that show a different part of a drawing a blacked-out page shows: a
 * scanned or designed spread cut in two is often one drawing with two windows.
 * The part outside the window is still in the drawing.
 */
function sharesACroppedDrawing(pages: PDFPage[], redacted: ReadonlySet<number>): Set<number> {
  const found = new Set<number>()
  const parts = pages.map(drawingsOf)
  for (const r of redacted) {
    if (!pages[r]) continue
    const theirs = pages[r].getCropBox()
    pages.forEach((page, i) => {
      if (redacted.has(i) || found.has(i)) return
      const ours = page.getCropBox()
      const moved = ours.x !== theirs.x || ours.y !== theirs.y
      const resized = ours.width !== theirs.width || ours.height !== theirs.height
      const shares = (a: Set<PDFObject>, b: Set<PDFObject>) => [...a].some((o) => b.has(o))
      if ((moved || resized) && shares(parts[i].contents, parts[r].contents)) found.add(i)
      if (moved && shares(parts[i].objects, parts[r].objects)) found.add(i)
      for (const o of parts[i].objects) {
        if (!parts[r].objects.has(o) || !(o instanceof PDFStream)) continue
        const box = o.dict.lookup(N('BBox'))
        if (!(box instanceof PDFArray)) continue
        const [x1, y1, x2, y2] = box.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0))
        if (Math.abs(x2 - x1) > ours.width * 1.05 || Math.abs(y2 - y1) > ours.height * 1.05) found.add(i)
      }
    })
  }
  return found
}

function drawingsOf(page: PDFPage): { contents: Set<PDFObject>; objects: Set<PDFObject> } {
  const { node } = page
  const contents = node.lookup(N('Contents'))
  const streams = contents instanceof PDFArray ? contents.asArray().map((c) => node.context.lookup(c)) : [contents]
  const resources = node.lookup(N('Resources'))
  const list = resources instanceof PDFDict ? resources.lookup(N('XObject')) : undefined
  const isObject = (o: PDFObject | undefined): o is PDFObject => !!o
  const named = namesDrawn(streams)
  const objects = list instanceof PDFDict ? list.entries().filter(([name]) => !named || named.has(name)).map(([, o]) => node.context.lookup(o)) : []
  return { contents: new Set(streams.filter(isObject)), objects: new Set(objects.filter(isObject)) }
}

/** The names a page's drawing mentions, or null if it can't be read. */
function namesDrawn(streams: (PDFObject | undefined)[]): Set<PDFName> | null {
  try {
    return new Set(streams.flatMap((s) => namesIn(streamText(s))))
  } catch {
    return null
  }
}

// ── Notes, links and form boxes on the pages that stay ───────────────────────

const ANNOTATION_KEYS = [
  'Type', 'Subtype', 'Rect', 'Contents', 'NM', 'M', 'F', 'AP', 'AS', 'Border', 'C', 'T', 'CA', 'ca', 'RC', 'CreationDate',
  'Subj', 'BS', 'BE', 'QuadPoints', 'L', 'LE', 'IC', 'Vertices', 'InkList', 'Name', 'RD', 'IT', 'CL', 'Q', 'DA', 'DS',
  'Cap', 'CP', 'CO', 'LL', 'LLE', 'LLO', 'Open', 'State', 'StateModel', 'H', 'RT', 'MK', 'Popup', 'IRT', 'Parent',
]
/** What a form box shows and is, usually written on its field instead. */
const FIELD_KEYS = ['FT', 'Ff', 'V', 'DA', 'Q', 'MaxLen', 'Opt', 'TI']

interface Context {
  refs: ReadonlySet<PDFRef>
  places: ReadonlyMap<string, PDFObject>
  isRedacted: (ref: PDFRef) => boolean
}

function tidyAnnotations(page: PDFPage, pruner: ResourcePruner, ctx: Context): void {
  const { node } = page
  const { context } = node
  const list = node.lookup(N('Annots'))
  if (!(list instanceof PDFArray)) {
    node.delete(N('Annots'))
    return
  }
  const here = new Set(list.asArray().filter((a): a is PDFRef => a instanceof PDFRef))
  const left: PDFObject[] = []
  for (const entry of list.asArray()) {
    const annot = context.lookup(entry)
    if (!(annot instanceof PDFDict)) continue
    // A file pinned to the page could hold anything, this document included.
    if (annot.lookup(N('Subtype')) === N('FileAttachment')) continue
    const isWidget = annot.lookup(N('Subtype')) === N('Widget')
    const flags = annot.lookup(N('F'))
    // A form box nobody can see shows nothing, and can repeat another page's
    // answer. (Hidden is 2, NoView is 32.)
    if (isWidget && flags instanceof PDFNumber && flags.asNumber() & 34) continue

    const target = linkTarget(annot, ctx, context)
    const field = isWidget ? ownField(annot) : null
    onlyKeys(annot, ANNOTATION_KEYS)
    // Its pop-up and what it answers, when they are on this page as well.
    for (const key of ['Popup', 'IRT', 'Parent']) {
      const ref = annot.get(N(key))
      if (!(ref instanceof PDFRef) || !here.has(ref)) annot.delete(N(key))
    }
    if (field) {
      annot.delete(N('Parent'))
      for (const [key, value] of field) annot.set(N(key), value)
    }
    annot.set(N('P'), page.ref)
    if (target) annot.set(N(target[0]), target[1])

    const looks = annot.lookup(N('AP'))
    const normal = looks instanceof PDFDict ? looks.get(N('N')) : undefined
    if (normal) {
      annot.set(N('AP'), context.obj({ N: normal }))
      const n = context.lookup(normal)
      if (n instanceof PDFDict) for (const state of n.values()) pruner.form(context.lookup(state))
      else pruner.form(n)
    } else annot.delete(N('AP'))
    left.push(entry)
  }
  if (left.length > 0) node.set(N('Annots'), context.obj(left))
  else node.delete(N('Annots'))
}

/**
 * A form box's field, written on the box: its type, its name and its answer.
 * The field itself is let go, because it lists its boxes on every other page.
 */
function ownField(widget: PDFDict): [string, PDFObject][] {
  const out: [string, PDFObject][] = []
  const chain: PDFDict[] = []
  for (let d: PDFObject | undefined = widget; d instanceof PDFDict && !chain.includes(d); d = d.lookup(N('Parent'))) chain.push(d)
  const inherited = (key: string) => {
    for (const d of chain) {
      const v = d.lookup(N(key))
      if (v) return v
    }
    return undefined
  }
  const secret = inherited('FT') === N('Sig') || isPassword(inherited('FT'), inherited('Ff'))
  for (const key of FIELD_KEYS) {
    const v = inherited(key)
    // Not a signature's value (it covers a file that no longer exists, and names
    // the document), a password's, or anything but plain words.
    if (v && (key !== 'V' || (!secret && isPlain(v)))) out.push([key, v])
  }
  const names = chain.flatMap((d) => {
    const t = d.lookup(N('T'))
    return t instanceof PDFString || t instanceof PDFHexString ? [t.decodeText()] : []
  })
  if (names.length > 0) out.push(['T', PDFHexString.fromText(names.reverse().join('.'))])
  return out
}

const isPassword = (type: PDFObject | undefined, flags: PDFObject | undefined) =>
  type === N('Tx') && flags instanceof PDFNumber && (flags.asNumber() & 8192) !== 0

const isPlain = (o: PDFObject): boolean =>
  o instanceof PDFString || o instanceof PDFHexString || o instanceof PDFName || (o instanceof PDFArray && o.asArray().every(isPlain))

/** Where a link leads: a web address, or a page of this file. Nothing else. */
function linkTarget(annot: PDFDict, ctx: Context, context: PDFDocument['context']): [string, PDFObject] | null {
  const action = annot.lookup(N('A'))
  if (action instanceof PDFDict && action.lookup(N('S')) === N('URI')) {
    const uri = action.lookup(N('URI'))
    return uri ? ['A', context.obj({ Type: 'Action', S: 'URI', URI: uri })] : null
  }
  let dest: PDFObject | undefined = annot.lookup(N('Dest'))
  if (!dest && action instanceof PDFDict && action.lookup(N('S')) === N('GoTo')) dest = action.lookup(N('D'))
  if (dest instanceof PDFString || dest instanceof PDFHexString || dest instanceof PDFName) dest = ctx.places.get(dest.decodeText())
  if (dest instanceof PDFRef) dest = context.lookup(dest)
  if (dest instanceof PDFDict) dest = dest.lookup(N('D'))
  if (!(dest instanceof PDFArray)) return null
  const [page, ...view] = dest.asArray()
  if (!(page instanceof PDFRef) || !ctx.refs.has(page)) return null
  // The picture may be turned or cropped where the page was not, so its top.
  if (ctx.isRedacted(page)) return ['Dest', context.obj([page, N('XYZ'), PDFNull, PDFNull, PDFNull])]
  const plain = view.map((v) => context.lookup(v) ?? PDFNull)
  if (!plain.every((v) => v instanceof PDFName || v instanceof PDFNumber || v === PDFNull)) return null
  return ['Dest', context.obj([page, ...plain])]
}

// ── Layers ───────────────────────────────────────────────────────────────────
// A layer switched off has to stay off: with the document's list of layers gone,
// a reader would show it. Their names go.

function hiddenLayers(pdf: PDFDocument): { off: Set<PDFRef>; all: PDFRef[] } {
  const none = { off: new Set<PDFRef>(), all: [] }
  const props = pdf.catalog.lookup(N('OCProperties'))
  if (!(props instanceof PDFDict)) return none
  const refsOf = (o: PDFObject | undefined) => (o instanceof PDFArray ? o.asArray().filter((r): r is PDFRef => r instanceof PDFRef) : [])
  const all = refsOf(props.lookup(N('OCGs')))
  const d = props.lookup(N('D'))
  if (!(d instanceof PDFDict)) return { off: new Set(), all }
  const off = new Set(d.lookup(N('BaseState')) === N('OFF') ? all : [])
  for (const r of refsOf(d.lookup(N('ON')))) off.delete(r)
  for (const r of refsOf(d.lookup(N('OFF')))) off.add(r)
  return { off, all }
}

function keepLayersHidden(pdf: PDFDocument, { off, all }: { off: Set<PDFRef>; all: PDFRef[] }): void {
  if (all.length === 0) return
  const { context, catalog } = pdf
  const used = sweep(pdf, { dryRun: true })
  const left = all.filter((r) => used.has(r))
  if (left.length === 0) return
  left.forEach((ref, i) => {
    const layer = context.lookup(ref)
    if (!(layer instanceof PDFDict)) return
    onlyKeys(layer, ['Type', 'Intent'])
    layer.set(N('Name'), PDFString.of(String(i + 1)))
  })
  catalog.set(N('OCProperties'), context.obj({ OCGs: left, D: { OFF: left.filter((r) => off.has(r)) } }))
}
