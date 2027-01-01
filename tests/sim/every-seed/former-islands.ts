import { expect, it } from 'vitest';
import { generateIsland, type Island } from '../../../src/sim/island.ts';
import { isLarge } from '../../../src/sim/large-places.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../../src/sim/places.ts';
import { formerFingerprint, useFormerGun, withoutLaterItems } from '../former-rules.ts';
import { aloneOn, type Seeds } from '../games.ts';

const GROUP = 20;
/** For each group of seeds, from the commit before a cache became a single crate, and so without what caches look like. */
const BEFORE = [
  'be516586a145a3a2', '5de4c73764e88886', 'dcb70593d00385a3', 'dc84c85852884c87', '1f548c9bacd9fd66',
  'fb776cb8562c2075', '78eff2be90a195cf', 'd41f7936fff2c335', '8956634608cfb8df', '693be52a3615fe97',
];

function describeIsland(seed: number, { map, start, sites }: Island) {
  const others = withoutLaterItems(sites).filter(({ kind }) => !isLarge(kind));
  const state = { ...aloneOn(0), seed, map, sites: others };
  const places = others
    .filter(({ kind }) => kind !== 'base' && kind !== 'cache')
    .map((site) => {
      const place = describePlace(state, placeOfSite(site));
      const rooms = place.rooms.map(({ kind, doors, secondExit }) => ({ kind, doors, secondExit }));
      expect(place.rooms.every(({ canLeave }) => canLeave) && place.building === undefined).toBe(true);
      return { kind: place.kind, rooms, things: place.things, hoards: hoardsIn(state, place) };
    });
  return { map, start, sites: others, places };
}

/** Only looks at whole groups of seeds, from 0. */
export function checkFormerIslands(seeds: Seeds): void {
  it('the rest of the island is what it was before there were large places', () => {
    aloneOn(0);
    useFormerGun();
    const now = BEFORE.slice(0, Math.floor(seeds.length / GROUP)).map((_, group) => {
      const inGroup = seeds.slice(GROUP * group, GROUP * (group + 1));
      return formerFingerprint(inGroup.map((seed) => describeIsland(seed, generateIsland(seed))));
    });
    expect(now.length).toBeGreaterThan(1);
    expect(now).toEqual(BEFORE.slice(0, now.length));
  });
}
