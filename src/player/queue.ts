/** Kolejka odtwarzania: czyste funkcje bez zależności, łatwe do przetestowania. */
export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueItem {
  /** Unikalny klucz pozycji. Ten sam utwór może być w kolejce kilka razy. */
  key: string;
  trackId: number;
}

export interface Queue {
  /** Aktualna kolejność grania. */
  items: QueueItem[];
  /** Kolejność sprzed losowania; null, gdy losowanie jest wyłączone. */
  original: QueueItem[] | null;
  index: number;
}

export const emptyQueue: Queue = { items: [], original: null, index: -1 };

let counter = 0;
const item = (trackId: number): QueueItem => ({ key: `${Date.now().toString(36)}-${(counter++).toString(36)}`, trackId });

function shuffled<T>(list: T[], random: () => number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `start` = null przy losowaniu oznacza start od losowego utworu. */
export function createQueue(trackIds: number[], start: number | null, shuffle: boolean, random = Math.random): Queue {
  if (trackIds.length === 0) return emptyQueue;
  const items = trackIds.map(item);
  if (!shuffle) return { items, original: null, index: Math.min(Math.max(start ?? 0, 0), items.length - 1) };
  if (start === null) return { items: shuffled(items, random), original: items, index: 0 };
  const first = items[start];
  return { items: [first, ...shuffled(items.filter((i) => i !== first), random)], original: items, index: 0 };
}

export function setShuffle(queue: Queue, on: boolean, random = Math.random): Queue {
  const current = queue.items[queue.index];
  if (!current || on === (queue.original !== null)) return queue;
  if (on) {
    const rest = queue.items.filter((i) => i !== current);
    return { items: [current, ...shuffled(rest, random)], original: queue.items, index: 0 };
  }
  const items = queue.original!;
  return { items, original: null, index: Math.max(0, items.findIndex((i) => i.key === current.key)) };
}

/** Pozycja następnego utworu albo null, gdy kolejka się skończyła. */
export function nextIndex(queue: Queue, repeat: RepeatMode): number | null {
  if (queue.index < 0) return null;
  if (queue.index + 1 < queue.items.length) return queue.index + 1;
  return repeat === 'all' && queue.items.length > 0 ? 0 : null;
}

export function previousIndex(queue: Queue, repeat: RepeatMode): number | null {
  if (queue.index > 0) return queue.index - 1;
  return repeat === 'all' && queue.items.length > 1 ? queue.items.length - 1 : null;
}

export function enqueue(queue: Queue, trackIds: number[], where: 'next' | 'end'): Queue {
  if (queue.items.length === 0) return createQueue(trackIds, 0, false);
  const added = trackIds.map(item);
  const at = where === 'next' ? queue.index + 1 : queue.items.length;
  const items = [...queue.items.slice(0, at), ...added, ...queue.items.slice(at)];
  let original = queue.original;
  if (original) {
    const current = queue.items[queue.index];
    const from = where === 'next' ? original.findIndex((i) => i.key === current.key) + 1 : original.length;
    original = [...original.slice(0, from), ...added, ...original.slice(from)];
  }
  return { items, original, index: queue.index };
}

export function removeAt(queue: Queue, at: number): Queue {
  const removed = queue.items[at];
  if (!removed) return queue;
  const items = queue.items.filter((_, i) => i !== at);
  if (items.length === 0) return emptyQueue;
  const index = at < queue.index ? queue.index - 1 : Math.min(queue.index, items.length - 1);
  return { items, original: queue.original?.filter((i) => i.key !== removed.key) ?? null, index };
}

export function move(queue: Queue, from: number, to: number): Queue {
  if (from === to || !queue.items[from] || !queue.items[to]) return queue;
  const current = queue.items[queue.index];
  const items = queue.items.slice();
  items.splice(to, 0, items.splice(from, 1)[0]);
  return { ...queue, items, index: items.indexOf(current) };
}

/** Usuwa z kolejki utwory skasowane z biblioteki. */
export function withoutTracks(queue: Queue, trackIds: Set<number>): Queue {
  let result = queue;
  for (let i = queue.items.length - 1; i >= 0; i--) {
    if (trackIds.has(queue.items[i].trackId)) result = removeAt(result, i);
  }
  return result;
}
