/**
 * A short code for a value made of plain data. Equal data gives an equal code, whatever the order
 * of its properties and also after a trip through JSON. Different data almost never does.
 */
export function fingerprint(value: unknown): string {
  const hash: Hash = { a: 0xdeadbeef, b: 0x41c6ce57 };
  add(hash, value);
  const { a, b } = hash;
  return [mix(a, b), mix(b, a)].map((half) => half.toString(16).padStart(8, '0')).join('');
}

interface Hash {
  a: number;
  b: number;
}

function add(hash: Hash, value: unknown): void {
  if (typeof value !== 'object' || value === null) {
    // The type keeps 1 and '1' apart. Negative zero becomes 0, as it does in JSON.
    addText(hash, `${typeof value}:${String(value)};`);
  } else if (Array.isArray(value)) {
    addText(hash, `[${value.length};`);
    for (const item of value) add(hash, item);
  } else {
    const entries = value as Record<string, unknown>;
    // JSON leaves out undefined properties, so they cannot count.
    const keys = Object.keys(entries).filter((key) => entries[key] !== undefined).sort();
    addText(hash, `{${keys.length};`);
    for (const key of keys) {
      addText(hash, `${key.length}:${key}`);
      add(hash, entries[key]);
    }
  }
}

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
