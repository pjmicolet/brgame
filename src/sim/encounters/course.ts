import { isForPlayer, shareSpoils } from '../aftermath.ts';
import { moveItem } from '../blows.ts';
import { isAlive } from '../condition.ts';
import { isAsleep, npcOf, type Npc } from '../factors.ts';
import { carryOn, concludeFight, fightItOut, startFight, takeFightTurn } from '../fight.ts';
import { flightOf } from '../getaway.ts';
import { areCompanions, companionsInSight, record } from '../groups.ts';
import type { Ending, Turn } from '../moves.ts';
import { canSee } from '../noticing.ts';
import { confront, grudgeOf, haveHadItOut, noteFound, wantsToAsk, wantsWords } from '../revenge.ts';
import { fighterIn, foesOf, frontOf, haveJustFought, isIn, matesOf, muster, partyIn, sideOf } from '../sides.ts';
import { impress, kinAmong } from '../social.ts';
import type { Contestant, ContestantId, DraftState, EncounterEnd, Fight, GameEvent, Reason } from '../types.ts';
import { isAtBase, weighAttacking } from '../violence.ts';
import { noteLooks, wantsToWarn } from '../warnings.ts';
import { change, encounterIn, IN_FIGHT, isInteractive, playerIn, tell } from './basics.ts';
import { begin, considerPlayer, opening, speakUp } from './beginning.ts';
import { faceUpTo, pursuerBeside, seeThemRun } from './pursuit.ts';

/**
 * How an encounter runs its course: meeting someone, being attacked, the fight going on, and the end.
 * This is one file because it goes round: a meeting can turn into a fight, a fight ends the encounter,
 * and after that the player meets whoever else has turned up.
 */

// Meeting someone

/** The player and someone else have come close, and at least one of them has noticed the other. */
export function meetPlayer(draft: DraftState, otherId: ContestantId): GameEvent[] {
  const { playerId } = draft;
  const other = npcOf(draft, otherId);
  if (!other || areCompanions(draft, otherId, playerId)) return [];
  const seesPlayer = isAware(draft, otherId, playerId);
  const isSeen = isAware(draft, playerId, otherId);
  const isInPublic = isAtBase(draft, playerIn(draft).position);
  if (seesPlayer) {
    impress(draft, otherId, playerId);
    noteFound(draft, otherId, playerId);
  }
  if (draft.encounter) {
    if (isSeen && !isInPublic) draft.sightings = [...draft.sightings, otherId];
    return [];
  }
  const hasWords = seesPlayer && !isInPublic && wantsWords(draft, otherId);
  if (seesPlayer && !hasWords) {
    const attack = considerAttack(draft, otherId, !isSeen && !isWarned(draft, otherId));
    if (attack) return attack;
  }
  if (isInPublic) return [];
  if (hasWords) {
    confront(draft, otherId, playerId);
    return begin(draft, otherId, 'they-approached');
  }
  const isPlayerAsleep = isAsleep(playerIn(draft));
  if (seesPlayer && wantsToAsk(draft, otherId, playerId) && !isPlayerAsleep) {
    record(draft, otherId, 'approached', [playerId], [grudgeOf(npcOf(draft, otherId) as Npc)]);
    return begin(draft, otherId, 'they-approached');
  }
  if (isSeen) return begin(draft, otherId, seesPlayer ? 'both-noticed' : 'you-noticed');
  if (!isPlayerAsleep && wantsToWarn(draft, otherId)) return begin(draft, otherId, 'they-approached', true);
  return considerPlayer(draft, otherId);
}

const isAware = ({ meetings }: DraftState, id: ContestantId, of: ContestantId): boolean =>
  meetings.some(({ between, aware }) => between.includes(id) && between.includes(of) && aware.includes(id));

/** A companion who is awake has noticed someone, and speaks up when it comes to an attack. */
const isWarned = (draft: DraftState, of: ContestantId): boolean =>
  companionsInSight(draft, draft.playerId).some((one) => !isAsleep(one) && isAware(draft, one.id, of));

// Being attacked

/** Someone who knows that the player is there attacks them, or has no wish to. Null if not. */
export function considerAttack(draft: DraftState, id: ContestantId, isSurprise: boolean): GameEvent[] | null {
  // Nobody lays a hand on the company of their partner or family.
  if (kinAmong(draft, id, draft.playerId)) return null;
  const verdict = weighAttacking(draft, npcOf(draft, id) as Npc, playerIn(draft));
  return verdict.isYes ? attackPlayer(draft, id, isSurprise, verdict.reasons) : null;
}

