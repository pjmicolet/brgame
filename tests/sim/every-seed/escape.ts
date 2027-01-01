import { describe, expect, it } from 'vitest';
import type { EscapeItemType, LargeKind, LargePlaceText, LootState, Site } from '../../../src/sim/index.ts';
import { codePlaces } from '../../../src/sim/collar-code.ts';
import { stockLargePlace } from '../../../src/sim/large-loot.ts';
import { LARGE_PLACES } from '../../../src/sim/large-places.ts';
import { explore } from '../../../src/sim/paths.ts';
import { describePlace, hoardsIn, placeOfSite, type Place } from '../../../src/sim/places.ts';
import { placeTexts } from '../../../src/sim/readings.ts';
import { playerInRoom } from '../../../src/sim/walking.ts';
import { walkFor } from '../../../src/sim/ways.ts';
import { aloneOn, gameOf, type Seeds } from '../games.ts';
import { patchContestant, playerOf } from '../helpers.ts';

/** What it takes to get off the island: the parts of the code, the tool for the collar, and the fuel and battery of the boat. */

export const FOUND_IN: Readonly<Record<EscapeItemType, LargeKind>> = { 'collar-tool': 'power-station', 'boat-battery': 'power-station', 'boat-fuel': 'harbour' };
export const ESCAPE_ITEMS = Object.keys(FOUND_IN) as EscapeItemType[];
const isPart = ({ tells }: LargePlaceText) => tells === 'code-part';

/** Rooms that take no key and no torch. */
function openRooms(kind: LargeKind, { rooms }: Place): Set<number> {
  const dark: readonly unknown[] = LARGE_PLACES[kind].locks.darkRooms;
  const open = new Set([0]);
  for (const room of open) {
    for (const door of rooms[room]?.doors ?? []) if (!dark.includes(rooms[door]?.kind)) open.add(door);
  }
  return open;
}

/** What it takes to escape and can be had without a key or torch, in places that can be walked to. */
function withinReach(seed: number): string[] {
  const state = gameOf(seed);
  const { map, sites } = state;
  const ground = explore(map, playerOf(state).position, [], map.width * map.height);
  return sites.flatMap((site) => {
    if (!(site.kind in LARGE_PLACES) || !ground.includes(site.position)) return [];
    const kind = site.kind as LargeKind;
    const place = describePlace(state, placeOfSite(site));
    const open = openRooms(kind, place);
    const isOpen = (thing: number) => open.has(place.things[thing]?.room ?? -1);
    const items = hoardsIn(state, place).filter(({ item, thing }) => item.type in FOUND_IN && isOpen(thing)).map(({ item }) => `${item.type} in ${kind}`);
    const parts = [...placeTexts(seed, kind, place.things)].filter(([thing, { tells }]) => tells === 'code-part' && isOpen(thing)).map(() => `part in ${kind}`);
    return [...items, ...parts];
  });
}

/** Nothing strips it before the run, but others can empty it later. */
const stockedPowerStation = (seed: number, loot: LootState) =>
  loot === 'stripped' ? { loot, items: [] } : stockLargePlace(seed, 'power-station', loot);

export function checkEscape(seeds: Seeds): void {
  // The way across the harbour at night is in `every-seed/harbour.ts`.
  it('every island has all it takes to escape, once and within reach', () => {
    const needed = [...codePlaces().map((kind) => `part in ${kind}`), ...ESCAPE_ITEMS.map((type) => `${type} in ${FOUND_IN[type]}`)].sort();
    expect(needed).toHaveLength(7);
    for (const seed of seeds) expect(withinReach(seed).sort(), `seed ${seed}`).toEqual(needed);
  });

  describe.each(codePlaces())('the part of the code in the %s', (kind) => {
    const { rooms, darkRooms } = LARGE_PLACES[kind].locks;
    const closed = [...rooms, ...darkRooms];

    it.each(LARGE_PLACES[kind].loot.states.map(({ type }) => type))('is there once and can be walked to without opening a door, when the place is %s', (state) => {
      for (const seed of seeds.slice(0, 60)) {
        const game = aloneOn(seed);
        const site = { ...(game.sites.find((one) => one.kind === kind) as Site), ...stockLargePlace(seed, kind, state) };
        const stocked = { ...game, sites: game.sites.map((one) => (one.id === site.id ? site : one)) };
        const place = describePlace(stocked, placeOfSite(site));
        const parts = [...placeTexts(seed, kind, place.things)].filter(([, text]) => isPart(text));
        expect(parts).toHaveLength(1);
        const [[thing]] = parts as [[number, LargePlaceText]];
        expect(closed).not.toContain(place.rooms[place.things[thing]?.room ?? -1]?.kind);
        const atEntrance = patchContestant(stocked, 0, { position: site.position, location: playerInRoom(stocked, place, 0) });
        expect(walkFor(atEntrance, { type: 'inspect', thing }).at(-1)).toEqual({ type: 'inspect', thing });
      }
    });
  });

  describe('the tool for the collar', () => {
    const { locks } = LARGE_PLACES['power-station'];

    it('is in one open, lit room of the power station in every run, whatever others took', () => {
      const shut: readonly unknown[] = [...locks.rooms, ...locks.darkRooms];
      for (const seed of seeds) {
        const game = gameOf(seed);
        for (const loot of ['full', 'partly-emptied', 'stripped'] as const) {
          const state = { ...game, sites: game.sites.map((site): Site => (site.kind === 'power-station' ? { ...site, ...stockedPowerStation(seed, loot) } : site)) };
          const tools = state.sites.flatMap((site) => {
            const place = describePlace(state, placeOfSite(site));
            const hoards = hoardsIn(state, place);
            return hoards
              .filter(({ item }) => item.type === 'collar-tool')
              .map(({ thing }) => ({
                kind: site.kind,
                isShut: shut.includes(place.rooms[place.things[thing]?.room as number]?.kind),
                sharedWith: hoards.filter((one) => one.thing === thing).length - 1,
              }));
          });
          expect(tools, `seed ${seed}, ${loot}`).toEqual([{ kind: 'power-station', isShut: false, sharedWith: 0 }]);
        }
      }
    });
  });
}
