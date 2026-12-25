// The file rebuilt after something is blacked out: the awkward documents, and
// the other things done with pages.
//
//   npm run test:redacted

import assert from 'node:assert/strict'
import test from 'node:test'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } from 'pdf-lib'
import { rebuildRedacted } from '../src/lib/pdfRedacted.ts'
import { dropLeftovers, keepInherited } from '../src/lib/pdfLeftovers.ts'
import { encryptPdf } from '../src/lib/pdfEncrypt.ts'
import { KEPT, SECRETS, linksOnPageOne, pageObjects, sampleDocument, wholeFile } from '../e2e/whole-file.mjs'

const N = (s) => PDFName.of(s)
// The smallest JPEG that will do: one grey pixel.
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AR//Z', 'base64'))

async function redact(bytes, pages) {
  const pictured = []
  const pdf = await rebuildRedacted(bytes, new Set(pages), async (i) => {
    pictured.push(i)
    return { jpeg: JPEG, width: 300, height: 400 }
  })
  return { bytes: await pdf.save(), pictured }
}
const secretsIn = (all) => Object.values(SECRETS).filter((w) => all.includes(w))

/** Two pages, `draw` given the document and both. */
async function two(draw) {
  const pdf = await PDFDocument.create()
  const pages = [pdf.addPage([300, 400]), pdf.addPage([300, 400])]
  await draw(pdf, ...pages)
  return pdf.save()
}

test('nothing of the page is left, and the links still lead to it', async () => {
  const { bytes, pictured } = await redact(await sampleDocument(), [2])
  const all = await wholeFile(bytes)
  assert.deepEqual(secretsIn(all), [])
  for (const w of KEPT) assert.ok(all.includes(w), w)
  assert.deepEqual(pictured, [2])
  assert.equal(await pageObjects(bytes), 4)
  assert.deepEqual(await linksOnPageOne(bytes), [2, 2, 2, 'https://example.com/kept', 1, 3])
})

test('a drawing cut in two by page size: the other half becomes a picture too', async () => {
  const src = await two((pdf, a, b) => {
    const stream = pdf.context.register(pdf.context.stream('BT (LEFT) Tj (RIGHTSIDE) Tj ET'))
    a.node.set(N('Contents'), stream)
    b.node.set(N('Contents'), stream)
    b.setCropBox(150, 0, 150, 400)
    a.setCropBox(0, 0, 150, 400)
  })
  const { bytes, pictured } = await redact(src, [1])
  assert.deepEqual(pictured, [0, 1])
  assert.ok(!(await wholeFile(bytes)).includes('RIGHTSIDE'))
})

test('a wide drawing placed twice: the other half becomes a picture too', async () => {
  const src = await two((pdf, a, b) => {
    const form = pdf.context.register(pdf.context.stream('BT (RIGHTSIDE) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 600, 400], Resources: {} }))
    for (const [p, x] of [[a, 0], [b, -300]]) {
      p.node.setXObject(N('Wide'), form)
      p.node.set(N('Contents'), pdf.context.register(pdf.context.stream(`q 1 0 0 1 ${x} 0 cm /Wide Do Q`)))
    }
  })
  const { bytes, pictured } = await redact(src, [1])
  assert.deepEqual(pictured, [0, 1])
  assert.ok(!(await wholeFile(bytes)).includes('RIGHTSIDE'))
})

test('a letterhead on every page leaves the other pages as they were', async () => {
  const src = await two(async (pdf, a, b) => {
    const logo = pdf.context.register(pdf.context.stream('BT (LETTERHEAD) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 300, 400], Resources: {} }))
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    for (const p of [a, b]) {
      p.drawText('hello', { font, x: 10, y: 10 })
      p.node.setXObject(N('Logo'), logo)
      p.node.addContentStream(pdf.context.register(pdf.context.stream('/Logo Do')))
    }
  })
  const { bytes, pictured } = await redact(src, [1])
  assert.deepEqual(pictured, [1])
  assert.ok((await wholeFile(bytes)).includes('LETTERHEAD'))
})

test('a page whose drawing cannot be read becomes a picture', async () => {
  const src = await two((pdf, a) => {
    a.node.set(N('Contents'), pdf.context.register(PDFRawStream.of(pdf.context.obj({ Filter: 'NoSuchFilter' }), new Uint8Array([1, 2, 3]))))
  })
  assert.deepEqual((await redact(src, [1])).pictured, [0, 1])
})

test('default colours, and drawings inside drawings, are kept; what is unused goes', async () => {
  const src = await two((pdf, a) => {
    const { context } = pdf
    const form = (text, resources) => context.register(context.stream(text, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9], ...(resources && { Resources: resources }) }))
    const inner = form('(INNER) Tj')
    const outer = form('/In Do')
    a.node.set(N('Contents'), context.register(context.stream('/Out Do')))
    a.node.set(N('Resources'), context.obj({
      ColorSpace: { DefaultRGB: ['ICCBased', context.register(context.stream('PROFILE'))], Other: ['ICCBased', context.register(context.stream('UNUSED1'))] },
      XObject: { Out: outer, In: inner, No: form('UNUSED2') },
    }))
  })
  const all = await wholeFile((await redact(src, [1])).bytes)
  for (const w of ['INNER', 'PROFILE']) assert.ok(all.includes(w), w)
  for (const w of ['UNUSED1', 'UNUSED2']) assert.ok(!all.includes(w), w)
})

test('a layer that was off stays off, without its name', async () => {
  const src = await two((pdf, a) => {
    const { context } = pdf
    const layer = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('LAYERNAME') }))
    a.node.set(N('Contents'), context.register(context.stream('/OC /L BDC (x) Tj EMC')))
    a.node.set(N('Resources'), context.obj({ Properties: { L: layer } }))
    pdf.catalog.set(N('OCProperties'), context.obj({ OCGs: [layer], D: { OFF: [layer] } }))
  })
  const { bytes } = await redact(src, [1])
  assert.ok(!(await wholeFile(bytes)).includes('LAYERNAME'))
  const pdf = await PDFDocument.load(bytes)
  const off = pdf.catalog.lookup(N('OCProperties'), PDFDict).lookup(N('D'), PDFDict).lookup(N('OFF'), PDFArray)
  assert.equal(off.size(), 1)
})

