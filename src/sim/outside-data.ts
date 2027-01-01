/** For reading data that may come from anywhere, such as a file. */

export type Fields = Readonly<Record<string, unknown>>;

export const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Short enough for a message. */
export const show = (value: unknown): string => (JSON.stringify(value) ?? 'missing').slice(0, 60);
