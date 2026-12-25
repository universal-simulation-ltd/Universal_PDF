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
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFStream, PDFString,
  type PDFObject, type PDFPage,
} from 'pdf-lib'
import { ResourcePruner } from './pdfResources.ts'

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
  // And any page that is in the file but not in the document: some makers write
  // a linked page twice, and the spare says all the page does.
  const staying = new Set<PDFRef>(pdf.getPages().map((p) => p.ref))
  const annotsOf = (page: PDFDict) => {
    const annots = page.lookup(N('Annots'))
    return annots instanceof PDFArray ? annots.asArray() : []
  }
  const theirs: PDFDict[] = removed.map((p) => p.node)
  for (const [ref, o] of context.enumerateIndirectObjects()) {
    if (staying.has(ref) || !(o instanceof PDFDict) || o.get(N('Type')) !== N('Page')) continue
    gone.add(ref)
    theirs.push(o)
  }
  const kept = new Set<PDFObject>()
  for (const page of pdf.getPages()) {
    for (const a of annotsOf(page.node)) {
      kept.add(a)
      const annot = context.lookup(a)
      if (annot instanceof PDFDict && annot.has(N('P'))) annot.set(N('P'), page.ref)
    }
  }
  // The notes and form boxes on those pages, whether or not they say which page
  // they are on.
  for (const page of theirs) for (const a of annotsOf(page)) if (a instanceof PDFRef && !kept.has(a)) gone.add(a)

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
  attempt(() => pruneLinks(pdf, gone))
  attempt(() => pruneThreads(pdf, gone), () => pdf.catalog.delete(N('Threads')))
  attempt(() => pruneNamedPlaces(pdf, gone))
  attempt(() => pruneStructure(pdf, gone), () => pdf.catalog.delete(N('StructTreeRoot')))
  // Left alone when it can't be told for certain what a page draws.
  const pruner = new ResourcePruner()
  for (const page of pdf.getPages()) attempt(() => pruner.page(page))

  sweep(pdf, { stop: onRemoved })
}

/**
 * Drop every object nothing in the document leads to any more, and say which
 * are left. `stop`: never follow these. `dryRun`: only say.
 */
