import { type Npc, npcOf } from '../factors.ts';
import { companionsInSight, companionsOf, groupOf, record, separate, spotsRemembered, tellPlayer } from '../groups.ts';
import { reflect } from '../lives.ts';
import { distance } from '../map.ts';
import { lookForPrey } from '../prowling.ts';
import { pursueRevenge } from '../revenge/pursuing.ts';
import { noticeBeingLeft } from '../sleeping-companions.ts';
import { noticeLosses } from '../suspicion.ts';
import type { ContestantId, DraftState, Mind } from '../types.ts';
import { lookOutForPlayer } from '../warnings.ts';
import { askForFood, missFood } from './food.ts';
import { carryOutPlan, thinkAgain } from './leaving.ts';

/** What an NPC does about other people when they are free, before choosing their next action. */
export function considerOthers(draft: DraftState, id: ContestantId): void {
  if (!npcOf(draft, id)) return;
  noticeLosses(draft, id);
  noticeBeingLeft(draft, id);
  reflect(draft, id);
  missFood(draft, id);
  pursueRevenge(draft, id);
  lookForPrey(draft, id);
  lookOutForPlayer(draft, id);
  if (!groupOf(draft, id)) return;
  if (hasLostThem(draft, id)) {
    const ids = companionsOf(draft, id).map((other) => other.id);
    tellPlayer(draft, id, 'lost', ids);
    record(draft, id, 'lost', ids);
    separate(draft, id);
    return;
  }
  if (carryOutPlan(draft, id)) return;
  tellEachOther(draft, id);
  askForFood(draft, id);
  thinkAgain(draft, id);
}

/** Companions pass on where there is something to find, and where there is nothing left. */
function tellEachOther(draft: DraftState, id: ContestantId): void {
  const inSight = companionsInSight(draft, id);
  for (const { id: otherId } of inSight) {
    const me = draft.contestants[id] as Npc;
    const other = npcOf(draft, otherId);
    if (!other) continue;
    const discovered = union(me.discovered, other.discovered);
    const finishedSites = union(me.mind.finishedSites, other.mind.finishedSites);
    const isNew = (spot: Mind['foraged'][number]) =>
      !me.mind.foraged.some(({ position }) => distance(position, spot.position) === 0);
    const news = other.mind.foraged.filter(isNew);
    // Their own spots come last, and so are the last to be forgotten.
    const foraged = news.length
      ? [...news, ...me.mind.foraged].slice(-spotsRemembered(inSight.length))
      : me.mind.foraged;
    draft.contestants[id] = { ...me, discovered, mind: { ...me.mind, finishedSites, foraged } };
  }
}

const union = (mine: readonly number[], theirs: readonly number[]): readonly number[] =>
  theirs.every((id) => mine.includes(id)) ? mine : [...new Set([...mine, ...theirs])];

/** Nobody is in sight, and going back to where they were last seen has not helped. */
function hasLostThem(draft: DraftState, id: ContestantId): boolean {
  const { mind } = draft.contestants[id] as Npc;
  if (companionsInSight(draft, id).length > 0) return false;
  return mind.companionSeenAt === null && mind.route === '';
}
