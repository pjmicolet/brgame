import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { npcOf, type Npc } from '../factors.ts';
import { record } from '../groups.ts';
import { createItem } from '../items.ts';
import { because } from '../judge.ts';
import { undergo } from '../lives.ts';
import { pursueRevenge } from '../revenge/pursuing.ts';
import { takeStock } from '../revenge/taking-up.ts';
import { impress } from '../social/impressions.ts';
import type { Contestant, ContestantId, DraftState, Position, Ticks } from '../types.ts';
import { change, provide } from './basics.ts';

const RULES = CONFIG.scenarios.grudge;

/**
 * Have someone have been attacked a while ago, by the player if left out, and hurt badly before they
 * got away. They have recovered and set out since. False if they would not want revenge.
 */
export function holdGrudge(draft: DraftState, id: ContestantId, position: Position, culprit: ContestantId = draft.playerId): boolean {
  const { playerId, time } = draft;
  const then = time - hoursToTicks(RULES.hoursAgo);
  const later = takeOutAfter(draft, then);
  draft.time = then;
  attackAndLetGo(draft, culprit, id, position);
  draft.time = time;
  draft.history.push(...later.history);
  draft.contacts.push(...later.contacts);
  draft.fights.push(...later.fights);
  if (culprit === playerId && !draft.acquaintances.some((one) => one.id === id)) draft.acquaintances = [...draft.acquaintances, { id, isNamed: false }];
  const { goal, revenge } = (npcOf(draft, id) as Npc).mind;
  if (!revenge || goal.target !== culprit) return false;
  recoverAndSetOut(draft, id);
  return true;
}

type Records = Pick<DraftState, 'history' | 'contacts' | 'fights'>;

/** Remove what was recorded after that time, and return it. */
function takeOutAfter(draft: DraftState, time: Ticks): Records {
  const isLater = (one: { time: Ticks }) => one.time > time;
  const later = { history: draft.history.filter(isLater), contacts: draft.contacts.filter(isLater), fights: draft.fights.filter(isLater) };
  draft.history = draft.history.filter((one) => !isLater(one));
  draft.contacts = draft.contacts.filter((one) => !isLater(one));
  draft.fights = draft.fights.filter((one) => !isLater(one));
  return later;
}

function attackAndLetGo(draft: DraftState, culprit: ContestantId, id: ContestantId, position: Position): void {
  const { playerId, time } = draft;
  const between = [culprit, id] as const;
  const { maxHealth } = draft.contestants[id] as Contestant;
  change(draft, id, { health: maxHealth });
  impress(draft, id, culprit);
  draft.contacts.push({ between: [Math.min(culprit, id), Math.max(culprit, id)], noticedBy: [...between].sort((a, b) => a - b), position, time });
  record(draft, culprit, 'attacked', [id], culprit === playerId ? [] : [because('easy-target', id)]);
  undergo(draft, id, 'attacked', culprit);
  record(draft, id, 'fled', [culprit], [because('badly-hurt', culprit)]);
  const turns = 6;
  draft.fights.push({ between, position, time, isSurprise: false, turns, end: 'flight', by: id });
  const harm = [{ by: culprit, to: id, health: Math.ceil((maxHealth * RULES.harmPercent) / 100) }];
  takeStock(draft, { between, isSurprise: false, turns, inHand: [null, null], hasPleaded: [false, false], offer: null, harm });
}

function recoverAndSetOut(draft: DraftState, id: ContestantId): void {
  const { maxHealth } = draft.contestants[id] as Contestant;
  change(draft, id, { health: Math.ceil((maxHealth * CONFIG.revenge.fitPercent) / 100) });
  provide(draft, id, 'knife', ({ kind }) => kind === 'weapon');
  provide(draft, id, 'bread', ({ kind }) => kind === 'food');
  pursueRevenge(draft, id);
  // Someone with nothing but a fork would still be looking for something better.
  if ((npcOf(draft, id) as Npc).mind.revenge?.stage === 'arming') {
    change(draft, id, { items: [...(draft.contestants[id] as Contestant).items, createItem('knife')] });
    pursueRevenge(draft, id);
  }
}
