import { describe, expect, it } from 'vitest';
import { CONFIG, quadrantAt, type GameState, type HospitalRoomKind, type ItemType, type LootState, type Site } from '../../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../../src/sim/hospital.ts';
import { signsFor, stockLargePlace } from '../../../src/sim/large-loot.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../../src/sim/places.ts';
import { gameOf, islandOf, type Seeds } from '../games.ts';

const count = (items: readonly { type: ItemType }[], type: ItemType) => items.filter((item) => item.type === type).length;
const hospitalOf = ({ sites }: GameState) => sites.find(({ kind }) => kind === 'hospital') as Site;
const placeIn = (game: GameState) => describePlace(game, placeOfSite(hospitalOf(game)));
const openedIn = (game: GameState) => game.traces[placeOfSite(hospitalOf(game))]?.opened ?? [];

export function checkMedicine(seeds: Seeds): void {
  const games = seeds.map(gameOf);
  const gamesWith = (loot: LootState) => games.filter((game) => hospitalOf(game).loot === loot);

  describe('medicine in the hospital', () => {
    it('is in the state that its seed gives', () => {
      for (const game of games) expect(hospitalOf(game)).toMatchObject(stockLargePlace(game.seed, 'hospital'));
    });

    it('is as much as its state says, and none at all once stripped', () => {
      for (const game of games) {
        const { loot, items } = hospitalOf(game);
        for (const type of ['bandages', 'medicine-kit'] as const) {
          const { min, max } = CONFIG.hospital.stock[loot as LootState][type];
          expect(count(items, type)).toBeGreaterThanOrEqual(min);
          expect(count(items, type)).toBeLessThanOrEqual(max);
        }
        expect(items.length === 0).toBe(loot === 'stripped');
      }
    });

    it('lies in things of its own that nobody has opened, and so do the keys', () => {
      for (const game of games) {
        const things = hoardsIn(game, placeIn(game)).map(({ thing }) => thing);
        expect(things).toHaveLength(hospitalOf(game).items.length + 1);
        expect(new Set(things).size).toBe(things.length);
        expect(things.filter((thing) => openedIn(game).includes(thing))).toEqual([]);
      }
    });

    it('includes kits in the pharmacy more than anywhere else', () => {
      const found = new Map<HospitalRoomKind, number>();
      for (const game of games) {
        const { things } = placeIn(game);
        for (const { item, thing } of hoardsIn(game, placeIn(game))) {
          if (item.type !== 'medicine-kit') continue;
          const room = HOSPITAL_ROOMS[things[thing]?.room as number] as HospitalRoomKind;
          found.set(room, (found.get(room) ?? 0) + 1);
        }
      }
      const { pharmacy = 0, ...others } = Object.fromEntries(found);
      expect(pharmacy).toBeGreaterThan(Object.values(others).reduce((a, b) => a + b, 0));
    });

    it('leaves nothing opened when full, some things when partly emptied, and everything but what holds the keys when stripped', () => {
      for (const game of gamesWith('full')) expect(openedIn(game)).toEqual([]);
      for (const game of gamesWith('partly-emptied')) {
        expect(openedIn(game).length).toBeGreaterThan(0);
        expect(openedIn(game).length).toBeLessThan(placeIn(game).things.length);
      }
      for (const game of gamesWith('stripped')) expect(openedIn(game)).toHaveLength(placeIn(game).things.length - 1);
    });

    it('has signs in the entrance that match it', () => {
      for (const game of games) expect(signsFor(game, 0, placeIn(game))).toBe(hospitalOf(game).loot);
    });
  });

  describe('bandages elsewhere', () => {
    it('are a few in lots outside the area of the base, and kits are nowhere', () => {
      for (const { sites, start } of seeds.map(islandOf)) {
        const others = sites.filter(({ kind }) => kind !== 'hospital');
        const holders = others.filter(({ items }) => count(items, 'bandages') > 0);
        expect(holders).toHaveLength(CONFIG.sites.bandages);
        expect(others.flatMap(({ items }) => items).filter(({ type }) => type === 'medicine-kit')).toEqual([]);
        for (const { kind, position, items } of holders) {
          expect(kind).toBe('lot');
          expect(items.length).toBeLessThanOrEqual(CONFIG.sites.lotItems.max);
          expect(quadrantAt(position)).not.toEqual(quadrantAt(start));
        }
      }
    });
  });
}
