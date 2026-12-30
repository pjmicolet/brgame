import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { isAsleep, npcOf, type Npc } from './factors.ts';
import { updateMind } from './groups.ts';
import { weighKilling } from './killers.ts';
import { distance } from './map.ts';
import { seesFromAfar } from './revenge/leads.ts';
import type { Contestant, ContestantId, DraftState, Position } from './types.ts';

/** How killers get to know where people are: by what they see and hear, like anyone. npc/hunting.ts does the searching. */

/** Draws for each person in sight whether the killer sees them. */
export function lookForPrey(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  if (!me?.isKiller) return;
  const isPrey = (one: Contestant) =>
    one.id !== id && isAlive(one) && hasDeparted(one, draft.time) && weighKilling(draft, me, one).isYes;
  const seen = draft.contestants.filter((one) => isPrey(one) && seesFromAfar(draft, id, one.id));
  const ease = (one: Contestant) => weighKilling(draft, me, one).score;
  const [easiest] = seen.sort((a, b) => ease(b) - ease(a));
  if (easiest) follow(draft, id, easiest.position);
}

/** Killers who are awake and near enough go to where a shot was fired. */
export function drawKillers(draft: DraftState, shooter: ContestantId): void {
  const { position } = draft.contestants[shooter] as Npc;
  for (const one of draft.contestants) {
    const hears = isAlive(one) && hasDeparted(one, draft.time) && !isAsleep(one);
    const isNear = distance(one.position, position) <= CONFIG.fighting.shotsHeard.range;
    if (one.isKiller && one.id !== shooter && hears && isNear) follow(draft, one.id, position);
  }
}

function follow(draft: DraftState, id: ContestantId, position: Position): void {
  const lead = { position, time: draft.time, from: null, isChecked: false };
  updateMind(draft, id, (mind) => ({ ...mind, route: '', ...(mind.prowl && { prowl: { ...mind.prowl, lead } }) }));
}