export function sweep(pdf: PDFDocument, options: { stop?: (o: PDFObject) => boolean; dryRun?: boolean } = {}): Set<PDFRef> {
  const { context } = pdf
  const used = new Set<PDFRef>()
  const seen = new Set<PDFObject>()
  const queue: (PDFObject | undefined)[] = [context.trailerInfo.Root, context.trailerInfo.Info, context.trailerInfo.ID, context.trailerInfo.Encrypt]
  while (queue.length > 0) {
    const o = queue.pop()
    if (!o) continue
    if (o instanceof PDFRef) {
      if (used.has(o) || options.stop?.(o)) continue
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
  if (!options.dryRun) {
    for (const [ref] of [...context.enumerateIndirectObjects()]) if (!used.has(ref)) context.delete(ref)
  }
  return used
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

const textOf = (o: PDFObject | undefined) =>
  o instanceof PDFString || o instanceof PDFHexString || o instanceof PDFName ? o.decodeText() : null

function leadsTo(pdf: PDFDocument, place: PDFObject | undefined, pages: Set<PDFRef>): boolean {
  let dest = place instanceof PDFRef ? pdf.context.lookup(place) : place
  if (dest instanceof PDFDict) dest = dest.lookup(N('D'))
  const page = dest instanceof PDFArray ? dest.get(0) : undefined
  return page instanceof PDFRef && pages.has(page)
}

/** The document's named places, which links and bookmarks may use instead of
 *  the page itself. */
export function namedPlaces(pdf: PDFDocument): Map<string, PDFObject> {
  const { catalog } = pdf
  const named = new Map<string, PDFObject>()
  const walk = (node: PDFObject | undefined, depth = 0) => {
    if (!(node instanceof PDFDict) || depth > 50) return
    const pairs = node.lookup(N('Names'))
    for (let i = 0; pairs instanceof PDFArray && i + 1 < pairs.size(); i += 2) {
      const name = textOf(pairs.lookup(i))
      if (name !== null) named.set(name, pairs.get(i + 1))
    }
    const kids = node.lookup(N('Kids'))
    for (let i = 0; kids instanceof PDFArray && i < kids.size(); i++) walk(kids.lookup(i), depth + 1)
  }
  const names = catalog.lookup(N('Names'))
  if (names instanceof PDFDict) walk(names.lookup(N('Dests')))
  const old = catalog.lookup(N('Dests'))
  if (old instanceof PDFDict) for (const [k, v] of old.entries()) named.set(k.decodeText(), v)
  return named
}

/** Links to a page that went: they do nothing now, and can name it. */
function pruneLinks(pdf: PDFDocument, gone: Set<PDFRef>): void {
  const named = namedPlaces(pdf)
  const nowhere = (dest: PDFObject | undefined) => {
    const name = textOf(dest instanceof PDFRef ? pdf.context.lookup(dest) : dest)
    return leadsTo(pdf, name !== null ? named.get(name) : dest, gone)
  }
  for (const page of pdf.getPages()) {
    const annots = page.node.lookup(N('Annots'))
    for (const a of annots instanceof PDFArray ? annots.asArray() : []) {
      const annot = pdf.context.lookup(a)
      if (!(annot instanceof PDFDict)) continue
      if (nowhere(annot.get(N('Dest')))) annot.delete(N('Dest'))
      const action = annot.lookup(N('A'))
      if (action instanceof PDFDict && nowhere(action.get(N('D')))) annot.delete(N('A'))
    }
  }
}

/** Articles that were only on pages that went. */
function pruneThreads(pdf: PDFDocument, gone: Set<PDFRef>): void {
  const threads = pdf.catalog.lookup(N('Threads'))
  if (!(threads instanceof PDFArray)) return
  const left = threads.asArray().filter((t) => {
    const thread = pdf.context.lookup(t)
    if (!(thread instanceof PDFDict)) return false
    const seen = new Set<PDFObject>()
    for (let bead = thread.lookup(N('F')); bead instanceof PDFDict && !seen.has(bead); bead = bead.lookup(N('N'))) {
      seen.add(bead)
      const on = bead.get(N('P'))
      if (on instanceof PDFRef && !gone.has(on)) return true
    }
    return false
  })
  if (left.length > 0) pdf.catalog.set(N('Threads'), pdf.context.obj(left))
  else pdf.catalog.delete(N('Threads'))
}

/** Named places on a page that went: the name is often its heading. */
function pruneNamedPlaces(pdf: PDFDocument, gone: Set<PDFRef>): void {
  const { catalog, context } = pdf
  const old = catalog.lookup(N('Dests'))
  if (old instanceof PDFDict) for (const [k, v] of old.entries()) if (leadsTo(pdf, v, gone)) old.delete(k)
  const names = catalog.lookup(N('Names'))
  const tree = names instanceof PDFDict ? names.lookup(N('Dests')) : undefined
  if (!(names instanceof PDFDict) || !(tree instanceof PDFDict)) return
  // One flat list in place of the tree, whose branches repeat names as limits.
  const pairs: [PDFObject, PDFObject][] = []
  let cut = false
  const walk = (node: PDFObject | undefined, depth = 0) => {
    if (!(node instanceof PDFDict) || depth > 50) return
    const list = node.lookup(N('Names'))
    for (let i = 0; list instanceof PDFArray && i + 1 < list.size(); i += 2) {
      if (leadsTo(pdf, list.get(i + 1), gone)) cut = true
      else pairs.push([list.get(i), list.get(i + 1)])
    }
    const kids = node.lookup(N('Kids'))
    for (let i = 0; kids instanceof PDFArray && i < kids.size(); i++) walk(kids.lookup(i), depth + 1)
  }
  walk(tree)
  if (cut) names.set(N('Dests'), context.obj({ Names: pairs.flat() }))
}

/** The accessibility tree's parts that were only about a page that went: they
 *  can spell out its words. */
function pruneStructure(pdf: PDFDocument, gone: Set<PDFRef>): void {
  const { catalog, context } = pdf
  const root = catalog.lookup(N('StructTreeRoot'))
  if (!(root instanceof PDFDict)) return
  const visited = new Set<PDFObject>()
  /** False when nothing under this is on a page that stays. */
  const keep = (o: PDFObject, page: PDFObject | undefined): boolean => {
    const d = context.lookup(o)
    if (d instanceof PDFNumber) return !(page instanceof PDFRef && gone.has(page))
    if (!(d instanceof PDFDict) || visited.has(d)) return true
    visited.add(d)
    const on = d.get(N('Pg')) ?? page
    const object = d.get(N('Obj'))
    if (object instanceof PDFRef && gone.has(object)) return false
    const k = d.get(N('K'))
    if (!k) return !(on instanceof PDFRef && gone.has(on))
    const list = context.lookup(k)
    const kids = list instanceof PDFArray ? list.asArray() : [k]
    const left = kids.filter((kid) => keep(kid, on))
    if (left.length === 0 && kids.length > 0) {
      if (o instanceof PDFRef) gone.add(o)
      return false
    }
    // It has parts on both: what it says as a whole can't be split.
    if (left.length < kids.length) {
      for (const key of ['ActualText', 'Alt', 'E', 'T']) d.delete(N(key))
      if (on instanceof PDFRef && gone.has(on)) d.delete(N('Pg'))
      d.set(N('K'), context.obj(left))
    }
    return true
  }
  const k = root.get(N('K'))
  if (!k) return
  const list = context.lookup(k)
  const left = (list instanceof PDFArray ? list.asArray() : [k]).filter((kid) => keep(kid, undefined))
  if (left.length === 0) catalog.delete(N('StructTreeRoot'))
  else root.set(N('K'), context.obj(left))
  root.delete(N('IDTree'))
}

/** Bookmarks to a page that went, unless one under them still leads somewhere. */
function pruneOutline(pdf: PDFDocument, gone: Set<PDFRef>): void {
  const { context, catalog } = pdf
  const root = catalog.lookupMaybe(N('Outlines'), PDFDict)
  if (!root) return

  const named = namedPlaces(pdf)
  const leadsNowhere = (item: PDFDict): boolean => {
    let dest: PDFObject | undefined = item.lookup(N('Dest'))
    if (!dest) dest = item.lookupMaybe(N('A'), PDFDict)?.lookup(N('D'))
    const name = textOf(dest)
    if (name !== null) dest = named.get(name)
    return leadsTo(pdf, dest, gone)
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
