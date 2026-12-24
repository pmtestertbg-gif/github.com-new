/** Dostęp do pliku bez wczytywania całości do pamięci. */
export interface ByteSource {
  size: number;
  read(offset: number, length: number): Uint8Array;
}

export const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
export const u24be = (b: Uint8Array, o: number) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
export const u32be = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
export const u32le = (b: Uint8Array, o: number) => ((b[o + 3] << 24) | (b[o + 2] << 16) | (b[o + 1] << 8) | b[o]) >>> 0;
export const u64be = (b: Uint8Array, o: number) => u32be(b, o) * 4294967296 + u32be(b, o + 4);
export const synchsafe = (b: Uint8Array, o: number) =>
  ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);

export function ascii(b: Uint8Array, start: number, end: number): string {
  let s = '';
  for (let i = start; i < end && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

/** Zwraca null, gdy bajty nie są poprawnym UTF-8. */
export function utf8(b: Uint8Array): string | null {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    const extra = c < 0x80 ? 0 : c >> 5 === 6 ? 1 : c >> 4 === 14 ? 2 : c >> 3 === 30 ? 3 : -1;
    if (extra < 0 || i + extra > b.length) return null;
    let code = extra === 0 ? c : c & (0x3f >> extra);
    for (let k = 0; k < extra; k++) {
      const next = b[i++];
      if (next >> 6 !== 2) return null;
      code = (code << 6) | (next & 0x3f);
    }
    if (code > 0x10ffff) return null;
    s += String.fromCodePoint(code);
  }
  return s;
}

export function utf16(b: Uint8Array, littleEndian: boolean): string {
  let le = littleEndian;
  let i = 0;
  if (b[0] === 0xff && b[1] === 0xfe) [le, i] = [true, 2];
  else if (b[0] === 0xfe && b[1] === 0xff) [le, i] = [false, 2];
  let s = '';
  for (; i + 1 < b.length; i += 2) s += String.fromCharCode(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
  return s;
}

const CP1250_HIGH =
  '€\u0081‚\u0083„…†‡\u0088‰Š‹ŚŤŽŹ\u0090‘’“”•–—\u0098™š›śťžź\u00a0ˇ˘Ł¤Ą¦§¨©Ş«¬\u00ad®Ż°±˛ł´µ¶·¸ąş»Ľ˝ľż' +
  'ŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙';
// Te bajty w Latin-1 są znakami typu „³” czy „¿”, w Windows-1250 to polskie litery.
const POLISH_HINT = new Set([0xb3, 0xb9, 0x9c, 0x9f, 0xbf, 0xa5, 0xa3, 0x8c, 0x8f, 0xaf]);

/**
 * Starsze polskie MP3 mają tagi w Windows-1250 oznaczone jako Latin-1.
 * Bez tego „Myśliwiecka” wyświetla się jako „Myœliwiecka”.
 */
export function legacyText(b: Uint8Array): string {
  if (b.every((c) => c < 0x80)) return ascii(b, 0, b.length);
  const asUtf8 = utf8(b);
  if (asUtf8 !== null) return asUtf8;
  const polish = b.some((c) => POLISH_HINT.has(c));
  let s = '';
  for (const c of b) s += c >= 0x80 && polish ? CP1250_HIGH[c - 0x80] : String.fromCharCode(c);
  return s;
}
