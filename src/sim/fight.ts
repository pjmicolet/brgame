import { interrupt } from './actions.ts';
import { concludeMelee, endFight, makePeace } from './aftermath.ts';
import { escapeOdds, firstBlowOf, handOver, someone, strike } from './blows.ts';
import { learnAlive } from './awareness.ts';
import { watchAttack } from './bystanders.ts';
import { CONFIG } from './config.ts';
import { compassTo } from './encounter-view.ts';
import { isAsleep, npcOf, type Npc } from './factors.ts';
import { answerFlight, flightOf, getAway } from './getaway.ts';
import { companionsOf, groupOf, record, tellPlayer } from './groups.ts';
import { isGun } from './items.ts';
import { undergo } from './lives.ts';
import { distance } from './map.ts';
import { gather, judgeAttack, takeMeleeTurn, takeNpcMeleeTurn, tellWitnesses } from './melee.ts';
import { moveAgainst, type Decision, type Ending, type Move, type Turn } from './moves.ts';
import { witnessKilling } from './revenge/witnessing.ts';
import { takeStock } from './revenge/taking-up.ts';
import { nextInt } from './rng.ts';
import { kill } from './run.ts';
import { addFailedRun, addHarm, foesOf, frontOf, isIn, opponentOf, partyIn, passTurn, sideOf } from './sides.ts';
import type { ContestantId, DraftState, Fight, GameEvent } from './types.ts';
import { bestWeapon, weighTruce } from './violence.ts';

/**
 * Fights, in which people take turns. The rules are the same for the player and for NPCs. What is
 * here is about two people. With companions on either side, melee.ts takes over.
 *
 * NPCs fight each other to the end at once, and the player's fights wait for their moves.
 */

const RULES = CONFIG.fighting;

type Side = 0 | 1;

function replaceAt<T>(pair: readonly [T, T], side: Side, value: T): readonly [T, T] {
  return side === 0 ? [value, pair[1]] : [pair[0], value];
}

/**
 * Stop everyone who takes part in whatever they were doing. That is the two of them, and any
 * companions who are near. Everyone who sees it will remember.
 */
export function startFight(draft: DraftState, attackerId: ContestantId, victimId: ContestantId, isSurprise: boolean, isRunDown = false): Fight {
  const melee = gather(draft, attackerId, victimId);
  const fighting = melee?.people.map(({ id }) => id) ?? [attackerId, victimId];
  for (const id of fighting) {
    draft.contestants[id] = interrupt(someone(draft, id), draft.time).contestant;
  }
  learnAlive(draft, victimId, attackerId);
  undergo(draft, victimId, 'attacked', attackerId);
  undergo(draft, attackerId, 'attacked-someone', victimId);
  tellWitnesses(draft, victimId, attackerId, 'attacked-companion');
  watchAttack(draft, victimId, attackerId, fighting);
  const fight: Fight = {
    between: [attackerId, victimId],
    isSurprise,
    ...(isRunDown && { isRunDown }),
    turns: 0,
    inHand: [bestWeapon(someone(draft, attackerId)), bestWeapon(someone(draft, victimId))],
    hasPleaded: [false, false],
    offer: null,
  };
  return melee ? judgeAttack(draft, { ...fight, melee }) : fight;
}

/** Take one turn. The move must be possible. */
export function takeFightTurn(
  draft: DraftState,
  before: Fight,
  by: ContestantId,
  move: Move,
  events: GameEvent[],
): Turn {
  if (before.melee) return takeMeleeTurn(draft, before, by, move, events);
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
      const blow = strike(draft, by, foe, fight.inHand[side], firstBlowOf(before));
      tell({ type: 'struck', ...blow, damage: foe === playerId ? blow.damage : null });
      const victim = someone(draft, foe);
      if (victim.health > blow.damage) {
        draft.contestants[foe] = { ...victim, health: victim.health - blow.damage };
        return after(null, addHarm(fight, by, foe, blow.damage));
      }
      witnessKilling(draft, foe, by, tellWitnesses(draft, foe, by, 'killed-companion'));
      events.push(...kill(draft, foe, 'killed', { by, weapon: blow.weapon }));
      return after({ end: 'death', by });
    }
    case 'use-weapon':
      tell({ type: 'changed-weapon', weapon: move.weapon });
      return after(null, { inHand: replaceAt(fight.inHand, side, move.weapon) });
    case 'flee': {
      if (nextInt(draft.rng, 100) < escapeOdds(before, someone(draft, by), someone(draft, foe))) {
        getAway(draft, by, foe, 'flee');
        return after({ end: 'flight', by });
      }
      tell({ type: 'flee-failed' });
      return after(null, addFailedRun(fight, by));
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
    default:
      // The rest are only possible with companions.
      return after(null);
  }
}