export function attackPlayer(draft: DraftState, id: ContestantId, isSurprise: boolean, reasons: readonly Reason[]): GameEvent[] {
  record(draft, id, 'attacked', [draft.playerId], reasons);
  return standUp(draft, id, [id, draft.playerId], isSurprise);
}

/** An NPC attacks another. If the player is with one of them and near enough, they are part of it. */
export function fightBetween(draft: DraftState, attackerId: ContestantId, victimId: ContestantId, isSurprise: boolean): GameEvent[] {
  const { playerId } = draft;
  const [attackers, victims] = muster(draft, [attackerId, victimId]);
  const isAttacking = attackers.includes(playerId);
  const isPlayers = isInteractive(draft) && draft.encounter === null && (isAttacking || victims.includes(playerId));
  if (!isPlayers) return fightItOut(draft, attackerId, victimId, isSurprise);
  return standUp(draft, isAttacking ? victimId : attackerId, [attackerId, victimId], isSurprise);
}

/** The player is in a fight that someone else has started. */
function standUp(draft: DraftState, otherId: ContestantId, between: Fight['between'], isSurprise: boolean): GameEvent[] {
  const [attacker, victim] = between;
  const events = begin(draft, otherId, 'they-attacked');
  const fight = startFight(draft, attacker, victim, isSurprise);
  events.push(...opening(draft, otherId, fight, speakUp(draft, attacker)));
  const turn = isSurprise ? takeFightTurn(draft, fight, attacker, { type: 'attack' }, events) : { fight, ending: null };
  goOn(draft, turn, victim, events);
  return events;
}

// The fight going on, and its end

/** Let the others take their turns until it is the player's again, and then see to what comes next. Adds to `events`. */
export function goOn(draft: DraftState, turn: Turn, from: ContestantId, events: GameEvent[], facing?: ContestantId): void {
  const { playerId } = draft;
  const before = draft.encounter;
  const front = facing ?? before?.other;
  const { fight, ending } = carryOn(draft, turn, from, events);
  if (ending) {
    events.push(...finishFight(draft, fight, ending, front));
    return;
  }
  const other = front !== undefined && foesOf(fight, playerId).includes(front) ? front : frontOf(fight, playerId);
  // Someone's death may have ended the encounter as far as others are concerned.
  draft.encounter = { ...IN_FIGHT, ...before, other, stage: 'fight', fight };
}

/** The fight is over, for the player and for everyone else. */
function finishFight(draft: DraftState, fight: Fight, ending: Ending, facing: ContestantId | undefined): GameEvent[] {
  const { playerId } = draft;
  const isMine = ending.by === playerId;
  const hasFled = fight.melee ? !isIn(fight, playerId) : isMine && ending.end === 'flight';
  concludeFight(draft, fight, ending);
  draft.encounter = null;
  if (!isAlive(playerIn(draft))) return [];

  const foes = partyIn(fight, sideOf(fight, playerId) === 0 ? 1 : 0);
  // The last of them has died or run, rather than the player.
  const isLast = !hasFled && (ending.end === 'death' || ending.end === 'flight');
  const other = isLast || facing === undefined || !foes.includes(facing) ? lastOutOf(fight, foes) : facing;
  // They may be out of sight by now, but the encounter is only over once that has been told.
  draft.encounter = { ...IN_FIGHT, other, stage: 'fight', fight: null };
  const dead = fight.melee ? deadForPlayer(draft, fight, foes) : ending.end === 'death' ? [other] : [];
  if (isLast && dead.length > 0) return comeToSpoils(draft, fight, dead, foes, isMine);

  const inherited = dead.flatMap((id) => inherit(draft, id));
  if (isLast && ending.end === 'flight') return [...inherited, ...letRun(draft, other, 'they-fled')];
  return [...inherited, ...end(draft, hasFled ? 'fled' : ENDS[ending.end])];
}

const ENDS = { flight: 'they-fled', death: 'they-fled', truce: 'truce', 'broke-off': 'broke-off' } as const;

/** Whoever was in the fight longest. */
function lastOutOf(fight: Fight, foes: readonly ContestantId[]): ContestantId {
  const outAt = (id: ContestantId) => fighterIn(fight, id)?.out?.at ?? -1;
  const [last] = [...foes].sort((one, two) => outAt(two) - outAt(one)) as [ContestantId];
  return last;
}

/** Those who died in a melee and whose things are for the player. */
const deadForPlayer = (draft: DraftState, fight: Fight, foes: readonly ContestantId[]): ContestantId[] =>
  [...foes, ...partyIn(fight, sideOf(fight, draft.playerId))].filter(
    (id) => fighterIn(fight, id)?.out?.how === 'died' && isForPlayer(draft, fight, id),
  );

