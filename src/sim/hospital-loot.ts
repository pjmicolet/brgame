import { required } from './assert.ts';
import { CONFIG } from './config.ts';
import { createItem, drawWeighted } from './items.ts';
import { describePlace, hoardsIn, placeOfSite, traceOf, type Place } from './places.ts';
import { between, createRng, deriveRng, RNG_STREAM, shuffle } from './rng.ts';
import type { ContestantId, GameState, LootState, MedicineType, Site, Trace } from './types.ts';

/** What others had left in the hospital by the start of the run, and the signs of it. */

/** `asked` is for scenarios. Otherwise the state is drawn from the seed. */
export function stockHospital(seed: number, asked?: LootState): Required<Pick<Site, 'items' | 'loot'>> {
  const rng = createRng(seed, RNG_STREAM.hospitalLoot);
  const drawn = drawWeighted<LootState>(rng, CONFIG.hospital.loot);
  const loot = asked ?? drawn;
  const draw = (type: MedicineType) => {
    const { min, max } = CONFIG.hospital.stock[loot][type];
    return Array.from({ length: between(rng, min, max) }, () => createItem(type));
  };
  return { loot, items: [...draw('medicine-kit'), ...draw('bandages')] };
}

/** What the searches from before the run left behind: things that were opened, none of which hold anything now. */
export function earlierTraces(state: GameState): Record<string, Trace> {
  const site = state.sites.find(({ kind }) => kind === 'hospital');
  if (!site) return {};
  const place = describePlace(state, placeOfSite(site));
  const holding = new Set(hoardsIn(state, place).map(({ thing }) => thing));
  const empty = place.things.map((_, id) => id).filter((id) => !holding.has(id));
  shuffle(deriveRng(state.seed, RNG_STREAM.hospitalLoot, site.id), empty);
  const percent = CONFIG.hospital.searchedPercent[lootOf(site)];
  const opened = empty.slice(0, Math.round((empty.length * percent) / 100));
  return opened.length > 0 ? { [place.id]: { opened, taken: [], since: 0 } } : {};
}

/** What the hospital looks like to someone who comes in now. What they took themselves counts as still there. */
export function signsFor(state: GameState, visitor: ContestantId, { id, site }: Place): LootState {
  const hospital = required(site, `Place ${id} is not the hospital`);
  const isMedicine = (item: number) => item < hospital.items.length;
  const takenByOthers = traceOf(state, id)?.taken.filter(({ item, by }) => isMedicine(item) && by !== visitor).length ?? 0;
  if (takenByOthers === 0) return lootOf(hospital);
  return takenByOthers < hospital.items.length ? 'partly-emptied' : 'stripped';
}

const lootOf = ({ id, loot }: Site): LootState => required(loot, `Site ${id} has no state of its loot`);