/** What an NPC does with their turn, and why if it is anything but fighting on. */
export const chooseMove = (draft: DraftState, fight: Fight, id: ContestantId): Decision =>
  moveAgainst(npcOf(draft, id) as Npc, someone(draft, opponentOf(fight, id)), fight, draft.time);

/** Let an NPC take their turn. */
export function takeNpcTurn(draft: DraftState, fight: Fight, id: ContestantId, events: GameEvent[]): Turn {
  if (fight.melee) return takeNpcMeleeTurn(draft, fight, id, events);
  const foe = opponentOf(fight, id);
  const { move, reasons } = chooseMove(draft, fight, id);
  if (move.type === 'talk' || move.type === 'give-food') record(draft, id, 'offered-peace', [foe], reasons);
  const turn = takeFightTurn(draft, fight, id, move, events);
  if (turn.ending?.end === 'flight') record(draft, id, 'fled', [foe], reasons);
  return turn;
}

/** Let NPCs take their turns, from someone on, until it is the player's or the fight is over. */
export function carryOn(draft: DraftState, { fight, ending }: Turn, from: ContestantId, events: GameEvent[]): Turn {
  const { playerId } = draft;
  let turn: Turn = { fight, ending };
  let id = from;
  while (!turn.ending) {
    if (isIn(turn.fight, id)) {
      if (id === playerId && !npcOf(draft, id)) break;
      turn = takeNpcTurn(draft, turn.fight, id, events);
    }
    const passed = passTurn(turn.fight, id);
    turn = { ...turn, fight: passed.fight };
    id = passed.next;
  }
  return turn;
}

/** What is left to do once a fight is over, whoever was in it. */
export function concludeFight(draft: DraftState, fight: Fight, ending: Ending): void {
  if (fight.melee) concludeMelee(draft, fight, ending);
  else concludeDuel(draft, fight, ending);
  takeStock(draft, fight);
  if (ending.end === 'flight') seeThemOff(draft, fight, ending);
  endFight(draft, fight, ending);
}

function seeThemOff(draft: DraftState, fight: Fight, ending: Ending): void {
  // One of those they ran from decides for all whether to go after them.
  const by = ownLeader(draft, fight, ending.by) ?? ending.by;
  const leader = groupOf(draft, frontOf(fight, by))?.leader;
  const answering = leader !== undefined && foesOf(fight, by).includes(leader) ? leader : frontOf(fight, by);
  answerFlight(draft, by, answering, sideOf(fight, answering) === 0);
}

/** Whoever leads someone, if they have run from this fight as well. They are the one to go after. */
function ownLeader(draft: DraftState, fight: Fight, id: ContestantId): ContestantId | undefined {
  const leader = groupOf(draft, id)?.leader;
  return partyIn(fight, sideOf(fight, id)).find((one) => one === leader && flightOf(draft, one)?.pursuer === null);
}

function concludeDuel(draft: DraftState, fight: Fight, ending: Ending): void {
  const { end, by } = ending;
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
  if (end === 'truce') makePeace(draft, by, foe);
  if (end === 'broke-off') for (const id of between) record(draft, id, 'broke-off', [opponentOf(fight, id)]);
}

/**
 * NPCs fight it out among themselves, with any companions who are near. The defender has seen it
 * coming and moves first, unless it is a surprise.
 */
export function fightItOut(draft: DraftState, attackerId: ContestantId, victimId: ContestantId, isSurprise: boolean, isRunDown = false): GameEvent[] {
  for (const one of [attackerId, victimId]) {
    tellPlayer(draft, one, 'fought', companionsOf(draft, one).map((companion) => companion.id));
  }
  const events: GameEvent[] = [];
  const start = startFight(draft, attackerId, victimId, isSurprise, isRunDown);
  const shotsBefore = shotsOf(draft, start);
  const opening: Turn = isSurprise
    ? takeFightTurn(draft, start, attackerId, { type: 'attack' }, events)
    : { fight: start, ending: null };
  const { fight, ending } = carryOn(draft, opening, victimId, events);
  const wasLoud = shotsOf(draft, fight) < shotsBefore;
  concludeFight(draft, fight, ending as Ending);
  return wasLoud ? [...events, ...hearShots(draft, attackerId)] : events;
}

const everyoneIn = (fight: Fight): ContestantId[] => [...partyIn(fight, 0), ...partyIn(fight, 1)];

const shotsOf = (draft: DraftState, fight: Fight): number =>
  everyoneIn(fight)
    .flatMap((id) => someone(draft, id).items)
    .reduce((sum, { type, shots }) => sum + (isGun(type) ? (shots ?? 0) : 0), 0);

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

