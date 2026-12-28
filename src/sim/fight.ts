import { interrupt } from './actions.ts';
import { slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { foodOf, isAsleep, npcOf, type Npc } from './factors.ts';
import { getAway } from './getaway.ts';
import { companionsInSight, record } from './groups.ts';
import { rethinkGoal, undergo } from './lives.ts';
import { distance } from './map.ts';
import { between, nextInt } from './rng.ts';
import { kill } from './run.ts';
import { bestWeapon, itemInHand, profileOf, weighSparing, weighStopping, weighTruce } from './violence.ts';
import { compassTo } from './encounter-view.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  EncounterAction,
  Fight,
  FightEnd,
  GameEvent,
  Item,
  ItemType,
  Reason,
  SocialKind,
} from './types.ts';

/**
 * Fights between two people, who take turns. The rules are the same for the player and for NPCs.
 * NPCs fight each other to the end at once, and the player's fights wait for their moves.
 */

const RULES = CONFIG.fighting;

export type Move = Extract<
  EncounterAction,
  { type: 'attack' | 'use-weapon' | 'talk' | 'give-food' | 'flee' | 'accept-truce' }
>;

export interface Ending {
  end: FightEnd;
  by: ContestantId;
}

/** A fight after a turn, and how it ended if it did. */
export interface Turn {
  fight: Fight;
  ending: Ending | null;
}

type Side = 0 | 1;
const sideOf = ({ between: [attacker] }: Fight, id: ContestantId): Side => (attacker === id ? 0 : 1);
export const opponentOf = ({ between: [a, b] }: Fight, id: ContestantId): ContestantId => (a === id ? b : a);

function replaceAt<T>(pair: readonly [T, T], side: Side, value: T): readonly [T, T] {
  return side === 0 ? [value, pair[1]] : [pair[0], value];
}

const limit = (value: number, { least, most }: { least: number; most: number }): number =>
  Math.min(most, Math.max(least, value));

const someone = (draft: DraftState, id: ContestantId): Contestant => draft.contestants[id] as Contestant;

/** Stop both of them in whatever they were doing. Everyone who sees it will remember. */
export function startFight(draft: DraftState, attackerId: ContestantId, victimId: ContestantId, isSurprise: boolean): Fight {
  for (const id of [attackerId, victimId]) {
    draft.contestants[id] = interrupt(someone(draft, id), draft.time).contestant;
  }
  undergo(draft, victimId, 'attacked', attackerId);
  tellWitnesses(draft, victimId, attackerId, 'attacked-companion');
  return {
    between: [attackerId, victimId],
    isSurprise,
    turns: 0,
    inHand: [bestWeapon(someone(draft, attackerId)), bestWeapon(someone(draft, victimId))],
    hasPleaded: [false, false],
    offer: null,
  };
}

/** Companions of a victim do not join in, but they do not forget. */
function tellWitnesses(draft: DraftState, victimId: ContestantId, by: ContestantId, kind: SocialKind): void {
  for (const witness of companionsInSight(draft, victimId)) {
    if (isAsleep(witness) || witness.id === by) continue;
    undergo(draft, witness.id, kind, by);
    if (kind === 'killed-companion') rethinkGoal(draft, witness.id, kind, by);
  }
}

