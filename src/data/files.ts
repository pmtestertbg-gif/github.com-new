import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { hashText } from '../lib/text';
import { AUDIO_EXTENSION, type Candidate, type PickedFolder } from './files.types';

/*
 * Adresy plików aplikacji zapisujemy względnie („doc:Muzyka/x.mp3”), bo iOS zmienia
 * pełną ścieżkę przy każdej aktualizacji. Bezwzględna przestałaby działać.
 */
const root = () => Paths.document.uri.replace(/\/?$/, '/');
export const resolveUri = (stored: string) => (stored.startsWith('doc:') ? root() + stored.slice(4) : stored);
const toStored = (uri: string) => (uri.startsWith(root()) ? `doc:${uri.slice(root().length)}` : uri);

function folder(name: string): Directory {
  const directory = new Directory(Paths.document, name);
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
}

export function fileExists(stored: string): boolean {
  try {
    return new File(resolveUri(stored)).exists;
  } catch {
    return false;
  }
}

/** Usuwa tylko pliki należące do aplikacji. Plików z folderów użytkownika nie ruszamy. */
export function deleteStored(stored: string) {
  if (!stored.startsWith('doc:')) return;
  try {
    const file = new File(resolveUri(stored));
    if (file.exists) file.delete();
  } catch {
    // Brak pliku nie jest błędem.
  }
}

export function saveCover(data: Uint8Array, mime: string): string {
  // Ten sam obrazek (cały album) zapisujemy raz.
  let sample = `${data.length}`;
  for (let i = 0; i < data.length; i += Math.max(1, data.length >> 9)) sample += `,${data[i]}`;
  const file = new File(folder('.okladki'), `${hashText(sample).toString(16)}-${data.length}.${mime.includes('png') ? 'png' : 'jpg'}`);
  if (!file.exists) {
    file.create();
    file.writeSync(data);
  }
  return toStored(file.uri);
}

export async function pickCover(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
  if (result.canceled) return null;
  const file = new File(result.assets[0].uri);
  const stored = saveCover(file.bytesSync(), result.assets[0].mimeType ?? 'image/jpeg');
  file.delete();
  return stored;
}

function openFile(file: File) {
  const handle = file.open(FileMode.ReadOnly);
  const size = handle.size ?? file.size;
  return {
    source: {
      size,
      read(offset: number, length: number) {
        const available = Math.max(0, Math.min(length, size - offset));
        if (available === 0) return new Uint8Array(0);
        handle.offset = offset;
        return handle.readBytesSync(available);
      },
    },
    close: () => handle.close(),
  };
}

let copyCounter = 0;
/** Bezpieczna, niepowtarzalna nazwa: bez polskich znaków, spacji i procentów w adresie. */
function safeName(name: string) {
  const extension = /\.[a-z0-9]+$/i.exec(name)?.[0].toLowerCase() ?? '';
  const base = name
    .slice(0, name.length - extension.length)
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'utwor'}-${Date.now().toString(36)}${(copyCounter++).toString(36)}${extension}`;
}

function copied(file: File, name: string, size: number, temporary: boolean): Candidate {
  return {
    name,
    size,
    uri: null,
    folder: null,
    open: () => openFile(file),
    async store() {
      const target = new File(folder('Muzyka'), safeName(name));
      if (temporary) await file.move(target);
      else await file.copy(target);
      return toStored(target.uri);
    },
    discard() {
      if (!temporary) return;
      try {
        file.delete();
      } catch {
        // System i tak sprząta pamięć podręczną.
      }
    },
  };
}

export async function pickFiles(): Promise<Candidate[] | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return null;
  return result.assets.map((asset) => {
    const file = new File(asset.uri);
    return copied(file, asset.name, asset.size ?? file.size, true);
  });
}

const COVER_NAME = /^(cover|folder|front|okladka|album)\.(jpe?g|png)$/i;

/** Przegląda folder razem z podfolderami. */
function walk(directory: Directory, make: (file: File, name: string) => Candidate, depth = 0): Candidate[] {
  const found: Candidate[] = [];
  let cover: File | null = null;
  const own: Candidate[] = [];
  for (const entry of directory.list()) {
    if (entry.name.startsWith('.')) continue;
    if (entry instanceof Directory) {
      if (depth < 12) found.push(...walk(entry, make, depth + 1));
    } else if (AUDIO_EXTENSION.test(entry.name)) own.push(make(entry, entry.name));
    else if (COVER_NAME.test(entry.name)) cover = entry;
  }
  const image = cover;
  if (image) own.forEach((candidate) => (candidate.sidecar = () => image.bytesSync()));
  return [...found, ...own];
}

function inPlace(folderUri: string | null) {
  return (file: File, name: string): Candidate => ({
    name,
    size: file.size,
    uri: toStored(file.uri),
    folder: folderUri,
    open: () => openFile(file),
    store: async () => toStored(file.uri),
    discard: () => {},
  });
}

/**
 * Android: pliki zostają na swoim miejscu, a system pamięta zgodę na dostęp do folderu.
 * iOS: zgoda wygasa po zamknięciu aplikacji, dlatego muzyka jest kopiowana.
 */
export async function pickFolder(): Promise<PickedFolder | null> {
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (/cancel/i.test(String(error))) return null;
    throw error;
  }
  const name = directory.name || 'Folder';
  if (Platform.OS === 'android') return { uri: directory.uri, name, candidates: walk(directory, inPlace(directory.uri)) };
  return { uri: null, name, candidates: walk(directory, (file, fileName) => copied(file, fileName, file.size, false)) };
}

export function listFolder(uri: string): Candidate[] {
  return walk(new Directory(uri), inPlace(uri));
}

/** Muzyka wrzucona do folderu aplikacji przez aplikację Pliki lub komputer (iOS). */
export function listShared(): Candidate[] {
  return Platform.OS === 'ios' ? walk(Paths.document, inPlace(null)) : [];
}
