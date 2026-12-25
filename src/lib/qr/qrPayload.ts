// What actually goes into the modules of a QR code.
//
// The encoder underneath qr-code-styling takes one byte per character and keeps
// only the low eight bits of each, so "Łódź", "Şişli", Chinese text or an emoji
// came out of a scanner as different characters. Handing it the UTF-8 bytes, one
// per character, is what phones expect to read. Plain ASCII (every web address
// without accents) is unchanged, so codes made before draw exactly as they did.
//
// ⚠️ ONLY WHILE @unisim/qr IS 0.1.x. From 0.2.0 the package does this itself:
// delete this file and its one call (render.ts) in the same commit as that bump,
// or the text is encoded twice. scripts/qrPayload.test.mjs fails if both are in.
export function qrText(data: string): string {
  // eslint-disable-next-line no-control-regex
  if (!/[^\x00-\x7f]/.test(data)) return data
  let out = ''
  for (const byte of new TextEncoder().encode(data)) out += String.fromCharCode(byte)
  return out
}
