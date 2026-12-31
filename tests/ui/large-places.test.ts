import { describe, expect, it } from 'vitest';
import { HOSPITAL, lookOf } from '../../src/sim/index.ts';
import { largePlaceOf } from '../../src/sim/large-places.ts';
import { artFor } from '../../src/ui/crawl/art.ts';
import { largeArt } from '../../src/ui/largeArt.ts';
import { isAtLargePlace, largeWords } from '../../src/ui/largeWords.ts';
import { describeArrival } from '../../src/ui/placeText.ts';
import { addMill, MILL } from '../sim/mill.ts';

addMill();

describe('what a large place looks like', () => {
  const mill = largePlaceOf(MILL).plan;

  it('is chosen by the look of the place, and painted over its own plan', () => {
    const art = artFor(mill, lookOf(MILL) ?? 'hospital');
    expect(art.building.plan).toBe(mill);
    expect(art.look.tiles).toHaveLength(mill.levels.length);
    expect(art.look.tiles[0]).toHaveLength(mill.levels[0]?.length ?? 0);
  });

  it('is painted once for each place, and never mistaken for that of another', () => {
    const hospital = artFor(HOSPITAL, 'hospital');
    const other = artFor(mill, 'hospital');
    expect(artFor(HOSPITAL, 'hospital')).toBe(hospital);
    expect(artFor(mill, 'hospital')).toBe(other);
    expect(other.building.plan).not.toBe(hospital.building.plan);
  });

  it('is not there for places that are not large', () => {
    for (const kind of ['lot', 'base', 'house', 'forest'] as const) {
      expect(largeArt(kind)).toBeNull();
      expect(largeWords(kind)).toBeNull();
    }
    expect(largeArt('hospital')?.sign).toBe('below');
  });
});

describe('the words for a large place', () => {
  it('names the place on coming in only where it is that one', () => {
    expect(describeArrival({ placeKind: 'hospital', roomKind: 'entrance-hall' })).toBe('The entrance hall of the hospital.');
    expect(describeArrival({ placeKind: 'hospital', roomKind: 'ward' })).toBe('A ward. The tiles are cold underfoot.');
  });

  it('knows which scenarios start at one', () => {
    expect(isAtLargePlace('hospital-ward')).toBe(true);
    expect(isAtLargePlace('pharmacy-axe')).toBe(false);
  });
});
