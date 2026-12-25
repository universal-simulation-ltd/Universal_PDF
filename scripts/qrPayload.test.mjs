// The bytes that go into a QR code are the text's UTF-8 bytes.
//
//   npm run test:qr-payload

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { qrText } from '../src/lib/qr/qrPayload.ts'

const require = createRequire(import.meta.url)
// The encoder qr-code-styling draws with.
const qrcode = createRequire(require.resolve('qr-code-styling'))('qrcode-generator')

for (const text of ['Café Noël', 'Łódź, Şişli, ğüzel, İstanbul', '東京都渋谷区', 'Привет, мир', 'Party 🎉 at 8']) {
  assert.deepEqual([...qrcode.stringToBytes(qrText(text))], [...new TextEncoder().encode(text)], text)
}
// ASCII is passed through untouched, so codes made before draw the same.
assert.equal(qrText('https://www.unisim.co.uk/pdf?a=1&b=2'), 'https://www.unisim.co.uk/pdf?a=1&b=2')

const { version } = JSON.parse(readFileSync(new URL('../node_modules/@unisim/qr/package.json', import.meta.url), 'utf8'))
assert.match(version, /^0\.1\./, '@unisim/qr encodes UTF-8 itself from 0.2.0: delete src/lib/qr/qrPayload.ts and its call in render.ts')
console.log('QR payloads hold UTF-8 text')
