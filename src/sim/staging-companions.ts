import { hoursToTicks } from './clock.ts';
import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { areCompanions, separate } from './groups.ts';
import { createItem } from './items.ts';
import type { Rng } from './rng.ts';
import { kill } from './run.ts';
import { begin, bring, change, playerIn, standOutside, travelTogether } from './staging.ts';
import type { Contestant, ContestantId, DraftState } from './types.ts';

const HOURS_ASLEEP = 1;

/** Put the player outdoors with a knife, beside companions who are fast asleep. */
export function campWithCompanions(draft: DraftState, rng: Rng, count: number): DraftState {
  const { playerId } = draft;
  const ids = findCompanions(draft, count);
  standOutside(draft, rng);
  const { position, items } = playerIn(draft);
  change(draft, playerId, { items: [...items.filter(({ kind }) => kind !== 'weapon'), createItem('knife')] });
  for (const id of ids) {
    separate(draft, id);
    bring(draft, id, position);
    change(draft, id, { health: (draft.contestants[id] as Contestant).maxHealth });
  }
  travelTogether(draft, playerId, ids);
  for (const id of ids) begin(draft, id, { type: 'sleep', hours: CONFIG.npc.sleep.maxHours }, hoursToTicks(HOURS_ASLEEP));
  return draft;
}

function findCompanions(draft: DraftState, count: number): ContestantId[] {
  const chosen: ContestantId[] = [];
  for (const one of draft.contestants) {
    const isTied = one.ties.some((tie) => chosen.includes(tie.with));
    if (one.id !== draft.playerId && isAlive(one) && hasDeparted(one, draft.time) && !isTied) chosen.push(one.id);
    if (chosen.length === count) return chosen;
  }
  throw new Error(`Seed ${draft.seed}: too few people are left to be companions`);
}

/** Nobody is left but the player and their companions. */
export function outliveAllBut(draft: DraftState): DraftState {
  for (const { id } of draft.contestants.filter(isAlive)) {
    if (id === draft.playerId || areCompanions(draft, id, draft.playerId)) continue;
    separate(draft, id);
    kill(draft, id, 'killed');
  }
  return draft;
}