/** Take one turn. The move must be possible. */
export function takeFightTurn(
  draft: DraftState,
  before: Fight,
  by: ContestantId,
  move: Move,
  events: GameEvent[],
): Turn {
  const side = sideOf(before, by);
  const foe = opponentOf(before, by);
  const { playerId } = draft;
  const isPlayers = before.between.includes(playerId);
  const tell = (told: object) => {
    if (!isPlayers) return;
    const otherId = by === playerId ? foe : by;
    events.push({ contestantId: playerId, otherId, by: by === playerId ? 'you' : 'them', ...told } as GameEvent);
  };
  const fight: Fight = { ...before, turns: before.turns + 1, offer: null };
  const after = (ending: Ending | null, changes: Partial<Fight> = {}): Turn => {
    const isOver = ending === null && fight.turns >= RULES.mostTurns;
    return { fight: { ...fight, ...changes }, ending: isOver ? { end: 'broke-off', by } : ending };
  };

  switch (move.type) {
    case 'attack': {
      const isOpening = before.turns === 0 && before.isSurprise;
      const blow = strike(draft, by, foe, fight.inHand[side], isOpening);
      tell({ type: 'struck', ...blow, damage: foe === playerId ? blow.damage : null });
      const victim = someone(draft, foe);
      if (victim.health > blow.damage) {
        draft.contestants[foe] = { ...victim, health: victim.health - blow.damage };
        return after(null);
      }
      tellWitnesses(draft, foe, by, 'killed-companion');
      events.push(...kill(draft, foe, 'killed', { by, weapon: blow.weapon }));
      return after({ end: 'death', by });
    }
    case 'use-weapon':
      tell({ type: 'changed-weapon', weapon: move.weapon });
      return after(null, { inHand: replaceAt(fight.inHand, side, move.weapon) });
    case 'flee': {
      const { percent, slowedPercent } = RULES.flee;
      const odds = percent + slowedPercent * (slowdown(someone(draft, foe)) - slowdown(someone(draft, by)));
      if (nextInt(draft.rng, 100) < limit(odds, RULES.flee)) {
        getAway(draft, by, foe, 'flee');
        return after({ end: 'flight', by });
      }
      tell({ type: 'flee-failed' });
      return after(null);
    }
    case 'talk':
    case 'give-food': {
      const withFood = move.type === 'give-food';
      const hasPleaded = replaceAt(fight.hasPleaded, side, true);
      tell({ type: 'truce-offered', withFood });
      const other = npcOf(draft, foe);
      if (!other) return after(null, { hasPleaded, offer: withFood ? 'food' : 'words' });
      const verdict = weighTruce(other, someone(draft, by), fight, withFood, draft.time);
      if (!verdict.isYes) {
        if (isPlayers) events.push({ type: 'truce-refused', contestantId: playerId, otherId: foe });
        return after(null, { hasPleaded });
      }
      record(draft, foe, 'made-peace', [by], verdict.reasons);
      if (withFood) handOver(draft, by, foe);
      return after({ end: 'truce', by }, { hasPleaded });
    }
    case 'accept-truce':
      if (before.offer === 'food') handOver(draft, foe, by);
      return after({ end: 'truce', by: foe });
  }
}

interface Blow {
  weapon: ItemType | null;
  result: 'missed' | 'light' | 'solid' | 'heavy';
  damage: number;
  isEmpty: boolean;
}

/** Work out a blow, using up a shot if it was one. Taking off the damage is left to the caller. */
function strike(draft: DraftState, by: ContestantId, foe: ContestantId, weapon: ItemType | null, isSurprise: boolean): Blow {
  const me = someone(draft, by);
  const victim = someone(draft, foe);
  const { hit, damage } = profileOf(me.items, weapon);
  const item = itemInHand(me.items, weapon);
  const isShot = item?.shots !== undefined && item.shots > 0;
  if (item && isShot) {
    const fired = { ...item, shots: (item.shots ?? 0) - 1 };
    draft.contestants[by] = { ...me, items: me.items.map((one) => (one === item ? fired : one)) };
  }
  const isEmpty = isShot && item.shots === 1;

  const { hitPerSkill, slowedHit, surpriseHit, hitOdds, spreadPercent, damagePercentPerSkill, slowedDamagePercent } = RULES;
  const weakness = slowdown(me);
  const odds =
    hit + hitPerSkill * (me.stats.fighting - victim.stats.fighting) - slowedHit * weakness + (isSurprise ? surpriseHit : 0);
  if (nextInt(draft.rng, 100) >= limit(odds, hitOdds)) return { weapon, result: 'missed', damage: 0, isEmpty };

  const skill = 100 + damagePercentPerSkill * (me.stats.fighting - 5) - slowedDamagePercent * weakness;
  const luck = between(draft.rng, 100 - spreadPercent, 100 + spreadPercent);
  const most = Math.floor((victim.maxHealth * RULES.mostDamagePercent) / 100);
  const dealt = Math.min(most, Math.max(1, Math.round((damage * skill * luck) / 10_000)));
  const share = (100 * dealt) / victim.maxHealth;
  const result = share >= RULES.heavyFromPercent ? 'heavy' : share >= RULES.solidFromPercent ? 'solid' : 'light';
  return { weapon, result, damage: dealt, isEmpty };
}

/** What an NPC does with their turn, and why if it is anything but fighting on. */
export function chooseMove(draft: DraftState, fight: Fight, id: ContestantId): { move: Move; reasons: readonly Reason[] } {
  const me = npcOf(draft, id) as Npc;
  const side = sideOf(fight, id);
  const other = someone(draft, opponentOf(fight, id));
  const mayAsk = !fight.hasPleaded[side];

  const stopping = weighStopping(me, other, fight, draft.time);
  if (stopping.isYes) {
    const { percent, perConversation, food, giveFoodBelowPercent } = CONFIG.violence.plea;
    const { flee } = RULES;
    const canGive = foodOf(me) > 0 && me.health * 100 < me.maxHealth * giveFoodBelowPercent;
    const hope = percent + perConversation * me.stats.conversation + (canGive ? food : 0);
    const escape = limit(flee.percent + flee.slowedPercent * (slowdown(other) - slowdown(me)), flee);
    const type = !mayAsk || escape >= hope ? 'flee' : canGive ? 'give-food' : 'talk';
    return { move: { type }, reasons: stopping.reasons };
  }
  const sparing = weighSparing(me, other);
  if (mayAsk && sparing.isYes) return { move: { type: 'talk' }, reasons: sparing.reasons };
  const best = bestWeapon(me);
  const isSpent = itemInHand(me.items, fight.inHand[side])?.shots === 0;
  if (isSpent && best !== fight.inHand[side]) return { move: { type: 'use-weapon', weapon: best }, reasons: [] };
  return { move: { type: 'attack' }, reasons: [] };
}

