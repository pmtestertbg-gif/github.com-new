import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FileMode = { ReadOnly: 'r' };
const toPath = (parts: (string | { uri: string })[]) =>
  join(...parts.map((p) => (typeof p === 'string' ? p : p.uri)).map((p) => (p.startsWith('file:') ? fileURLToPath(p) : p)));

class Entry {
  path: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.path = toPath(parts);
  }
  get uri() { return pathToFileURL(this.path).href; }
  get name() { return basename(this.path); }
  get exists() { return fs.existsSync(this.path); }
}
export class File extends Entry {
  get size() { return fs.statSync(this.path).size; }
  create() { fs.writeFileSync(this.path, ''); }
  writeSync(data: Uint8Array) { fs.writeFileSync(this.path, data); }
  bytesSync() { return new Uint8Array(fs.readFileSync(this.path)); }
  delete() { fs.rmSync(this.path); }
  async copy(to: File) { fs.copyFileSync(this.path, to.path); }
  async move(to: File) { fs.renameSync(this.path, to.path); this.path = to.path; }
  open() {
    const fd = fs.openSync(this.path, 'r');
    return {
      offset: 0,
      size: this.size,
      readBytesSync(length: number) {
        const b = new Uint8Array(length);
        const n = fs.readSync(fd, b, 0, length, this.offset);
        this.offset += n;
        return b.subarray(0, n);
      },
      close: () => fs.closeSync(fd),
    };
  }
}
export class Directory extends Entry {
  static next = '';
  static pickDirectoryAsync = async () => new Directory(Directory.next);
  create() { fs.mkdirSync(this.path, { recursive: true }); }
  list(): (File | Directory)[] {
    return fs.readdirSync(this.path, { withFileTypes: true }).map((e) => new (e.isDirectory() ? Directory : File)(this, e.name));
  }
}
export const Paths = { document: new Directory(fs.mkdtempSync(join(tmpdir(), 'miker-'))) };
