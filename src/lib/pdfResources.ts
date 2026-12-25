// What a page really draws with. A page lists its pictures, fonts and patterns
// by name, and some makers hand every page the same list, so the list can hold
// things only another page uses. This cuts it down to the names the page's own
// drawing mentions, going into drawings inside drawings the same way.

import {
  PDFArray, PDFContentStream, PDFDict, PDFName, PDFRawStream, PDFStream, decodePDFRawStream,
  type PDFObject, type PDFPage,
} from 'pdf-lib'

const N = (s: string) => PDFName.of(s)

/** Thrown when a drawing can't be read, so what it uses is unknown. */
export class Unreadable extends Error {}

export function streamText(stream: PDFObject | undefined): string {
  let bytes: Uint8Array
  if (stream instanceof PDFContentStream) bytes = stream.getUnencodedContents()
  else if (stream instanceof PDFRawStream) {
    try {
      bytes = decodePDFRawStream(stream).decode()
    } catch {
      throw new Unreadable('a drawing could not be read')
    }
  } else throw new Unreadable('not a drawing')
  let out = ''
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return out
}

/** Every /Name written in a drawing. More than it uses, never fewer. */
export function namesIn(text: string): PDFName[] {
  return (text.match(/\/[^\s\0/<>[\](){}%]+/g) ?? []).map((m) => PDFName.of(m.slice(1)))
}

const isForm = (o: PDFObject | undefined): o is PDFStream => o instanceof PDFStream && o.dict.lookup(N('Subtype')) === N('Form')

const isLayer = (o: PDFObject | undefined) =>
  o instanceof PDFDict && (o.lookup(N('Type')) === N('OCG') || o.lookup(N('Type')) === N('OCMD'))

/** Used without being named. */
const DEFAULT_COLOURS = new Set(['DefaultGray', 'DefaultRGB', 'DefaultCMYK'].map(N))

/** Entries on a picture or drawing that say something beyond how it looks. */
const ASIDES = ['Metadata', 'PieceInfo', 'StructParent', 'StructParents', 'AF', 'OPI', 'Ref', 'LastModified', 'Alternates', 'ID', 'Measure', 'PtData']

export interface PruneOptions {
  /** Also drop the asides above, and notes in the drawing that are not layers.
   *  For a redacted file. */
  strict?: boolean
}

/** One per document, so a drawing several pages share is done once. */
export class ResourcePruner {
  private done = new Set<PDFObject>()
  private options: PruneOptions
  constructor(options: PruneOptions = {}) {
    this.options = options
  }

  /** @throws Unreadable, with the page only partly done. */
  page(page: PDFPage): void {
    const { node } = page
    const contents = node.lookup(N('Contents'))
    const parts = contents instanceof PDFArray ? contents.asArray().map((c) => node.context.lookup(c)) : contents ? [contents] : []
    const resources = node.lookup(N('Resources'))
    if (resources instanceof PDFDict) node.set(N('Resources'), this.cut(resources, parts.map(streamText)))
  }

  /** A drawing with a list of its own: an annotation's look, or a pattern. */
  form(o: PDFObject | undefined): void {
    if (!(o instanceof PDFStream) || this.done.has(o)) return
    this.once(o, () => {
      this.tidy(o)
      const resources = o.dict.lookup(N('Resources'))
      if (resources instanceof PDFDict) o.dict.set(N('Resources'), this.cut(resources, [streamText(o)]))
    })
  }

  /** Marked before the work, as drawings can contain each other; unmarked if it
   *  fails, so the next page to use it is told as well. */
  private once(o: PDFObject, work: () => void): void {
    this.done.add(o)
    try {
      work()
    } catch (e) {
      this.done.delete(o)
      throw e
    }
  }

  private tidy(o: PDFStream): void {
    if (this.options.strict) for (const key of ASIDES) o.dict.delete(N(key))
  }

  /** A copy of `resources` with only what `drawings` name. */
  private cut(resources: PDFDict, drawings: string[]): PDFDict {
    const { context } = resources
    const category = (key: string) => {
      const d = resources.lookup(N(key))
      return d instanceof PDFDict ? d : undefined
    }
    const names = new Set<PDFName>()
    // A drawing, or a drawn font, without a list of its own borrows this one,
    // so what it mentions counts too.
    const borrowed = new Set<PDFObject>()
    const queue = [...drawings]
    const borrow = (o: PDFObject | undefined) => {
      if (!o || borrowed.has(o)) return
      borrowed.add(o)
      queue.push(streamText(o))
    }
    while (queue.length > 0) {
      const found = namesIn(queue.pop()!)
      for (const name of found) names.add(name)
      for (const name of found) {
        for (const o of [category('XObject')?.lookup(name), category('Pattern')?.lookup(name)]) {
          if (o instanceof PDFStream && (isForm(o) || (o as PDFStream).dict.has(N('PatternType'))) && !o.dict.has(N('Resources'))) borrow(o)
        }
        const font = category('Font')?.lookup(name)
        const glyphs = font instanceof PDFDict && !font.has(N('Resources')) ? font.lookup(N('CharProcs')) : undefined
        if (glyphs instanceof PDFDict) for (const g of glyphs.values()) borrow(context.lookup(g))
      }
    }

    const own = PDFDict.withContext(context)
    for (const [key, value] of resources.entries()) {
      const list = context.lookup(value)
      if (!(list instanceof PDFDict)) {
        own.set(key, value)
        continue
      }
      const left = PDFDict.withContext(context)
      for (const [name, item] of list.entries()) {
        if (!names.has(name) && !DEFAULT_COLOURS.has(name)) continue
        if (this.options.strict && key === N('Properties') && !isLayer(context.lookup(item))) continue
        left.set(name, item)
      }
      if (left.keys().length > 0) own.set(key, left)
    }
    // And down into what is left.
    const kept = (key: string) => {
      const d = own.lookup(N(key))
      return d instanceof PDFDict ? d.values().map((v) => context.lookup(v)) : []
    }
    for (const o of kept('XObject')) {
      if (isForm(o)) this.form(o)
      else if (o instanceof PDFStream) {
        this.tidy(o)
        const mask = o.dict.lookup(N('SMask'))
        if (mask instanceof PDFStream) this.tidy(mask)
      }
    }
    for (const o of kept('Pattern')) {
      this.form(o)
      if (o instanceof PDFDict) this.state(o.lookup(N('ExtGState')))
    }
    for (const o of kept('ExtGState')) this.state(o)
    for (const o of kept('Font')) this.drawnFont(o)
    return own
  }

  private state(o: PDFObject | undefined): void {
    if (!(o instanceof PDFDict)) return
    const mask = o.lookup(N('SMask'))
    if (mask instanceof PDFDict) this.form(mask.lookup(N('G')))
    const font = o.lookup(N('Font'))
    if (font instanceof PDFArray) this.drawnFont(font.lookup(0))
  }

  private drawnFont(o: PDFObject | undefined): void {
    if (!(o instanceof PDFDict) || this.done.has(o)) return
    this.once(o, () => {
      const resources = o.lookup(N('Resources'))
      const glyphs = o.lookup(N('CharProcs'))
      if (!(resources instanceof PDFDict) || !(glyphs instanceof PDFDict)) return
      o.set(N('Resources'), this.cut(resources, glyphs.values().map((g) => streamText(o.context.lookup(g)))))
    })
  }
}
