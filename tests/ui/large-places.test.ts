import { describe, expect, it, vi } from 'vitest';
import { HOSPITAL, lookOf } from '../../src/sim/index.ts';
import { largeKinds, largePlaceOf } from '../../src/sim/large-places.ts';
import { roomKindsOf } from '../../src/sim/building.ts';
import { artFor } from '../../src/ui/crawl/art.ts';
import { largeArt } from '../../src/ui/largeArt.ts';
import { isAtLargePlace, LARGE_WORDS, largeWords } from '../../src/ui/largeWords.ts';
import { describeArrival, roomName } from '../../src/ui/placeText.ts';
import { addMill, MILL } from '../sim/mill.ts';

addMill();

/** Counts what is painted of the things that belong to a hospital. */
const ofAHospital = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/crawl/wallArt.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/ui/crawl/wallArt.ts')>();
  const made = () => () => ofAHospital;
  return {
    ...original,
    anatomy: ofAHospital, coats: ofAHospital, eyeChart: ofAHospital, films: ofAHospital, hands: ofAHospital,
    radiation: ofAHospital, teeth: ofAHospital, seascape: ofAHospital, basins: ofAHospital, portrait: ofAHospital,
    directory: made(), drawers: made(), medicine: made(), bigLetter: made(),
  };
});

const OTHERS = ['mine', 'power-station', 'lighthouse'] as const;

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
    expect(isAtLargePlace('mine')).toBe(true);
    expect(isAtLargePlace('pharmacy-axe')).toBe(false);
  });

  it('has a name for every room of every plan', () => {
    for (const kind of largeKinds()) {
      for (const room of roomKindsOf(largePlaceOf(kind).plan)) expect(roomName(room)).toBeTruthy();
    }
  });

  it('says nothing of a hospital in the other places', () => {
    for (const kind of OTHERS) {
      const rooms = roomKindsOf(largePlaceOf(kind).plan);
      const said = rooms.flatMap((roomKind) => [roomName(roomKind), describeArrival({ placeKind: kind, roomKind })]);
      expect(JSON.stringify([LARGE_WORDS[kind], said])).not.toMatch(/hospital/i);
    }
  });
});

describe('the other large places', () => {
  it('each have a name, an icon and a sprite of their own', () => {
    for (const pick of [
      (kind: (typeof OTHERS)[number] | 'hospital') => largeWords(kind)?.name,
      (kind: (typeof OTHERS)[number] | 'hospital') => largeArt(kind)?.icon.join(),
      (kind: (typeof OTHERS)[number] | 'hospital') => largeArt(kind)?.sprite,
    ]) {
      expect(new Set((['hospital', ...OTHERS] as const).map(pick)).size).toBe(OTHERS.length + 1);
    }
  });

  it('are painted on every tile, with nothing from the hospital', () => {
    ofAHospital.mockClear();
    for (const kind of OTHERS) {
      const { plan } = largePlaceOf(kind);
      const { building, look } = artFor(plan, lookOf(kind) ?? 'hospital');
      plan.levels.forEach((rows, level) =>
        rows.forEach((row, y) =>
          [...row].forEach((_, x) => expect(look.tiles[level]?.[y]?.[x] === null).toBe(building.roomAt({ level, x, y }) === null)),
        ),
      );
    }
    expect(ofAHospital).not.toHaveBeenCalled();
  });
});
