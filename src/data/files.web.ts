import * as DocumentPicker from 'expo-document-picker';
import type { Candidate, PickedFolder } from './files.types';

/*
 * Wersja przeglądarkowa służy wyłącznie do podglądu interfejsu (npm run web).
 * Pliki żyją tu do odświeżenia strony.
 */
export const resolveUri = (stored: string) => stored;
export const fileExists = () => true;
export const deleteStored = (_: string) => {};
export const saveCover = (data: Uint8Array, mime: string) => URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));

export async function pickCover(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'image/*' });
  return result.canceled ? null : result.assets[0].uri;
}

export async function pickFiles(): Promise<Candidate[] | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, base64: false });
  if (result.canceled) return null;
  return Promise.all(
    result.assets.map(async (asset) => {
      const file = asset.file!;
      const bytes = new Uint8Array(await file.arrayBuffer());
      return {
        name: asset.name,
        size: file.size,
        uri: null,
        folder: null,
        open: () => ({ source: { size: bytes.length, read: (o: number, n: number) => bytes.subarray(o, o + n) }, close() {} }),
        store: async () => URL.createObjectURL(file),
        discard() {},
      };
    })
  );
}

export async function pickFolder(): Promise<PickedFolder | null> {
  throw new Error('Foldery działają tylko w aplikacji na telefonie.');
}
export const listFolder = (_: string): Candidate[] => [];
export const listShared = (): Candidate[] => [];
