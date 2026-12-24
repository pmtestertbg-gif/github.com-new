import { ascii, legacyText, synchsafe, u16be, u24be, u32be, u32le, u64be, utf16, utf8, type ByteSource } from './bytes';

export interface AudioTags {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: number;
  trackNo?: number;
  discNo?: number;
  duration?: number;
  picture?: { mime: string; data: Uint8Array };
}

const MAX_BLOCK = 24 * 1024 * 1024; // ochrona pamięci przed uszkodzonym nagłówkiem
type TextKey = 'title' | 'artist' | 'album' | 'albumArtist' | 'genre';

/** Rozpoznaje format po zawartości, a nie po rozszerzeniu. Błędny plik daje puste tagi, nie wyjątek. */
export function readTags(source: ByteSource): AudioTags {
  const tags: AudioTags = {};
  try {
    const head = source.read(0, 16);
    if (head.length < 12) return tags;
    const magic = ascii(head, 0, 4);
    let start = 0;
    if (magic.startsWith('ID3')) {
      start = 10 + synchsafe(head, 6) + (head[5] & 0x10 ? 10 : 0);
      safely(() => readId3v2(source.read(0, Math.min(start, MAX_BLOCK)), tags));
      if (ascii(source.read(start, 4), 0, 4) === 'fLaC') {
        safely(() => readFlac(source, start, tags));
        return clean(tags);
      }
    }
    if (magic === 'fLaC') safely(() => readFlac(source, 0, tags));
    else if (magic === 'RIFF' && ascii(head, 8, 12) === 'WAVE') safely(() => readWav(source, tags));
    else if (ascii(head, 4, 8) === 'ftyp') safely(() => readMp4(source, tags));
    else safely(() => readMpeg(source, start, tags));
  } catch {
    // Plik nieczytelny: zostaną dane z nazwy.
  }
  return clean(tags);
}

function safely(action: () => void) {
  try {
    action();
  } catch {
    // Częściowe tagi są lepsze niż żadne.
  }
}

function clean(tags: AudioTags): AudioTags {
  for (const key of ['title', 'artist', 'album', 'albumArtist', 'genre'] as TextKey[]) {
    const value = tags[key]?.replace(/\0/g, ' ').trim();
    if (value) tags[key] = value;
    else delete tags[key];
  }
  if (tags.duration !== undefined && !(tags.duration > 0 && Number.isFinite(tags.duration))) delete tags.duration;
  return tags;
}

const firstNumber = (text: string) => {
  const match = /\d+/.exec(text);
  return match ? Number(match[0]) : undefined;
};

// ---------- ID3 (MP3, czasem WAV) ----------

const ID3_FRAMES: Record<string, string> = {
  TT2: 'TIT2', TP1: 'TPE1', TAL: 'TALB', TP2: 'TPE2', TCO: 'TCON', TRK: 'TRCK', TPA: 'TPOS', TYE: 'TYER', PIC: 'APIC',
};

function id3Text(b: Uint8Array): string {
  const body = b.subarray(1);
  switch (b[0]) {
    case 1: return utf16(body, true);
    case 2: return utf16(body, false);
    case 3: return utf8(body) ?? legacyText(body);
    default: return legacyText(body);
  }
}

function removeUnsync(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return out.subarray(0, n);
}

function readId3v2(raw: Uint8Array, tags: AudioTags) {
  const version = raw[3];
  const flags = raw[5];
  const small = version === 2;
  let data = raw.subarray(10);
  if (flags & 0x80 && version < 4) data = removeUnsync(data);
  let pos = 0;
  if (flags & 0x40 && !small) pos = version === 4 ? synchsafe(data, 0) : u32be(data, 0) + 4;

  const header = small ? 6 : 10;
  while (pos + header < data.length && data[pos] !== 0) {
    const rawId = ascii(data, pos, pos + (small ? 3 : 4));
    let size = small ? u24be(data, pos + 3) : u32be(data, pos + 4);
    if (version === 4) {
      // iTunes potrafi zapisać zwykły rozmiar zamiast „synchsafe”. Sprawdzamy, który trafia w kolejną ramkę.
      const safe = synchsafe(data, pos + 4);
      const next = pos + header + safe;
      size = safe === size || next >= data.length || data[next] === 0 || /^[A-Z0-9]{4}$/.test(ascii(data, next, next + 4)) ? safe : size;
    }
    const frameFlags = small ? 0 : data[pos + 9];
    pos += header;
    if (size <= 0 || pos + size > data.length) break;
    let body = data.subarray(pos, pos + size);
    pos += size;
    if (version === 4) {
      if (frameFlags & 0x01) body = body.subarray(4);
      if (frameFlags & 0x02) body = removeUnsync(body);
      if (frameFlags & 0x0c) continue; // skompresowane lub zaszyfrowane
    } else if (frameFlags & 0xc0) continue;
    applyId3(small ? (ID3_FRAMES[rawId] ?? '') : rawId, body, tags, small);
  }
}

