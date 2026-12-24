import assert from 'node:assert/strict';
import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { test } from 'node:test';
import { join } from 'node:path';
import { readTags, tagsFromFileName } from '../src/tags';
import { legacyText, type ByteSource } from '../src/tags/bytes';

const dir = join(import.meta.dirname, '.fixtures');
function open(name: string) {
  const fd = openSync(join(dir, name), 'r');
  let bytes = 0;
  const source: ByteSource = {
    size: fstatSync(fd).size,
    read(offset, length) {
      const b = new Uint8Array(length);
      const n = readSync(fd, b, 0, length, offset);
      bytes += n;
      return b.subarray(0, n);
    },
  };
  const tags = readTags(source);
  closeSync(fd);
  return { tags, bytes, size: source.size };
}
const memory = (b: Uint8Array): ByteSource => ({ size: b.length, read: (o, n) => b.subarray(o, o + n) });

for (const [file, cover] of [['v23.mp3', 'jpg'], ['v24.mp3', 'png'], ['tail.m4a', 'jpg'], ['front.m4a', 'jpg'], ['a.flac', 'png']]) {
  test(`${file}: komplet tagów, okładka i czas`, () => {
    const { tags } = open(file);
    assert.equal(tags.title, 'Żółta_łódź');
    assert.equal(tags.artist, 'Zażółć');
    assert.equal(tags.album, 'Gęślą_jaźń');
    assert.equal(tags.albumArtist, 'Różni');
    assert.equal(tags.genre, 'Rock');
    assert.equal(tags.year, 1998);
    assert.equal(tags.trackNo, 7);
    assert.equal(tags.discNo, 2);
    assert.ok(Math.abs(tags.duration! - 12) < 0.15, `czas ${tags.duration}`);
    assert.deepEqual(Buffer.from(tags.picture!.data), readFileSync(join(dir, `cover.${cover}`)));
    assert.equal(tags.picture!.mime, cover === 'jpg' ? 'image/jpeg' : 'image/png');
  });
}

test('WAV: tagi INFO i czas', () => {
  const { tags } = open('a.wav');
  assert.equal(tags.title, 'Żółta_łódź');
  assert.equal(tags.artist, 'Zażółć');
  assert.equal(Math.round(tags.duration!), 12);
});

test('AAC, MP3 CBR bez nagłówka Xing, MPEG-2: czas trwania', () => {
  for (const file of ['a.aac', 'cbr.mp3', 'mpeg2.mp3']) {
    const { tags } = open(file);
    assert.ok(Math.abs(tags.duration! - 12) < 0.5, `${file}: ${tags.duration}`);
  }
});

test('stare tagi ID3v1 na końcu pliku', () => {
  const tail = new Uint8Array(128);
  tail.set(Buffer.from('TAGStary utw'), 0);
  tail[12] = 0xf3;
  tail[13] = 0x72;
  tail.set(Buffer.from('Zesp'), 33);
  tail[126] = 4;
  tail[127] = 17;
  const { title, artist, trackNo, genre } = readTags(memory(new Uint8Array([...readFileSync(join(dir, 'cbr.mp3')), ...tail])));
  assert.deepEqual({ title, artist, trackNo, genre }, { title: 'Stary utwór', artist: 'Zesp', trackNo: 4, genre: 'Rock' });
});

test('duży plik nie jest wczytywany w całości', () => {
  const { bytes, size } = open('a.wav');
  assert.ok(size > 1_000_000 && bytes < 10_000);
});

test('polskie znaki w Windows-1250 oznaczone jako Latin-1', () => {
  const text = 'Myśliwiecka, Żywiec, źdźbło, Łódź, ąęćńó';
  const table = new TextDecoder('windows-1250');
  const encode = new Map(Array.from({ length: 256 }, (_, i) => [table.decode(new Uint8Array([i])), i]));
  assert.equal(legacyText(new Uint8Array([...text].map((c) => encode.get(c)!))), text);
  for (let i = 0x80; i < 256; i++) assert.equal(legacyText(new Uint8Array([0xb3, 0x20, i])).slice(2), table.decode(new Uint8Array([i])), `bajt ${i}`);
  assert.equal(legacyText(new Uint8Array([0x42, 0x6a, 0xf6, 0x72, 0x6b])), 'Björk');
});

test('uszkodzone pliki nie wywracają importu', () => {
  for (const name of ['v23.mp3', 'v24.mp3', 'tail.m4a', 'a.flac', 'a.wav', 'a.aac']) {
    const good = new Uint8Array(readFileSync(join(dir, name)));
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 150; n++) {
      const bad = good.slice(0, 64 + Math.floor(random() * good.length));
      for (let k = 0; k < 30; k++) bad[Math.floor(random() * Math.min(bad.length, 4000))] = Math.floor(random() * 256);
      assert.equal(typeof readTags(memory(bad)), 'object');
    }
  }
  assert.deepEqual(readTags(memory(new Uint8Array(0))), {});
});

test('dane z nazwy pliku', () => {
  assert.deepEqual(tagsFromFileName('03. Perfect - Autobiografia.mp3'), { artist: 'Perfect', title: 'Autobiografia', trackNo: 3 });
  assert.deepEqual(tagsFromFileName('Moja_piosenka.flac'), { title: 'Moja piosenka', trackNo: undefined });
  assert.equal(tagsFromFileName('10cc - Donna.mp3').artist, '10cc');
  assert.equal(tagsFromFileName('1999.mp3').title, '1999');
});
