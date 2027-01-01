import { required } from './assert.ts';
import { createItem, drawWeighted, type PlainItemType } from './items.ts';
import { isLarge, LARGE_PLACES, largePlaceOf, largeRng } from './large-places.ts';
import { describePlace, hoardsIn, placeOfSite, traceOf, type Place } from './places.ts';
import { between, deriveRng, RNG_STREAM, shuffle } from './rng.ts';
import type { ContestantId, GameState, LargeKind, LootState, PlaceId, Site, Trace } from './types.ts';

/** What others had left in a large place by the start of the run, and the signs of it. */

/** `asked` is for scenarios. Otherwise the state is drawn from the seed. */
export function stockLargePlace(seed: number, kind: LargeKind, asked?: LootState): Required<Pick<Site, 'items' | 'loot'>> {
  const { states, stock, types } = LARGE_PLACES[kind].loot;
  const rng = largeRng(seed, RNG_STREAM.largeLoot, kind);
  const drawn = drawWeighted<LootState>(rng, states);
  const loot = asked ?? drawn;
  const draw = (type: PlainItemType) => {
    const { min, max } = required(stock[loot][type], `The ${kind} has no stock of ${type}`);
    return Array.from({ length: between(rng, min, max) }, () => createItem(type));
  };
  return { loot, items: types.flatMap(draw) };
}

/** What the searches from before the run left behind: things that were opened, none of which hold anything now. */
export function earlierTraces(state: GameState): Record<PlaceId, Trace> {
  const traces: Record<PlaceId, Trace> = {};
  for (const site of state.sites.filter(({ kind }) => isLarge(kind))) {
    const opened = openedEarlier(state, site);
    if (opened.length > 0) traces[placeOfSite(site)] = { opened, searched: [], taken: [], since: 0 };
  }
  return traces;
}

function openedEarlier(state: GameState, site: Site): number[] {
  const place = describePlace(state, placeOfSite(site));
  const holding = new Set(hoardsIn(state, place).map(({ thing }) => thing));
  const empty = place.things.map((_, id) => id).filter((id) => !holding.has(id));
  shuffle(deriveRng(state.seed, RNG_STREAM.largeLoot, site.id), empty);
  const percent = largePlaceOf(site.kind).loot.searchedPercent[lootOf(site)];
  return empty.slice(0, Math.round((empty.length * percent) / 100));
}

/** What a large place looks like to someone who comes in now. What they took themselves counts as still there. */
export function signsFor(state: GameState, visitor: ContestantId, { id, site }: Place): LootState {
  const { items, ...rest } = required(site, `Place ${id} is not a large place`);
  const isLoot = (item: number) => item < items.length;
  const takenByOthers = traceOf(state, id)?.taken.filter(({ item, by }) => isLoot(item) && by !== visitor).length ?? 0;
  if (takenByOthers === 0) return lootOf(rest);
  return takenByOthers < items.length ? 'partly-emptied' : 'stripped';
}

const lootOf = ({ id, loot }: Pick<Site, 'id' | 'loot'>): LootState => required(loot, `Site ${id} has no state of its loot`);
