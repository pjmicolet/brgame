export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** The value itself, for where it can never be missing. */
export function required<T>(value: T, message: string): NonNullable<T> {
  assert(value !== null && value !== undefined, message);
  return value;
}
