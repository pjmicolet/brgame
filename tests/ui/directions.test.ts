import { describe, expect, it } from 'vitest';
import { DIRECTIONS, facingTowards, nextTile, turned } from '../../src/ui/directions.ts';
import { sightingOf, toScreen, lensThrough } from '../../src/ui/projection.ts';

describe('looking around', () => {
  it('turns through all four ways and back', () => {
    expect(turned('north', 1)).toBe('east');
    expect(turned('north', -1)).toBe('west');
    expect(turned('west', 1)).toBe('north');
    expect(turned('east', 2)).toBe('west');
  });

  it('puts the tile someone faces straight ahead, and the next one round to the right', () => {
    const here = { x: 40, y: 60 };
    for (const facing of DIRECTIONS) {
      const ahead = sightingOf(here, facing, nextTile(here, facing));
      expect(ahead.depth).toBeCloseTo(1);
      expect(ahead.across).toBeCloseTo(0);
      const right = sightingOf(here, facing, nextTile(here, turned(facing, 1)));
      expect(right.depth).toBeCloseTo(0);
      expect(right.across).toBeCloseTo(1);
    }
  });

  it('agrees with the map view when facing north', () => {
    const lens = lensThrough({ centreX: 128, horizonY: 56, y: 147, depth: 112, scale: 1.35 });
    const eye = { x: 100, y: 200 };
    const place = { x: 130, y: 120 };
    const { depth, across } = sightingOf(eye, 'north', place);
    const at = toScreen(lens, eye, place);
    expect(at?.scale).toBeCloseTo(lens.focal / depth);
    expect(at?.x).toBeCloseTo(lens.centreX + across * (lens.focal / depth));
  });

  it('faces a discovery so that it is within the quarter of the horizon in view', () => {
    const from = { x: 50, y: 50 };
    for (let dx = -8; dx <= 8; dx++) {
      for (let dy = -8; dy <= 8; dy++) {
        if (dx === 0 && dy === 0) continue;
        const to = { x: 50 + dx, y: 50 + dy };
        const { depth, across } = sightingOf(from, facingTowards(from, to), to);
        expect(depth).toBeGreaterThan(0);
        expect(Math.abs(across)).toBeLessThanOrEqual(depth);
      }
    }
  });
});
