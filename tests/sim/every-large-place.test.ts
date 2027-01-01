import { describe, expect, it } from 'vitest';
import { CONFIG, quadrantAt, type LargePlaceText, type Site } from '../../src/sim/index.ts';
import { Building, roomKindsOf, spotKey } from '../../src/sim/building.ts';
import { DIRECTIONS } from '../../src/sim/directions.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { createItem, isEscapeItem } from '../../src/sim/items.ts';
import { noticeLargePlaces } from '../../src/sim/knowledge.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { isLarge, LARGE_PLACES, largeKinds } from '../../src/sim/large-places.ts';
import { explore } from '../../src/sim/paths.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { fits, placeTexts } from '../../src/sim/readings.ts';
import { thingAhead } from '../../src/sim/walking.ts';
import { soloGame } from './helpers.ts';
import { HERE, person, scene } from './people.ts';

const SEEDS = Array.from({ length: 40 }, (_, seed) => seed);
const { largeSeenFrom } = CONFIG.sites;

describe('every island', () => {
  it('has one of each large place, which can be walked to and is not in the area of the base', () => {
    for (const seed of SEEDS) {
      const { map, sites, start } = generateIsland(seed);
      const large = sites.filter(({ kind }) => isLarge(kind));
      expect(large.map(({ kind }) => kind)).toEqual(['hospital', 'mine', 'power-station', 'lighthouse', 'harbour']);
      const reach = explore(map, start, [], map.width * map.height);
      for (const { kind, position } of large) {
        expect(reach.includes(position), `seed ${seed}, ${kind}`).toBe(true);
        expect(quadrantAt(position), `seed ${seed}, ${kind}`).not.toEqual(quadrantAt(start));
      }
    }
  });
});

describe.each(largeKinds())('the %s', (kind) => {
  const placeOn = (seed: number) => {
    const state = soloGame(seed);
    const site = state.sites.find((one) => one.kind === kind) as Site;
    return { state, site, place: describePlace(state, placeOfSite(site)) };
  };
  const { rooms, things } = placeOn(1).place;
  const { texts } = LARGE_PLACES[kind];
  const isUseful = ({ tells }: LargePlaceText) => tells !== 'nothing-useful';

  it('has no room that cannot be reached from the entrance, through locked doors as well', () => {
    const reached = new Set([0]);
    for (const room of reached) {
      for (const door of [...(rooms[room]?.doors ?? []), ...(rooms[room]?.lockedDoors ?? [])]) reached.add(door);
    }
    expect(reached.size).toBe(rooms.length);
  });

  it('has nothing to search that cannot be faced from a free tile in its room, on foot from the entrance', () => {
    const { place } = placeOn(1);
    const { plan } = place.building as Building;
    const building = new Building(plan);
    const reached = building.walkFrom(plan.start);
    const stances = building
      .spots()
      .filter((spot) => reached.has(spotKey(spot)))
      .flatMap((spot) => DIRECTIONS.map((facing) => ({ ...spot, facing })))
      .filter((stance) => building.edgeAt(stance, stance.facing) === 'none');
    const faced = new Set(stances.map((stance) => thingAhead({ ...place, building }, stance)));
    expect(things.filter((_, id) => !faced.has(id))).toEqual([]);
  });

  it('has no weight for loot in passages, where others never search', () => {
    const { plan, passages, loot } = LARGE_PLACES[kind];
    const weighted = roomKindsOf(plan).filter((room) => Object.values(loot.weights).some((weights) => room in weights));
    expect(weighted.filter((room) => passages.includes(room))).toEqual([]);
  });

  it('holds all of its loot, and some of it unless it is stripped', () => {
    for (const seed of SEEDS) {
      const { state, site, place } = placeOn(seed);
      const found = hoardsIn(state, place).filter(({ item }) => item.type !== 'keys' && !isEscapeItem(item.type));
      expect(found).toHaveLength(site.items.length);
      if (site.loot !== 'stripped') expect(site.items.length, `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it.skipIf(texts.all.length === 0)('has the right number of texts, about a third of them useful, in most rooms with something to search', () => {
    const searchable = new Set(things.map(({ room }) => room)).size;
    for (const seed of SEEDS) {
      const placed = placeTexts(seed, kind, things);
      expect(placed.size).toBeGreaterThanOrEqual(texts.total.min);
      expect(placed.size).toBeLessThanOrEqual(texts.total.max);
      const useful = [...placed.values()].filter(isUseful).length;
      expect(useful).toBeGreaterThanOrEqual(texts.useful.min);
      expect(useful).toBeLessThanOrEqual(texts.useful.max);
      expect(new Set([...placed.keys()].map((id) => things[id]?.room)).size).toBeGreaterThan(searchable / 2);
    }
  });

  it.skipIf(texts.all.length === 0)('has its texts only where someone would leave them', () => {
    const neverOn = ['operating-table', 'slab', 'trolley', 'crate', 'sacks', 'sink', 'sofa', 'curtain'];
    for (let seed = 0; seed < 200; seed++) {
      const holders = [...placeTexts(seed, kind, things).keys()].map((id) => things[id]?.furniture);
      expect(holders, `seed ${seed}`).not.toContain(undefined);
      expect(holders.filter((holder = '') => neverOn.includes(holder)), `seed ${seed}`).toEqual([]);
    }
  });

  it('has texts that are short, in plain characters, and fit something in every room they are for', () => {
    for (const text of texts.all) {
      expect(text.text.length, text.id).toBeLessThanOrEqual(200);
      expect(text.source + text.text, text.id).toMatch(/^[ -~]+$/);
      for (const roomKind of text.rooms) {
        const hasSpot = things.some((thing) => rooms[thing.room]?.kind === roomKind && fits(text, kind, thing));
        expect(hasSpot, `${text.id} in ${roomKind}`).toBe(true);
      }
    }
  });

  it('is learned of by coming near and by radar', () => {
    const noticedFrom = (tiles: number) => {
      const draft = scene([person(1, { items: [createItem('radar')] })]);
      draft.sites = [{ id: 0, kind, position: { x: HERE.x + tiles, y: HERE.y }, ...stockLargePlace(draft.seed, kind) }];
      return noticeLargePlaces(draft).flatMap((event) => (event.type === 'learned-of-place' ? [[event.contestantId, event.how]] : []));
    };
    expect(noticedFrom(largeSeenFrom)).toEqual([[0, 'saw'], [1, 'saw']]);
    expect(noticedFrom(largeSeenFrom + 1)).toEqual([[1, 'radar']]);
  });
});

it('no text outside the hospital points to it', () => {
  const texts = largeKinds().filter((kind) => kind !== 'hospital').flatMap((kind) => LARGE_PLACES[kind].texts.all);
  for (const { id, source, text } of texts) expect(source + text, id).not.toMatch(/hospital/i);
});
