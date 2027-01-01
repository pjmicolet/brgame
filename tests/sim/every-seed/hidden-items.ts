import { describe, expect, it } from 'vitest';
import { CONFIG, quadrantAt, step, type GameState } from '../../../src/sim/index.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../../src/sim/places.ts';
import { aloneOn, gameOf, islandOf, seedsBelow, type Seeds } from '../games.ts';
import { accept, patchContestant, playerOf } from '../helpers.ts';

const { radars, ammunition: { cache, lot, rounds } } = CONFIG.sites;
const isRadar = ({ type }: { type: string }) => type === 'radar';
const isAmmunition = ({ type }: { type: string }) => type === 'ammunition';
const isLater = (item: { type: string }) => isRadar(item) || item.type === 'bandages' || isAmmunition(item);

export function checkHiddenItems(seeds: Seeds): void {
  describe('radars on the island', () => {
    it('are four, in lots and caches outside the area of the base, on every seed', () => {
      expect(radars).toBe(4);
      for (const seed of seeds) {
        const { sites, start } = islandOf(seed);
        const holders = sites.filter(({ items }) => items.some(isRadar));
        expect(holders.flatMap(({ items }) => items.filter(isRadar)), `seed ${seed}`).toHaveLength(radars);
        for (const { kind, position } of holders) {
          expect(['lot', 'cache']).toContain(kind);
          expect(quadrantAt(position)).not.toEqual(quadrantAt(start));
        }
      }
    });

    it('can each be found, and in a building in a thing of their own', () => {
      for (const seed of seeds.slice(0, 25)) {
        const game = aloneOn(seed);
        for (const site of game.sites.filter(({ items }) => items.some(isRadar))) {
          const here = describePlace(game, placeOfSite(site));
          const hoards = hoardsIn(game, here);
          const thing = hoards.find(({ item }) => isRadar(item))?.thing as number;
          if (site.kind === 'lot') expect(hoards.filter((hoard) => hoard.thing === thing)).toHaveLength(1);
          const location = { place: here.id, room: here.things[thing]?.room as number };
          let state = patchContestant(game, 0, { position: site.position, discovered: [site.id], location });
          for (let i = 0; i < 20 && !playerOf(state).items.some(isRadar); i++) {
            state = accept(step(state, { type: 'inspect', thing }));
          }
          expect(playerOf(state).items.some(isRadar), `seed ${seed}, site ${site.id}`).toBe(true);
        }
      }
    });
  });

  describe('what else lies on the island', () => {
    it('stays where it was, with a radar, bandages or ammunition beside it', () => {
      for (const seed of seeds.slice(0, 25)) {
        const game = gameOf(seed);
        for (const site of game.sites.filter(({ kind, items }) => kind !== 'hospital' && items.some(isLater))) {
          const without = { ...site, items: site.items.filter((item) => !isLater(item)) };
          const before = { ...game, sites: game.sites.map((one) => (one === site ? without : one)) };
          const hoards = (state: GameState) => hoardsIn(state, describePlace(state, placeOfSite(site)));
          expect(hoards(game).filter(({ item }) => !isLater(item))).toEqual(hoards(before));
        }
      }
    });
  });

  describe('ammunition on the island', () => {
    it('lies in a few caches and lots outside the area of the base, on every seed', () => {
      for (const seed of seeds) {
        const { sites, start } = islandOf(seed);
        const holders = sites.filter(({ items }) => items.some(isAmmunition));
        for (const [kind, { min, max }] of Object.entries({ cache, lot })) {
          const count = holders.filter((site) => site.kind === kind).length;
          expect(count, `seed ${seed}, ${kind}`).toBeGreaterThanOrEqual(min);
          expect(count, `seed ${seed}, ${kind}`).toBeLessThanOrEqual(max);
        }
        expect(holders.every(({ kind }) => kind === 'cache' || kind === 'lot')).toBe(true);
        for (const { position } of holders) expect(quadrantAt(position)).not.toEqual(quadrantAt(start));
      }
    });

    it('comes in small numbers of rounds, of every size', () => {
      const sizes = seeds.slice(0, 100).flatMap((seed) => islandOf(seed).sites.flatMap(({ items }) => items.filter(isAmmunition).map((item) => item.rounds ?? 0)));
      expect([...new Set(sizes)].sort((a, b) => a - b)).toEqual(seedsBelow(rounds.max + 1).slice(rounds.min));
    });

    it('is in nobody\'s bag at the start', () => {
      for (const seed of seeds.slice(0, 50)) expect(gameOf(seed).contestants.some(({ items }) => items.some(isAmmunition))).toBe(false);
    });

    it('leaves everything else in a place where it was', () => {
      for (const seed of seeds.slice(0, 25)) {
        const game = gameOf(seed);
        for (const site of game.sites.filter(({ items }) => items.some(isAmmunition))) {
          const without = { ...site, items: site.items.filter((item) => !isAmmunition(item)) };
          const before = { ...game, sites: game.sites.map((one) => (one === site ? without : one)) };
          const hoards = (state: GameState) => hoardsIn(state, describePlace(state, placeOfSite(site)));
          expect(hoards(game).filter(({ item }) => !isAmmunition(item))).toEqual(hoards(before));
        }
      }
    });
  });
}