/** Let an NPC take their turn. */
export function takeNpcTurn(draft: DraftState, fight: Fight, id: ContestantId, events: GameEvent[]): Turn {
  const foe = opponentOf(fight, id);
  const { move, reasons } = chooseMove(draft, fight, id);
  if (move.type === 'talk' || move.type === 'give-food') record(draft, id, 'offered-peace', [foe], reasons);
  const turn = takeFightTurn(draft, fight, id, move, events);
  if (turn.ending?.end === 'flight') record(draft, id, 'fled', [foe], reasons);
  return turn;
}

/** What is left to do once a fight is over, whoever was in it. */
export function concludeFight(draft: DraftState, fight: Fight, { end, by }: Ending): void {
  const foe = opponentOf(fight, by);
  const { between, isSurprise, turns } = fight;
  const { position } = someone(draft, by);
  draft.fights.push({ between, position, time: draft.time, isSurprise, turns, end, by });
  if (end === 'death') {
    const { weapon } = someone(draft, foe).death ?? {};
    undergo(draft, by, 'death', foe);
    record(draft, by, 'killed', [foe], [], weapon ? { item: weapon } : {});
    if (npcOf(draft, by)) takeEverything(draft, by, foe);
  }
  if (end === 'truce') {
    undergo(draft, by, 'made-peace', foe);
    undergo(draft, foe, 'made-peace', by);
  }
  if (end === 'broke-off') for (const id of between) record(draft, id, 'broke-off', [opponentOf(fight, id)]);
}

/** Two NPCs fight it out. The defender has seen it coming and moves first, unless it is a surprise. */
export function fightItOut(draft: DraftState, attackerId: ContestantId, victimId: ContestantId, isSurprise: boolean): GameEvent[] {
  const events: GameEvent[] = [];
  let fight = startFight(draft, attackerId, victimId, isSurprise);
  const shotsBefore = shotsOf(draft, fight);
  let turn: Turn = isSurprise
    ? takeFightTurn(draft, fight, attackerId, { type: 'attack' }, events)
    : { fight, ending: null };
  let id = victimId;
  while (!turn.ending) {
    turn = takeNpcTurn(draft, turn.fight, id, events);
    id = opponentOf(fight, id);
  }
  ({ fight } = turn);
  const wasLoud = shotsOf(draft, fight) < shotsBefore;
  concludeFight(draft, fight, turn.ending);
  return wasLoud ? [...events, ...hearShots(draft, attackerId)] : events;
}

const shotsOf = (draft: DraftState, { between }: Fight): number =>
  between
    .flatMap((id) => someone(draft, id).items)
    .reduce((sum, { type, shots }) => sum + (type === 'gun' ? (shots ?? 0) : 0), 0);

/** Guns are heard from far away, though not by those who sleep. */
function hearShots(draft: DraftState, shooterId: ContestantId): GameEvent[] {
  const player = someone(draft, draft.playerId);
  const { position } = someone(draft, shooterId);
  const away = distance(player.position, position);
  const { range, near } = RULES.shotsHeard;
  const isOut = player.health > 0 && player.departsAt <= draft.time;
  if (!isOut || isAsleep(player) || away > range) return [];
  const direction = compassTo(player.position, position);
  return [{ type: 'heard-shots', contestantId: player.id, direction, isNear: away <= near }];
}

function takeEverything(draft: DraftState, id: ContestantId, from: ContestantId): void {
  const { items } = someone(draft, from);
  draft.contestants[from] = { ...someone(draft, from), items: [] };
  draft.contestants[id] = { ...someone(draft, id), items: [...someone(draft, id).items, ...items] };
}

/** Move one item of food from one person to another. */
export function handOver(draft: DraftState, from: ContestantId, to: ContestantId): Item {
  const { items } = someone(draft, from);
  const food = items.findIndex(({ kind }) => kind === 'food');
  return moveItem(draft, from, to, food);
}

export function moveItem(draft: DraftState, from: ContestantId, to: ContestantId, index: number): Item {
  const giver = someone(draft, from);
  const taker = someone(draft, to);
  const item = giver.items[index] as Item;
  draft.contestants[from] = { ...giver, items: giver.items.filter((_, i) => i !== index) };
  draft.contestants[to] = { ...taker, items: [...taker.items, item] };
  return item;
}
