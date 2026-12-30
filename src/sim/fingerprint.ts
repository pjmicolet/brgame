/**
 * A short code for a value made of plain data. Equal data gives an equal code, whatever the order
 * of its properties and also after a trip through JSON. Different data almost never does.
 */
export function fingerprint(value: unknown): string {
  const hash: Hash = { a: 0xdeadbeef | 0, b: 0x41c6ce57, orders: new Map() };
  add(hash, value);
  const { a, b } = hash;
  return [mix(a, b), mix(b, a)].map((half) => half.toString(16).padStart(8, '0')).join('');
}

interface Hash {
  /** Signed 32-bit integers, which are faster to store than larger numbers. */
  a: number;
  b: number;
  /** Sorting is slow, and most objects have the same keys as an earlier one with the same last key. */
  orders: Map<string, KeyOrder>;
}

interface KeyOrder {
  keys: readonly string[];
  sorted: readonly LabelledKey[];
}

interface LabelledKey {
  key: string;
  label: string;
}

function add(hash: Hash, value: unknown): void {
  if (typeof value !== 'object' || value === null) {
    // The type keeps 1 and '1' apart. Negative zero becomes 0, as it does in JSON.
    addText(hash, typeof value);
    addText(hash, ':');
    addText(hash, String(value));
    addText(hash, ';');
  } else if (Array.isArray(value)) {
    addSize(hash, '[', value.length);
    for (const item of value) add(hash, item);
  } else {
    addObject(hash, value as Record<string, unknown>);
  }
}

function addObject(hash: Hash, entries: Record<string, unknown>): void {
  const keys = sortedKeys(hash, entries);
  let size = 0;
  // JSON leaves out undefined properties, so they cannot count.
  for (const { key } of keys) if (entries[key] !== undefined) size++;
  addSize(hash, '{', size);
  for (const { key, label } of keys) {
    const value = entries[key];
    if (value === undefined) continue;
    addText(hash, label);
    add(hash, value);
  }
}

function addSize(hash: Hash, bracket: '[' | '{', size: number): void {
  addText(hash, bracket);
  addText(hash, String(size));
  addText(hash, ';');
}

function sortedKeys(hash: Hash, entries: object): readonly LabelledKey[] {
  const keys = Object.keys(entries);
  const last = keys.at(-1);
  if (last === undefined) return [];
  const known = hash.orders.get(last);
  if (known && isSame(known.keys, keys)) return known.sorted;
  const sorted = keys.toSorted().map((key) => ({ key, label: `${key.length}:${key}` }));
  hash.orders.set(last, { keys, sorted });
  return sorted;
}

function isSame(some: readonly string[], others: readonly string[]): boolean {
  return some.length === others.length && some.every((key, i) => key === others[i]);
}

/** Only the characters count, not how they are split over calls. Joining texts first is slower. */
function addText(hash: Hash, text: string): void {
  let { a, b } = hash;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x9e3779b1);
    a ^= a >>> 15;
    b = Math.imul(b ^ code, 0x5f356495);
    b ^= b >>> 13;
  }
  hash.a = a;
  hash.b = b;
}

function mix(a: number, b: number): number {
  const mixed = Math.imul(a ^ (a >>> 16), 0x85ebca6b) ^ Math.imul(b ^ (b >>> 13), 0xc2b2ae35);
  return (mixed ^ (mixed >>> 16)) >>> 0;
}