function applyId3(id: string, body: Uint8Array, tags: AudioTags, small: boolean) {
  const text = () => id3Text(body).split('\0').filter(Boolean).join(', ');
  switch (id) {
    case 'TIT2': tags.title ??= text(); break;
    case 'TPE1': tags.artist ??= text(); break;
    case 'TALB': tags.album ??= text(); break;
    case 'TPE2': tags.albumArtist ??= text(); break;
    case 'TCON': tags.genre ??= genreName(text()); break;
    case 'TRCK': tags.trackNo ??= firstNumber(text()); break;
    case 'TPOS': tags.discNo ??= firstNumber(text()); break;
    case 'TYER':
    case 'TDRC': tags.year ??= firstNumber(text()); break;
    case 'APIC': {
      const encoding = body[0];
      let i = 1;
      let mime: string;
      if (small) {
        mime = ascii(body, 1, 4) === 'PNG' ? 'image/png' : 'image/jpeg';
        i = 4;
      } else {
        const end = body.indexOf(0, 1);
        mime = ascii(body, 1, end);
        i = end + 1;
      }
      const kind = body[i++];
      if (encoding === 1 || encoding === 2) {
        while (i + 1 < body.length && (body[i] !== 0 || body[i + 1] !== 0)) i += 2;
        i += 2;
      } else {
        i = body.indexOf(0, i) + 1;
      }
      // Typ 3 to przednia okładka: wygrywa z innymi obrazkami.
      if (!tags.picture || kind === 3) setPicture(tags, mime, body.subarray(i));
    }
  }
}

function setPicture(tags: AudioTags, mime: string, data: Uint8Array) {
  if (data.length < 64) return;
  const real = data[0] === 0x89 && data[1] === 0x50 ? 'image/png' : data[0] === 0xff && data[1] === 0xd8 ? 'image/jpeg' : mime;
  tags.picture = { mime: real, data: data.slice() };
}

const GENRES =
  'Blues|Classic Rock|Country|Dance|Disco|Funk|Grunge|Hip-Hop|Jazz|Metal|New Age|Oldies|Other|Pop|R&B|Rap|Reggae|Rock|Techno|Industrial|Alternative|Ska|Death Metal|Pranks|Soundtrack|Euro-Techno|Ambient|Trip-Hop|Vocal|Jazz+Funk|Fusion|Trance|Classical|Instrumental|Acid|House|Game|Sound Clip|Gospel|Noise|Alternative Rock|Bass|Soul|Punk|Space|Meditative|Instrumental Pop|Instrumental Rock|Ethnic|Gothic|Darkwave|Techno-Industrial|Electronic|Pop-Folk|Eurodance|Dream|Southern Rock|Comedy|Cult|Gangsta|Top 40|Christian Rap|Pop/Funk|Jungle|Native American|Cabaret|New Wave|Psychedelic|Rave|Showtunes|Trailer|Lo-Fi|Tribal|Acid Punk|Acid Jazz|Polka|Retro|Musical|Rock & Roll|Hard Rock'.split('|');

function genreName(text: string): string {
  const match = /^\(?(\d{1,3})\)?/.exec(text);
  if (!match) return text;
  return text.slice(match[0].length).trim() || GENRES[Number(match[1])] || '';
}

function readId3v1(source: ByteSource, tags: AudioTags) {
  if (source.size < 128) return;
  const b = source.read(source.size - 128, 128);
  if (ascii(b, 0, 3) !== 'TAG') return;
  const field = (from: number, to: number) => {
    const part = b.subarray(from, to);
    const end = part.indexOf(0);
    return legacyText(end >= 0 ? part.subarray(0, end) : part).trim() || undefined;
  };
  tags.title ??= field(3, 33);
  tags.artist ??= field(33, 63);
  tags.album ??= field(63, 93);
  tags.year ??= firstNumber(field(93, 97) ?? '');
  if (b[125] === 0 && b[126] > 0) tags.trackNo ??= b[126];
  tags.genre ??= GENRES[b[127]];
}

// ---------- MP3 / AAC (ADTS): czas trwania ----------

const V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MP3_RATES = [44100, 48000, 32000];
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

