// A page taken out of a PDF takes its content with it.
//
//   npm run test:leftovers

import assert from 'node:assert/strict'
import test from 'node:test'
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from 'pdf-lib'
import { dropLeftovers, keepInherited } from '../src/lib/pdfLeftovers.ts'

const N = (s) => PDFName.of(s)

/** Everything readable in a saved file: page text, form answers, bookmarks. */
async function insides(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  let all = ''
  for (const [, o] of pdf.context.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream) {
      const s = Buffer.from(decodePDFRawStream(o).decode()).toString('latin1')
      all += s + (s.match(/<([0-9A-F]+)> Tj/g) ?? []).map((m) => Buffer.from(m.slice(1, -4), 'hex')).join(' ')
    }
    all += o instanceof PDFStream ? o.dict.toString() : o.toString()
  }
  // Hex strings hold their text as UTF-16.
  return all + (all.match(/<FEFF[0-9A-F]+>/gi) ?? []).map((h) => PDFHexString.of(h.slice(1, -1)).decodeText()).join(' ')
}

async function take(bytes, keep) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const pages = pdf.getPages()
  pages.forEach(keepInherited)
  for (let i = pages.length - 1; i >= 0; i--) pdf.removePage(i)
  for (const i of keep) pdf.addPage(pages[i])
  dropLeftovers(pdf, pages.filter((_, i) => !keep.includes(i)))
  return pdf.save()
}

async function sample() {
  const pdf = await PDFDocument.create()
  const form = pdf.getForm()
  const items = []
  for (let i = 1; i <= 3; i++) {
    const page = pdf.addPage([300, 400])
    page.drawText(`WORDS${i}`, { x: 20, y: 300 })
    const field = form.createTextField(`field${i}`)
    field.setText(`ANSWER${i}`)
    field.addToPage(page, { x: 20, y: 200, width: 100, height: 20 })
    const item = pdf.context.obj({ Title: PDFHexString.fromText(`CHAPTER${i}`), Dest: [page.ref, 'Fit'] })
    items.push(pdf.context.register(item))
  }
  // One box on every page, for the same answer.
  const shared = form.createTextField('shared')
  shared.setText('EVERYWHERE')
  for (const page of pdf.getPages()) shared.addToPage(page, { x: 20, y: 100, width: 100, height: 20 })
  const root = pdf.context.register(pdf.context.obj({ First: items[0], Last: items[2], Count: 3 }))
  items.forEach((ref, i) => {
    const d = pdf.context.lookup(ref, PDFDict)
    d.set(N('Parent'), root)
    if (i > 0) d.set(N('Prev'), items[i - 1])
    if (i < 2) d.set(N('Next'), items[i + 1])
  })
  pdf.catalog.set(N('Outlines'), root)
  return pdf.save()
}

test('the words, answers and bookmarks of a page taken out are gone', async () => {
  const before = await insides(await sample())
  for (const what of ['WORDS1', 'ANSWER1', 'CHAPTER1']) assert.ok(before.includes(what), `the sample has no ${what}`)

  const out = await take(await sample(), [1])
  const text = await insides(out)
  for (const n of [1, 3]) for (const what of ['WORDS', 'ANSWER', 'CHAPTER']) assert.ok(!text.includes(what + n), `${what}${n} is still in the file`)
  for (const what of ['WORDS2', 'ANSWER2', 'CHAPTER2', 'EVERYWHERE']) assert.ok(text.includes(what), `${what} was lost`)

  const pdf = await PDFDocument.load(out)
  assert.equal(pdf.getPageCount(), 1)
  const fields = pdf.getForm().getFields()
  assert.deepEqual(fields.map((f) => f.getName()).sort(), ['field2', 'shared'])
  assert.equal(pdf.getForm().getTextField('shared').acroField.getWidgets().length, 1)
  assert.equal(pdf.getForm().getTextField('field2').getText(), 'ANSWER2')
})

test('bookmarks left behind are joined up again, in order', async () => {
  const pdf = await PDFDocument.load(await take(await sample(), [2, 0]))
  const root = pdf.catalog.lookup(N('Outlines'), PDFDict)
  const first = root.lookup(N('First'), PDFDict)
  const second = first.lookup(N('Next'), PDFDict)
  assert.equal(first.lookup(N('Title')).decodeText(), 'CHAPTER1')
  assert.equal(second.lookup(N('Title')).decodeText(), 'CHAPTER3')
  assert.equal(second.get(N('Next')), undefined)
})

test('a picture only a removed page drew goes, even from a shared list', async () => {
  const pdf = await PDFDocument.create()
  const image = (name) =>
    pdf.context.register(pdf.context.stream(new Uint8Array([1, 2, 3]), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Marker: name }))
  const list = pdf.context.register(pdf.context.obj({ XObject: { ImA: image('PICTUREA'), ImB: image('PICTUREB') } }))
  for (const name of ['ImA', 'ImB']) {
    const page = pdf.addPage([100, 100])
    page.node.set(N('Resources'), list)
    page.node.set(N('Contents'), pdf.context.register(pdf.context.stream(`q /${name} Do Q`)))
  }
  const text = await insides(await take(await pdf.save(), [1]))
  assert.ok(text.includes('PICTUREB'), 'the kept page lost its picture')
  assert.ok(!text.includes('PICTUREA'), 'the other page’s picture is still in the file')
})

test('settings the page took from its parent stay with it', async () => {
  const pdf = await PDFDocument.create()
  pdf.addPage([300, 400])
  const page = pdf.addPage([300, 400])
  page.node.delete(N('MediaBox'))
  page.node.Parent().set(N('MediaBox'), pdf.context.obj([0, 0, 123, 456]))
  const out = await PDFDocument.load(await take(await pdf.save(), [1]))
  assert.deepEqual(out.getPage(0).getSize(), { width: 123, height: 456 })
})

test('nothing taken out: the file is left as it was', async () => {
  const pdf = await PDFDocument.load(await sample())
  const count = pdf.context.enumerateIndirectObjects().length
  dropLeftovers(pdf, [])
  assert.equal(pdf.context.enumerateIndirectObjects().length, count)
})
