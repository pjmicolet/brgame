import { describe, expect, it } from 'vitest';
import { CONFIG, quadrantAt, type LargeKind, type Site } from '../../../src/sim/index.ts';
import { generateIsland, type Island } from '../../../src/sim/island.ts';
import { isLarge, largeKinds } from '../../../src/sim/large-places.ts';
import { sparedZones } from '../../../src/sim/zones.ts';
import { MILL } from '../mill.ts';

const siteOf = (sites: readonly Site[], kind: LargeKind) => sites.find((site) => site.kind === kind) as Site;
const areaOf = ({ position }: Pick<Site, 'position'>) => quadrantAt(position);

/** The islands of the first seeds, made before `addMill`. */
export function checkIslandsWithMill(withoutMill: readonly Island[]): void {
  describe('an island with one more large place', () => {
    const islands = withoutMill.map((_, seed) => generateIsland(seed));

    it('has one of each, away from the base and from other sites', () => {
      for (const island of islands) {
        const large = island.sites.filter(({ kind }) => isLarge(kind));
        expect(large.map(({ kind }) => kind)).toEqual(largeKinds());
        for (const site of large) {
          expect(areaOf(site)).not.toEqual(quadrantAt(island.start));
          expect(island.sites.filter(({ position }) => position.x === site.position.x && position.y === site.position.y)).toEqual([site]);
        }
      }
    });

    it('is otherwise the same as without it', () => {
      islands.forEach(({ sites, ...island }, seed) => {
        expect({ ...island, sites: sites.filter(({ kind }) => kind !== MILL) }).toEqual(withoutMill[seed]);
      });
    });

    it('keeps the areas of all open for the first days', () => {
      islands.forEach(({ sites }) => {
        const spared = sparedZones(sites, CONFIG.zones.largePlaceOpenDays);
        for (const kind of largeKinds()) expect(spared).toContainEqual(areaOf(siteOf(sites, kind)));
        expect(sparedZones(sites, CONFIG.zones.largePlaceOpenDays + 1)).toEqual([]);
      });
    });
  });
}
