import { onTestFinished } from 'vitest';
import { fingerprint } from '../../src/sim/fingerprint.ts';
import { CONFIG, type ItemType, type Site } from '../../src/sim/index.ts';

/** How the game was before some later rules, to compare the rest of it with what it was. */

/** What came later as well. */
const LATER_ITEMS: readonly ItemType[] = ['radar', 'bandages', 'ammunition'];
export const withoutLaterItems = (sites: readonly Site[]): Site[] =>
  sites.map((site) => ({ ...site, items: site.items.filter(({ type }) => !LATER_ITEMS.includes(type)) }));

/** Back then the only gun was one that hit often, and never critically. */
export function useFormerGun(): void {
  const { items, fighting } = CONFIG;
  const { bag, cache } = items;
  const { weapons, shots, guns, gunMostDamagePercent } = fighting;
  onTestFinished(() => {
    Object.assign(items, { bag, cache });
    Object.assign(fighting, { weapons, shots, guns, gunMostDamagePercent });
  });
  const formerly = (table: readonly { type: string; weight: number }[]) =>
    table.filter(({ type }) => type !== 'automatic').map((one) => (one.type === 'pistol' ? { ...one, weight: 2 } : one));
  Object.assign(items, { bag: formerly(bag), cache: formerly(cache) });
  Object.assign(fighting, {
    weapons: { ...weapons, pistol: { hit: 72, damage: 44 } },
    shots: { ...shots, pistol: 5 },
    guns: { ...guns, pistol: { criticalPercent: 0, burst: 1 } },
    gunMostDamagePercent: fighting.mostDamagePercent,
  });
}

/** With that gun under its former name. */
export const formerFingerprint = <T>(value: T): string =>
  fingerprint(JSON.parse(JSON.stringify(value).replaceAll('"pistol"', '"gun"')));
