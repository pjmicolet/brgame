import { hoursToTicks } from '../clock.ts';
import { hasDeparted, isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { areCompanions, separate, updateMind } from '../groups.ts';
import { createItem } from '../items.ts';
import { because } from '../judge.ts';
import type { Rng } from '../rng.ts';
import { kill } from '../run.ts';
import { joinUp } from '../social/joining.ts';
import type { Contestant, ContestantId, DraftState } from '../types.ts';
import { arm, begin, bring, change, giveCharacter, playerIn, provide, type Persona } from './basics.ts';
import { standOutside } from './places.ts';

const HOURS_ASLEEP = 1;

/** Who travels with the player and with a stranger. */
export interface Company {
  player: readonly Persona[];
  stranger: readonly Persona[];
}

/** Put the player outdoors with a knife, beside companions who are fast asleep. */
export function campWithCompanions(draft: DraftState, rng: Rng, count: number): DraftState {
  const { playerId } = draft;
  const ids = findCompanions(draft, count);
  standOutside(draft, rng);
  const { position } = playerIn(draft);
  arm(draft, createItem('knife'));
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

/** Give the player and the stranger their companions, unhurt, armed and close by. False if there are not enough people who will do. */
export function accompany(
  draft: DraftState,
  strangerId: ContestantId,
  people: readonly ContestantId[],
  company: Company,
): boolean {
  const chosen = [draft.playerId, strangerId];
  for (const [leaderId, characters] of [[draft.playerId, company.player], [strangerId, company.stranger]] as const) {
    const ids: ContestantId[] = [];
    for (const character of characters) {
      const isFree = (id: ContestantId) =>
        !chosen.includes(id) && !draft.contestants[id]?.ties.some((tie) => chosen.includes(tie.with));
      const id = people.find(isFree);
      if (id === undefined) return false;
      chosen.push(id);
      ids.push(id);
      giveCharacter(draft, id, character);
      separate(draft, id);
      const { position } = draft.contestants[leaderId] as Contestant;
      bring(draft, id, position);
      change(draft, id, { health: (draft.contestants[id] as Contestant).maxHealth });
      provide(draft, id, 'bat', ({ kind }) => kind === 'weapon');
    }
    travelTogether(draft, leaderId, ids);
  }
  return true;
}

/** Make these people the companions of someone, as if they had been together for some time. */
function travelTogether(draft: DraftState, leaderId: ContestantId, ids: readonly ContestantId[]): void {
  const members = [leaderId, ...ids];
  for (const id of members) {
    const feelings = members.filter((one) => one !== id).map((toward) => ({ toward, ...CONFIG.scenarios.companionship }));
    updateMind(draft, id, (mind) => ({
      ...mind,
      feelings: [...mind.feelings.filter(({ toward }) => !members.includes(toward)), ...feelings],
    }));
  }
  if (ids.length > 0) joinUp(draft, [leaderId], ids, new Map(ids.map((id) => [id, [because('no-harm-in-it', leaderId)]])));
}
