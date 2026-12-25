// Taking a page out of a PDF has to take its CONTENT out too.
//
// pdf-lib's `removePage` unhooks the page from the page tree and `save` still
// writes every object it was given, so this walks what the remaining pages use
// and drops the rest. The file is smaller for it, too.
//
// Things that would keep a removed page alive, or say what was on it, are cut
// first: its form fields and notes, its bookmarks, its part of the
// accessibility tree, and pictures a kept page lists but never draws (some
// makers give every page one shared list).
//
// A reference left pointing at a removed object is legal and reads as null.

import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFStream, PDFString,
  decodePDFRawStream, type PDFObject, type PDFPage,
} from 'pdf-lib'

const N = (s: string) => PDFName.of(s)

/** A page's inherited settings, written on the page itself, so moving it (or
 *  dropping its old parent) cannot lose them. Call before taking pages out. */
export function keepInherited(page: PDFPage): void {
  for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
    if (page.node.get(N(key))) continue
    const value = page.node.getInheritableAttribute(N(key))
    if (value) page.node.set(N(key), value)
  }
}

/** After `removed` has been taken out of `pdf`: drop everything only they used. */
export function dropLeftovers(pdf: PDFDocument, removed: PDFPage[]): void {
  if (removed.length === 0) return
  const { context } = pdf
  const gone = new Set<PDFRef>(removed.map((p) => p.ref))
  // The notes and form boxes on those pages, whether or not they say which page
  // they are on.
  for (const page of removed) {
    const annots = page.node.lookupMaybe(N('Annots'), PDFArray)
    for (const a of annots?.asArray() ?? []) if (a instanceof PDFRef) gone.add(a)
  }

  /** On a removed page: a note or form box (/P), or a piece of the
   *  accessibility tree (/Pg). */
  const onRemoved = (o: PDFObject | undefined): boolean => {
    if (o instanceof PDFRef && gone.has(o)) return true
    const d = o instanceof PDFRef ? context.lookup(o) : o
    if (!(d instanceof PDFDict)) return false
    const p = d.get(N('P'))
    const pg = d.get(N('Pg'))
    return (p instanceof PDFRef && gone.has(p)) || (pg instanceof PDFRef && gone.has(pg))
  }

  // A malformed list must not stop the pages being taken out: the walk below
  // refuses to follow anything on a removed page either way.
  const attempt = (work: () => void, otherwise?: () => void) => {
    try {
      work()
    } catch {
      otherwise?.()
    }
  }
  attempt(() => pruneFields(pdf, onRemoved))
  attempt(() => pruneOutline(pdf, gone), () => pdf.catalog.delete(N('Outlines')))
  for (const page of pdf.getPages()) attempt(() => pruneUnusedPictures(page))

  // What is still in use, starting from the document itself.
  const used = new Set<PDFRef>()
  const seen = new Set<PDFObject>()
  const queue: (PDFObject | undefined)[] = [context.trailerInfo.Root, context.trailerInfo.Info, context.trailerInfo.ID, context.trailerInfo.Encrypt]
  while (queue.length > 0) {
    const o = queue.pop()
    if (!o) continue
    if (o instanceof PDFRef) {
      if (used.has(o) || onRemoved(o)) continue
      used.add(o)
      queue.push(context.lookup(o))
      continue
    }
    if (seen.has(o)) continue
    seen.add(o)
    if (o instanceof PDFArray) queue.push(...o.asArray())
    else if (o instanceof PDFDict) queue.push(...o.values())
    else if (o instanceof PDFStream) queue.push(...o.dict.values())
  }
  for (const [ref] of [...context.enumerateIndirectObjects()]) if (!used.has(ref)) context.delete(ref)
}

/** Form fields with no box left on any page, and the boxes that went. */
function pruneFields(pdf: PDFDocument, onRemoved: (o: PDFObject) => boolean): void {
  const form = pdf.catalog.lookupMaybe(N('AcroForm'), PDFDict)
  const fields = form?.lookupMaybe(N('Fields'), PDFArray)
  if (!form || !fields) return
  const visited = new Set<PDFObject>()
  /** False when nothing of this field is left. */
  const keep = (o: PDFObject): boolean => {
    if (onRemoved(o)) return false
    const d = o instanceof PDFRef ? pdf.context.lookup(o) : o
    if (!(d instanceof PDFDict) || visited.has(d)) return true
    visited.add(d)
    const kids = d.lookupMaybe(N('Kids'), PDFArray)
    if (!kids || kids.size() === 0) return true
    const left = kids.asArray().filter(keep)
    if (left.length === 0) return false
    d.set(N('Kids'), pdf.context.obj(left))
    return true
  }
  const left = fields.asArray().filter(keep)
  form.set(N('Fields'), pdf.context.obj(left))
  // The order the answers are worked out in names fields too.
  const order = form.lookupMaybe(N('CO'), PDFArray)
  if (order) form.set(N('CO'), pdf.context.obj(order.asArray().filter((o) => !onRemoved(o))))
}

