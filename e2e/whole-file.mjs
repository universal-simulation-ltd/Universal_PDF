// A made-up document that says something in every place a PDF can say it, and a
// reader that finds words anywhere in a file: page text, form answers, notes,
// bookmarks, the accessibility tree, attachments, however they are packed.

import { PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFStream, PDFString, PDFDict, PDFRef, decodePDFRawStream } from 'pdf-lib'

const N = (s) => PDFName.of(s)

/** Everything in the file as text, for looking words up in. */
export async function wholeFile(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const texts = [Buffer.from(bytes).toString('latin1')]
  const hexes = (s) => (s.match(/<[0-9A-Fa-f\s]{4,}>/g) ?? []).forEach((h) => {
    const b = Buffer.from(h.replace(/[<>\s]/g, ''), 'hex')
    texts.push(b.toString('latin1'), Buffer.from(b).swap16Safe())
  })
  for (const [, o] of pdf.context.enumerateIndirectObjects()) {
    const written = o instanceof PDFStream ? o.dict.toString() : o.toString()
    texts.push(written)
    hexes(written)
    if (!(o instanceof PDFRawStream)) continue
    let data
    try {
      data = Buffer.from(decodePDFRawStream(o).decode())
    } catch {
      data = Buffer.from(o.contents) // a picture
    }
    const s = data.toString('latin1')
    texts.push(s, Buffer.from(data).swap16Safe(), data.subarray(1).swap16Safe())
    hexes(s)
  }
  return texts.join('\n')
}
// UTF-16 with the high byte first, whatever the length.
Buffer.prototype.swap16Safe = function () {
  const even = Buffer.from(this.subarray(0, this.length - (this.length % 2)))
  return even.swap16().toString('utf16le')
}

/** The page the file is about to lose, in every place that can repeat it. */
export const SECRETS = {
  'the page itself': 'ZQBODY',
  'a form answer on it': 'ZQANSWER',
  'a note on it': 'ZQNOTE',
  'its thumbnail': 'ZQTHUMB',
  'a bookmark to it': 'ZQBOOKMARK',
  'a named place on it': 'ZQPLACE',
  'the accessibility tree': 'ZQTREE',
  'an article thread': 'ZQTHREAD',
  'an attachment': 'ZQATTACHED',
  'the document details': 'ZQDETAILS',
  'the document metadata': 'ZQMETADATA',
  'a shared list of drawings': 'ZQDRAWING',
  'a shared list of notes to the drawing': 'ZQPROPERTY',
  "a link's next step": 'ZQNEXT',
  'something nothing leads to': 'ZQLOOSE',
}
export const KEPT = ['KEEPONE', 'KEEPTWO', 'KEEPFOUR', 'KEEPSHARED']

