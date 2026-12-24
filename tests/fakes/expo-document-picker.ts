import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const picker = { files: [] as string[] };
export async function getDocumentAsync() {
  const cache = mkdtempSync(join(tmpdir(), 'cache-'));
  return {
    canceled: false,
    assets: picker.files.map((path) => {
      copyFileSync(path, join(cache, basename(path)));
      return { uri: pathToFileURL(join(cache, basename(path))).href, name: basename(path) };
    }),
  };
}