/** Bookmarks to a page that went, unless one under them still leads somewhere. */
function pruneOutline(pdf: PDFDocument, gone: Set<PDFRef>): void {
  const { context, catalog } = pdf
  const root = catalog.lookupMaybe(N('Outlines'), PDFDict)
  if (!root) return

  const text = (o: PDFObject | undefined) =>
    o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : o instanceof PDFName ? o.decodeText() : null
  // Named places, which bookmarks may use instead of the page itself.
  const named = new Map<string, PDFObject>()
  const walkNames = (node: PDFDict | undefined, depth = 0) => {
    if (!node || depth > 50) return
    const pairs = node.lookupMaybe(N('Names'), PDFArray)
    for (let i = 0; pairs && i + 1 < pairs.size(); i += 2) {
      const name = text(pairs.lookup(i))
      if (name !== null) named.set(name, pairs.get(i + 1))
    }
    const kids = node.lookupMaybe(N('Kids'), PDFArray)
    for (let i = 0; kids && i < kids.size(); i++) walkNames(kids.lookupMaybe(i, PDFDict), depth + 1)
  }
  walkNames(catalog.lookupMaybe(N('Names'), PDFDict)?.lookupMaybe(N('Dests'), PDFDict))
  const oldNames = catalog.lookupMaybe(N('Dests'), PDFDict)
  for (const [k, v] of oldNames?.entries() ?? []) named.set(k.decodeText(), v)

  const leadsNowhere = (item: PDFDict): boolean => {
    let dest: PDFObject | undefined = item.lookup(N('Dest'))
    if (!dest) dest = item.lookupMaybe(N('A'), PDFDict)?.lookup(N('D'))
    const name = text(dest)
    if (name !== null) dest = named.get(name)
    if (dest instanceof PDFRef) dest = context.lookup(dest)
    if (dest instanceof PDFDict) dest = dest.lookup(N('D'))
    const page = dest instanceof PDFArray ? dest.get(0) : undefined
    return page instanceof PDFRef && gone.has(page)
  }

  const visited = new Set<PDFRef>()
  /** Relinks what is left under `parent`; how many that is. */
  const relink = (parent: PDFDict): number => {
    const left: PDFRef[] = []
    let at = parent.get(N('First'))
    while (at instanceof PDFRef && !visited.has(at)) {
      visited.add(at)
      const item = context.lookupMaybe(at, PDFDict)
      if (!item) break
      const next = item.get(N('Next'))
      const under = item.get(N('First')) ? relink(item) : 0
      if (!leadsNowhere(item) || under > 0) left.push(at)
      at = next
    }
    for (const key of ['First', 'Last', 'Count']) parent.delete(N(key))
    left.forEach((ref, i) => {
      const item = context.lookup(ref, PDFDict)
      if (i > 0) item.set(N('Prev'), left[i - 1])
      else item.delete(N('Prev'))
      if (i < left.length - 1) item.set(N('Next'), left[i + 1])
      else item.delete(N('Next'))
    })
    if (left.length > 0) {
      parent.set(N('First'), left[0])
      parent.set(N('Last'), left[left.length - 1])
      parent.set(N('Count'), context.obj(left.length))
    }
    return left.length
  }
  if (relink(root) === 0) catalog.delete(N('Outlines'))
}

/** Pictures the page's list names but the page never draws. Left alone whenever
 *  that cannot be told for certain. */
function pruneUnusedPictures(page: PDFPage): void {
  const { node } = page
  const { context } = node
  const resources = node.lookupMaybe(N('Resources'), PDFDict)
  const pictures = resources?.lookupMaybe(N('XObject'), PDFDict)
  if (!resources || !pictures || pictures.keys().length === 0) return

  const contents = node.lookup(N('Contents'))
  const parts = contents instanceof PDFArray ? contents.asArray().map((c) => context.lookup(c)) : [contents]
  let drawn = ''
  for (const part of parts) {
    if (!(part instanceof PDFRawStream)) return
    try {
      const bytes = decodePDFRawStream(part).decode()
      for (let i = 0; i < bytes.length; i += 8192) drawn += String.fromCharCode(...bytes.subarray(i, i + 8192))
    } catch {
      return
    }
    drawn += '\n'
  }
  // A drawing inside a drawing may borrow the page's list.
  for (const ref of pictures.values()) {
    const o = context.lookup(ref)
    if (o instanceof PDFStream && o.dict.get(N('Subtype')) === N('Form') && !o.dict.get(N('Resources'))) return
  }
  const names = new Set(drawn.match(/\/[^\s/<>[\](){}%]+/g) ?? [])
  const left = pictures.entries().filter(([k]) => names.has(k.asString()) || k.asString().includes('#'))
  if (left.length === pictures.keys().length) return
  // A copy: another kept page may share this list and draw the others.
  const ownPictures = PDFDict.withContext(context)
  for (const [k, v] of left) ownPictures.set(k, v)
  const own = resources.clone(context)
  own.set(N('XObject'), ownPictures)
  node.set(N('Resources'), own)
}