/** Four pages; the third is the one to black out. */
export async function sampleDocument() {
  const pdf = await PDFDocument.create()
  const { context, catalog } = pdf
  const obj = (o) => context.obj(o)
  const reg = (o) => context.register(o instanceof Object && o.constructor === Object ? obj(o) : o)
  const text = (s) => PDFHexString.fromText(s)
  const words = ['KEEPONE contents', 'KEEPTWO', 'ZQBODY', 'KEEPFOUR']
  const pages = words.map((w) => {
    const page = pdf.addPage([595, 842])
    page.drawText(w, { x: 60, y: 700, size: 24 })
    return page
  })
  const [one, two, three, four] = pages

  const form = pdf.getForm()
  const own = form.createTextField('own')
  own.setText('ZQANSWER')
  own.addToPage(three, { x: 60, y: 500, width: 200, height: 24 })
  const shared = form.createTextField('shared')
  shared.setText('KEEPSHARED')
  for (const p of [two, three]) shared.addToPage(p, { x: 60, y: 400, width: 200, height: 24 })

  // One list of drawings, used by every page, holding one only page 3 draws.
  const drawing = reg(context.stream('BT (ZQDRAWING) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], Resources: {} }))
  const property = reg({ Note: PDFString.of('ZQPROPERTY') })
  for (const p of pages) {
    p.node.setXObject(N('Drawing'), drawing)
    p.node.Resources().set(N('Properties'), obj({ Note: property }))
  }

  const add = (page, annot) => {
    const ref = reg(annot)
    page.node.addAnnot(ref)
    return ref
  }
  const note = add(three, { Type: 'Annot', Subtype: 'Text', Rect: [300, 300, 320, 320], Contents: text('ZQNOTE'), P: three.ref })
  add(two, { Type: 'Annot', Subtype: 'Text', Rect: [300, 300, 320, 320], Contents: text('a reply'), IRT: note, P: two.ref })
  // The contents page: four ways to lead to page 3, and one each to 2 and 4.
  const link = (y, extra) => add(one, { Type: 'Annot', Subtype: 'Link', Rect: [60, y, 200, y + 20], Border: [0, 0, 0], ...extra })
  link(600, { Dest: [three.ref, 'Fit'] })
  link(570, { A: { S: 'GoTo', D: [three.ref, 'XYZ', 0, 700, 0], Next: { S: 'JavaScript', JS: PDFString.of('ZQNEXT') } } })
  link(540, { Dest: PDFString.of('ZQPLACE') })
  link(510, { A: { S: 'URI', URI: PDFString.of('https://example.com/kept'), Next: { S: 'GoTo', D: [three.ref, 'Fit'] } } })
  link(480, { Dest: [two.ref, 'Fit'] })
  link(450, { A: { S: 'GoTo', D: [four.ref, 'Fit'] } })

  three.node.set(N('Thumb'), reg(context.stream('ZQTHUMB', { Width: 7, Height: 1, ColorSpace: 'DeviceGray', BitsPerComponent: 8 })))
  catalog.set(N('Names'), obj({
    Dests: { Names: [PDFString.of('ZQPLACE'), [three.ref, 'Fit']] },
    EmbeddedFiles: { Names: [PDFString.of('a.txt'), { Type: 'Filespec', F: PDFString.of('a.txt'), EF: { F: reg(context.flateStream('ZQATTACHED', { Type: 'EmbeddedFile' })) } }] },
  }))
  const outline = context.nextRef()
  const item = reg({ Title: text('ZQBOOKMARK'), Parent: outline, Dest: [three.ref, 'Fit'] })
  context.assign(outline, obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }))
  catalog.set(N('Outlines'), outline)

  const tree = context.nextRef()
  const part = reg({ Type: 'StructElem', S: 'P', P: tree, Pg: three.ref, K: 0, ActualText: text('ZQTREE') })
  context.assign(tree, obj({ Type: 'StructTreeRoot', K: [part], ParentTree: { Nums: [2, [part]] } }))
  catalog.set(N('StructTreeRoot'), tree)
  three.node.set(N('StructParents'), obj(2))

  const [thread, beadA, beadB] = [context.nextRef(), context.nextRef(), context.nextRef()]
  context.assign(thread, obj({ Type: 'Thread', F: beadA, I: { Title: text('ZQTHREAD') } }))
  context.assign(beadA, obj({ Type: 'Bead', T: thread, N: beadB, V: beadB, P: two.ref, R: [0, 0, 9, 9] }))
  context.assign(beadB, obj({ Type: 'Bead', T: thread, N: beadA, V: beadA, P: three.ref, R: [0, 0, 9, 9] }))
  catalog.set(N('Threads'), obj([thread]))
  two.node.set(N('B'), obj([beadA]))
  three.node.set(N('B'), obj([beadB]))

  pdf.setTitle('ZQDETAILS')
  catalog.set(N('Metadata'), reg(context.stream('<x>ZQMETADATA</x>', { Type: 'Metadata', Subtype: 'XML' })))
  reg({ Old: PDFString.of('ZQLOOSE') })
  return pdf.save()
}

/** Which page each link on page 1 leads to (0-based), or its web address. */
export async function linksOnPageOne(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const pages = pdf.getPages()
  const annots = pages[0].node.Annots()?.asArray() ?? []
  return annots.map((a) => {
    const d = pdf.context.lookup(a, PDFDict)
    const action = d.lookup(N('A'))
    if (action?.lookup(N('URI'))) return action.lookup(N('URI')).decodeText()
    const dest = d.lookup(N('Dest')) ?? action?.lookup(N('D'))
    const to = dest?.get?.(0)
    return to instanceof PDFRef ? pages.findIndex((p) => p.ref === to) : null
  })
}

/** Page objects in the file, which should be as many as its pages. */
export async function pageObjects(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  return [...pdf.context.enumerateIndirectObjects()].filter(([, o]) => o instanceof PDFDict && o.lookup(N('Type')) === N('Page')).length
}

/** Two pages; the first leads to the second (`XVSECRET`) one way only. */
export async function linkedPages(how) {
  const pdf = await PDFDocument.create()
  const { context, catalog } = pdf
  const [one, two] = ['KEEPONE', 'XVSECRET'].map((words) => {
    const page = pdf.addPage([595, 842])
    page.drawText(words, { x: 60, y: 700, size: 24 })
    return page
  })
  const link = (extra) => one.node.addAnnot(context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 600, 200, 620], ...extra })))
  if (how === 'Dest') link({ Dest: [two.ref, 'Fit'] })
  if (how === 'GoTo') link({ A: { S: 'GoTo', D: [two.ref, 'Fit'] } })
  if (how === 'named destination') {
    link({ Dest: PDFString.of('XVPLACE') })
    catalog.set(N('Names'), context.obj({ Dests: { Names: [PDFString.of('XVPLACE'), [two.ref, 'Fit']] } }))
  }
  if (how === 'outline') {
    const outline = context.nextRef()
    const item = context.register(context.obj({ Title: PDFHexString.fromText('XVTITLE'), Parent: outline, Dest: [two.ref, 'Fit'] }))
    context.assign(outline, context.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }))
    catalog.set(N('Outlines'), outline)
  }
  return pdf.save()
}
export const LINKED = ['Dest', 'GoTo', 'named destination', 'outline']
export const LINKED_SECRETS = ['XVSECRET', 'XVPLACE', 'XVTITLE']