/** The player takes everything that a fallen companion carried. */
function inherit(draft: DraftState, from: ContestantId): GameEvent[] {
  const count = draft.contestants[from]?.items.length ?? 0;
  return Array.from({ length: count }, () => tell(draft, from, { type: 'took', item: moveItem(draft, from, draft.playerId, 0) }));
}

/** Someone has gone, and that is the end of it. But inside a large place, the player can still go after them. */
export function letRun(draft: DraftState, id: ContestantId, how: EncounterEnd): GameEvent[] {
  return flightOf(draft, id)?.pursuer === null ? seeThemRun(draft, id) : end(draft, how);
}

// What the dead have left

/** The player has won, and can take what the dead carried. */
function comeToSpoils(
  draft: DraftState,
  fight: Fight,
  dead: readonly ContestantId[],
  foes: readonly ContestantId[],
  isMine: boolean,
): GameEvent[] {
  const { other } = encounterIn(draft);
  const body = draft.contestants[other];
  const killed = isMine ? [tell(draft, other, { type: 'you-killed', weapon: body?.death?.weapon ?? null })] : [];
  change(draft, { stage: 'spoils' });
  if (fight.melee) {
    const helpers = matesOf(fight, draft.playerId).filter((id) => fighterIn(fight, id)?.hasHelped);
    const companions = dead.filter((id) => !foes.includes(id));
    change(draft, { spoils: { dead, next: 0, hasTaken: false, companions, helpers } });
  }
  return fight.melee || body?.items.length === 0 ? [...killed, ...leaveBody(draft)] : killed;
}

/** The player takes one thing from a body, and goes on if that was the last. */
export function takeFromBody(draft: DraftState, index: number): GameEvent[] {
  const { other, spoils } = encounterIn(draft);
  const took = tell(draft, other, { type: 'took', item: moveItem(draft, other, draft.playerId, index) });
  if (spoils) change(draft, { spoils: { ...spoils, hasTaken: true } });
  return draft.contestants[other]?.items.length ? [took] : [took, ...leaveBody(draft)];
}

/** On to the next of the dead who has anything, or else let companions take their share and go on. */
export function leaveBody(draft: DraftState): GameEvent[] {
  const { spoils } = encounterIn(draft);
  if (!spoils) return end(draft, 'killed');
  const next = spoils.dead.findIndex((id, i) => i >= spoils.next && (draft.contestants[id] as Contestant).items.length > 0);
  if (next >= 0) {
    change(draft, { other: spoils.dead[next] as ContestantId, spoils: { ...spoils, next: next + 1 } });
    return [];
  }
  const shares = shareSpoils(draft, spoils).map(({ by, took }) =>
    tell(draft, by, took ? { type: 'deed', by, deed: 'took', item: took } : { type: 'deed', by, deed: 'felt-cheated' }),
  );
  return [...shares, ...end(draft, 'killed')];
}

// The end of an encounter

/** It is over. A pursuer may come in now, or else the player meets those who have turned up meanwhile. */
export function end(draft: DraftState, how: EncounterEnd): GameEvent[] {
  const { other } = encounterIn(draft);
  draft.encounter = null;
  noteLooks(draft, other);
  haveHadItOut(draft, other);
  if (!draft.acquaintances.some(({ id }) => id === other)) {
    draft.acquaintances = [...draft.acquaintances, { id: other, isNamed: false }];
  }
  const events = [tell(draft, other, { type: 'encounter-over', how })];
  const waiting = draft.sightings.filter((id) => id !== other);
  draft.sightings = [];
  const pursuer = pursuerBeside(draft, other);
  if (pursuer !== null) {
    events.push(...faceUpTo(draft, pursuer));
    draft.sightings = waiting.filter((id) => id !== pursuer);
    return events;
  }
  // Someone on their way out does not stop for others.
  if (playerIn(draft).activity) return events;
  const next = waiting.filter((id) => isStillThere(draft, id, other));
  for (const id of next) events.push(...meetPlayer(draft, id));
  return events;
}

/** Whether the player still has to meet someone. Companions of the last one have been met along with them. */
function isStillThere(draft: DraftState, id: ContestantId, last: ContestantId): boolean {
  const player = playerIn(draft);
  const one = draft.contestants[id] as Contestant;
  return isAlive(one) && canSee(draft, player, one) && !areCompanions(draft, id, last) && !haveJustFought(draft, id, player.id);
}