test('a hidden form box, a pinned file and a password are not carried over', async () => {
  const src = await two((pdf, a) => {
    const { context } = pdf
    const widget = (extra) => a.node.addAnnot(context.register(context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', Rect: [0, 0, 9, 9], ...extra })))
    widget({ F: 2, V: PDFString.of('HIDDENBOX') })
    widget({ Ff: 8192, V: PDFString.of('PASSWORD') })
    widget({ V: PDFString.of('SEEN') })
    a.node.addAnnot(context.register(context.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 9, 9], FS: { EF: { F: context.register(context.stream('PINNED')) } } })))
  })
  const all = await wholeFile((await redact(src, [1])).bytes)
  for (const w of ['HIDDENBOX', 'PASSWORD', 'PINNED']) assert.ok(!all.includes(w), w)
  assert.ok(all.includes('SEEN'))
})

test('taking the page out leaves nothing of it either', async () => {
  const pdf = await PDFDocument.load(await sampleDocument(), { updateMetadata: false })
  pdf.getPages().forEach(keepInherited)
  const third = pdf.getPage(2)
  pdf.removePage(2)
  dropLeftovers(pdf, [third])
  const all = await wholeFile(await pdf.save())
  // The document's own details and attachments belong to the whole document,
  // and an article is named once for all its pages.
  const whole = ['ZQDETAILS', 'ZQMETADATA', 'ZQATTACHED', 'ZQTHREAD', 'ZQNEXT']
  assert.deepEqual(secretsIn(all).filter((w) => !whole.includes(w)), [])
  for (const w of KEPT) assert.ok(all.includes(w), w)
})

test('locking a redacted file adds nothing back', async () => {
  const { bytes } = await redact(await sampleDocument(), [2])
  assert.deepEqual(secretsIn(await wholeFile(bytes)), [])
  // Encryption writes the objects it is given: one per object, none new.
  const count = async (b) => [...(await PDFDocument.load(b, { ignoreEncryption: true })).context.enumerateIndirectObjects()].length
  const locked = (await encryptPdf(bytes, 'made-up')).bytes
  assert.ok((await count(locked)) <= (await count(bytes)) + 1)
})

test('a file that holds a linked page twice: taking it out takes both', async () => {
  // What `copyPages` writes: links lead to a second copy of the page.
  const from = await PDFDocument.load(await sampleDocument())
  const doubled = await PDFDocument.create()
  for (const page of await doubled.copyPages(from, from.getPageIndices())) doubled.addPage(page)
  const src = await doubled.save()
  assert.ok((await pageObjects(src)) > 4)

  const pdf = await PDFDocument.load(src, { updateMetadata: false })
  pdf.getPages().forEach(keepInherited)
  const third = pdf.getPage(2)
  pdf.removePage(2)
  dropLeftovers(pdf, [third])
  const bytes = await pdf.save()
  const all = await wholeFile(bytes)
  assert.equal(await pageObjects(bytes), 3)
  assert.ok(!all.includes('ZQBODY') && !all.includes('ZQANSWER'))
  for (const w of KEPT) assert.ok(all.includes(w), w)
  assert.equal((await PDFDocument.load(bytes)).getPage(0).node.Annots().size(), 6)

  const redacted = await redact(src, [2])
  assert.deepEqual(secretsIn(await wholeFile(redacted.bytes)), [])
  assert.equal(await pageObjects(redacted.bytes), 4)
})
