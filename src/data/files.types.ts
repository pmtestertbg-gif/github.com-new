import type { ByteSource } from '../tags/bytes';

/** Plik znaleziony przez import, jeszcze niedodany do biblioteki. */
export interface Candidate {
  name: string;
  size: number;
  /** Znany z góry adres, gdy plik zostaje na swoim miejscu (bez kopiowania). */
  uri: string | null;
  folder: string | null;
  open(): { source: ByteSource; close(): void };
  /** Okładka leżąca obok pliku (cover.jpg, folder.jpg). */
  sidecar?(): Uint8Array | null;
  /** Utrwala plik i zwraca adres do zapisania w bazie. */
  store(): Promise<string>;
  discard(): void;
}

export interface PickedFolder {
  /** null = plików nie da się czytać na miejscu (iOS), więc zostaną skopiowane. */
  uri: string | null;
  name: string;
  candidates: Candidate[];
}

export const AUDIO_EXTENSION = /\.(mp3|aac|m4a|m4b|wav|flac)$/i;
