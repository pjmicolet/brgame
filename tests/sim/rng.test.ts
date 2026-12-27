import { describe, expect, it } from 'vitest';
import { createRng, nextFloat, nextInt, nextUint32, shuffle } from '../../src/sim/rng.ts';
import { roundTrip } from './helpers.ts';

const draw = (rng: ReturnType<typeof createRng>, count: number) =>
  Array.from({ length: count }, () => nextUint32(rng));

describe('rng', () => {
  it('repeats for the same seed and stream, and differs otherwise', () => {
    const base = draw(createRng(7, 0), 20);
    expect(draw(createRng(7, 0), 20)).toEqual(base);
    expect(draw(createRng(8, 0), 20)).not.toEqual(base);
    expect(draw(createRng(7, 1), 20)).not.toEqual(base);
  });

  it('continues identically after a JSON round trip', () => {
    const rng = createRng(7, 0);
    draw(rng, 5);
    const copy = roundTrip(rng);
    expect(draw(copy, 20)).toEqual(draw(rng, 20));
  });

  it.each([-1, 1.5, 2 ** 32, Number.NaN])('rejects seed %s', (seed) => {
    expect(() => createRng(seed, 0)).toThrow(RangeError);
  });

  it('accepts the smallest and largest seeds', () => {
    expect(() => [createRng(0, 0), createRng(2 ** 32 - 1, 0)]).not.toThrow();
  });

  it('draws integers evenly within bounds', () => {
    const rng = createRng(1, 0);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) {
      const value = nextInt(rng, 6);
      counts[value] = (counts[value] ?? Number.NaN) + 1;
    }
    expect(counts).toHaveLength(6);
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });

  it.each([0, -1, 1.5, 2 ** 32 + 1])('rejects bound %s', (bound) => {
    expect(() => nextInt(createRng(1, 0), bound)).toThrow(RangeError);
  });

  it('draws floats in [0, 1)', () => {
    const rng = createRng(1, 0);
    for (let i = 0; i < 10_000; i++) {
      const value = nextFloat(rng);
      expect(value >= 0 && value < 1).toBe(true);
    }
  });

  it('shuffles without losing items', () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const shuffled = [...items];
    shuffle(createRng(1, 0), shuffled);
    expect(shuffled).not.toEqual(items);
    expect(shuffled.toSorted((a, b) => a - b)).toEqual(items);
  });
});