function mp3Frame(b: Uint8Array, i: number) {
  if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[i + 1] >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
  const layer = (b[i + 1] >> 1) & 3; // 1 = Layer III
  const bitrateIndex = b[i + 2] >> 4;
  const rateIndex = (b[i + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  const mpeg1 = version === 3;
  const bitrate = (mpeg1 ? V1 : V2)[bitrateIndex] * 1000;
  const rate = MP3_RATES[rateIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  const samples = mpeg1 ? 1152 : 576;
  const mono = b[i + 3] >> 6 === 3;
  return { bitrate, rate, samples, length: Math.floor((samples / 8) * bitrate / rate) + ((b[i + 2] >> 1) & 1), side: mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17 };
}

function adtsFrame(b: Uint8Array, i: number) {
  if (b[i] !== 0xff || (b[i + 1] & 0xf6) !== 0xf0) return null;
  const rate = AAC_RATES[(b[i + 2] >> 2) & 15];
  const length = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
  return rate && length > 7 ? { rate, length } : null;
}

function readMpeg(source: ByteSource, start: number, tags: AudioTags) {
  readId3v1(source, tags);
  const b = source.read(start, 128 * 1024);
  const dataSize = source.size - start;
  for (let i = 0; i < b.length - 200; i++) {
    if (b[i] !== 0xff) continue;
    const aac = adtsFrame(b, i);
    if (aac && adtsFrame(b, i + aac.length)) {
      let frames = 0;
      let bytes = 0;
      for (let p = i, f = aac as ReturnType<typeof adtsFrame>; f && p < b.length - 8; f = adtsFrame(b, p)) {
        frames++;
        bytes += f.length;
        p += f.length;
      }
      tags.duration = (((dataSize - i) / (bytes / frames)) * 1024) / aac.rate;
      return;
    }
    const mp3 = mp3Frame(b, i);
    if (!mp3 || (i + mp3.length + 4 < b.length && !mp3Frame(b, i + mp3.length))) continue;
    const xing = i + 4 + mp3.side;
    const mark = ascii(b, xing, xing + 4);
    let frames = 0;
    if ((mark === 'Xing' || mark === 'Info') && u32be(b, xing + 4) & 1) frames = u32be(b, xing + 8);
    else if (ascii(b, i + 36, i + 40) === 'VBRI') frames = u32be(b, i + 50);
    tags.duration = frames > 0 ? (frames * mp3.samples) / mp3.rate : ((dataSize - i) * 8) / mp3.bitrate;
    return;
  }
}

// ---------- FLAC ----------

function readFlac(source: ByteSource, start: number, tags: AudioTags) {
  let pos = start + 4;
  for (let last = false; !last && pos < source.size; ) {
    const h = source.read(pos, 4);
    last = (h[0] & 0x80) !== 0;
    const type = h[0] & 0x7f;
    const size = u24be(h, 1);
    pos += 4;
    if (type === 0) {
      const b = source.read(pos, 18);
      const rate = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
      const total = (b[13] & 15) * 4294967296 + u32be(b, 14);
      if (rate) tags.duration = total / rate;
    } else if (type === 4 && size < MAX_BLOCK) {
      readVorbis(source.read(pos, size), tags);
    } else if (type === 6 && size < MAX_BLOCK) {
      readFlacPicture(source.read(pos, size), tags);
    }
    pos += size;
  }
}

function readFlacPicture(b: Uint8Array, tags: AudioTags) {
  const kind = u32be(b, 0);
  if (tags.picture && kind !== 3) return;
  const mimeLength = u32be(b, 4);
  const mime = ascii(b, 8, 8 + mimeLength);
  let i = 8 + mimeLength;
  i += 4 + u32be(b, i) + 16;
  setPicture(tags, mime, b.subarray(i + 4, i + 4 + u32be(b, i)));
}

function readVorbis(b: Uint8Array, tags: AudioTags) {
  let i = 4 + u32le(b, 0);
  const count = u32le(b, i);
  i += 4;
  for (let n = 0; n < count && i + 4 <= b.length; n++) {
    const size = u32le(b, i);
    const entry = utf8(b.subarray(i + 4, i + 4 + size)) ?? '';
    i += 4 + size;
    const split = entry.indexOf('=');
    const value = entry.slice(split + 1);
    const join = (key: TextKey) => (tags[key] = tags[key] ? `${tags[key]}, ${value}` : value);
    switch (entry.slice(0, split).toUpperCase()) {
      case 'TITLE': tags.title ??= value; break;
      case 'ARTIST': join('artist'); break;
      case 'ALBUM': tags.album ??= value; break;
      case 'ALBUMARTIST': join('albumArtist'); break;
      case 'GENRE': join('genre'); break;
      case 'DATE': case 'YEAR': tags.year ??= firstNumber(value); break;
      case 'TRACKNUMBER': tags.trackNo ??= firstNumber(value); break;
      case 'DISCNUMBER': tags.discNo ??= firstNumber(value);
    }
  }
}

// ---------- WAV ----------

function readWav(source: ByteSource, tags: AudioTags) {
  let byteRate = 0;
  for (let pos = 12; pos + 8 <= source.size; ) {
    const h = source.read(pos, 8);
    const id = ascii(h, 0, 4);
    const size = u32le(h, 4);
    pos += 8;
    if (id === 'fmt ') byteRate = u32le(source.read(pos, 16), 8);
    else if (id === 'data' && byteRate) tags.duration = Math.min(size, source.size - pos) / byteRate;
    else if (id === 'LIST' && size < 1 << 20) {
      const b = source.read(pos, size);
      if (ascii(b, 0, 4) === 'INFO') {
        for (let i = 4; i + 8 <= b.length; ) {
          const key = ascii(b, i, i + 4);
          const length = u32le(b, i + 4);
          const value = legacyText(b.subarray(i + 8, i + 8 + length)).replace(/\0+$/, '');
          if (key === 'INAM') tags.title ??= value;
          else if (key === 'IART') tags.artist ??= value;
          else if (key === 'IPRD') tags.album ??= value;
          else if (key === 'IGNR') tags.genre ??= value;
          else if (key === 'ICRD') tags.year ??= firstNumber(value);
          i += 8 + length + (length & 1);
        }
      }
    } else if (id.toLowerCase() === 'id3 ' && size < MAX_BLOCK) {
      const b = source.read(pos, size);
      safely(() => readId3v2(b.subarray(0, 10 + synchsafe(b, 6)), tags));
    }
    pos += size + (size & 1);
  }
}

// ---------- M4A / MP4 ----------

function readMp4(source: ByteSource, tags: AudioTags) {
  for (let pos = 0; pos + 8 <= source.size; ) {
    const h = source.read(pos, 16);
    let size = u32be(h, 0);
    let header = 8;
    if (size === 1) [size, header] = [u64be(h, 8), 16];
    else if (size === 0) size = source.size - pos;
    if (size < header) return;
    if (ascii(h, 4, 8) === 'moov') {
      if (size < MAX_BLOCK) readAtoms(source.read(pos + header, size - header), tags);
      return;
    }
    pos += size;
  }
}

function readAtoms(b: Uint8Array, tags: AudioTags, parent = '') {
  for (let i = 0; i + 8 <= b.length; ) {
    const size = u32be(b, i) || b.length - i;
    if (size < 8 || i + size > b.length) return;
    const id = ascii(b, i + 4, i + 8);
    const body = b.subarray(i + 8, i + size);
    if (id === 'mvhd') {
      const long = body[0] === 1;
      const scale = u32be(body, long ? 20 : 12);
      if (scale) tags.duration = (long ? u64be(body, 24) : u32be(body, 16)) / scale;
    } else if (id === 'udta' || id === 'ilst') readAtoms(body, tags, id);
    else if (id === 'meta') readAtoms(ascii(body, 4, 8) === 'hdlr' ? body : body.subarray(4), tags, id);
    else if (parent === 'ilst') readItem(id, body, tags);
    i += size;
  }
}

function readItem(id: string, body: Uint8Array, tags: AudioTags) {
  if (body.length < 16 || ascii(body, 4, 8) !== 'data') return;
  const data = body.subarray(16, u32be(body, 0));
  const text = () => utf8(data) ?? legacyText(data);
  switch (id) {
    case '\u00a9nam': tags.title ??= text(); break;
    case '\u00a9ART': tags.artist ??= text(); break;
    case '\u00a9alb': tags.album ??= text(); break;
    case 'aART': tags.albumArtist ??= text(); break;
    case '\u00a9gen': tags.genre ??= text(); break;
    case 'gnre': tags.genre ??= GENRES[u16be(data, 0) - 1]; break;
    case '\u00a9day': tags.year ??= firstNumber(text()); break;
    case 'trkn': tags.trackNo ??= u16be(data, 2) || undefined; break;
    case 'disk': tags.discNo ??= u16be(data, 2) || undefined; break;
    case 'covr': if (!tags.picture) setPicture(tags, u32be(body, 8) === 14 ? 'image/png' : 'image/jpeg', data);
  }
}

/** „03. Wykonawca - Tytuł.mp3” → sensowne dane, gdy plik nie ma tagów. */
export function tagsFromFileName(fileName: string): { title: string; artist?: string; trackNo?: number } {
  let name = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  let trackNo: number | undefined;
  const number = /^(\d{1,3})(?:\s*[.\-)]\s*|\s+-\s+)(?=\D)/.exec(name);
  if (number) {
    trackNo = Number(number[1]);
    name = name.slice(number[0].length);
  }
  const split = name.indexOf(' - ');
  if (split > 0 && split + 3 < name.length) return { artist: name.slice(0, split).trim(), title: name.slice(split + 3).trim(), trackNo };
  return { title: name || fileName, trackNo };
}
