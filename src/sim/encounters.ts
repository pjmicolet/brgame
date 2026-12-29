import { interrupt } from './actions.ts';
import { askToJoin, effectOf, insist, lineFor, moveFeelings, newTalk, nodeOf, rememberTalk, treeOf, weighEnough, weighLettingGo } from './conversation.ts';
import { INTRODUCTIONS, PRESENTATIONS, unwillingFor, WILL_NOT_TALK } from './dialogue/remarks.ts';
import { accusationOf, bestFit, calledBy, detailsOf, factsOf, fill, insistenceWith, knowledgeOf, preyOf, word, type Whereabouts } from './facts.ts';
import { hoursToTicks } from './clock.ts';
import { isAlive, isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { appearanceOf, roomAhead } from './encounter-view.ts';
import { handOver, moveItem } from './blows.ts';
import { isForPlayer, shareSpoils } from './aftermath.ts';
import { foodOf, isAsleep, npcOf, type Npc } from './factors.ts';
import { carryOn, concludeFight, fightItOut, startFight, takeFightTurn } from './fight.ts';
import { actOnGoal, pointTo } from './goals.ts';
import {
  answerFlight,
  dropFlight,
  enterRoom,
  flightOf,
  getAway,
  giveChase,
  isRunning,
  matesWith,
  startActivity,
  stopChase,
  takeMatesAlong,
} from './getaway.ts';
import { areCompanions, companionsInSight, partyOf, record } from './groups.ts';
import { because } from './judge.ts';
import { isVisibleTo } from './knowledge.ts';
import { undergo } from './lives.ts';
import { deed } from './melee.ts';
import type { Ending, Move, Turn } from './moves.ts';
import { canSee, notices, type Showing } from './noticing.ts';
import { fighterIn, foesOf, frontOf, haveJustFought, isIn, matesOf, muster, partyIn, passTurn, sideOf } from './sides.ts';
import { doorsFrom } from './places.ts';
import {
  accuse,
  answerHunter,
  askPlayer,
  confront,
  goOnHunting,
  grudgeOf,
  haveHadItOut,
  makePeace,
  noteFound,
  wantsToAsk,
  wantsWords,
} from './revenge.ts';
import { impress, keepAway, kinAmong, leave, weighJoining, weighSharing } from './social.ts';
import { weighAnswering, weighTalking } from './talking.ts';
import { goalToAskAbout } from './player-goals.ts';
import { deriveRng, nextInt, RNG_STREAM } from './rng.ts';
import type { Join, Line, Says } from './dialogue/types.ts';
import { bestWeapon, isAtBase, itemInHand, weighAttacking } from './violence.ts';
import { admit, giveWarning, noteLooks, testimonyOf, wantsToWarn, warningFrom } from './warnings.ts';
import type {
  Contestant,
  ContestantId,
  ConversationEvent,
  DraftState,
  Encounter,
  EncounterAction,
  EncounterEnd,
  EncounterEvent,
  EncounterStart,
  Feeling,
  Fight,
  GameEvent,
  GameState,
  Item,
  PlayerGoal,
  Question,
  Reason,
  Talk,
  TalkOutcome,
  Testimony,
} from './types.ts';

export { weighAnswering, weighTalking };

/**
 * Encounters of the player. NPCs settle things among themselves at once, in social.ts, but the
 * player has to be asked. Until they have answered, the encounter waits in the state.
 */

const RULES = CONFIG.encounters;

/** Whether there is someone at the controls. */
export const isInteractive = ({ contestants, playerId }: GameState): boolean =>
  contestants[playerId]?.mind === null;

const playerIn = (draft: DraftState): Contestant => draft.contestants[draft.playerId] as Contestant;

type Told<T = EncounterEvent | ConversationEvent> = T extends EncounterEvent | ConversationEvent ? Omit<T, 'otherId'> : never;

/** Wrap what happened between the player and someone as an event. */
const tell = ({ playerId }: DraftState, otherId: ContestantId, told: Told): GameEvent =>
  ({ contestantId: playerId, otherId, ...told }) as GameEvent;

/** The player and someone else have come close, and at least one of them has noticed the other. */
export function meetPlayer(draft: DraftState, otherId: ContestantId): GameEvent[] {
  const { playerId } = draft;
  const other = npcOf(draft, otherId);
  if (!other || areCompanions(draft, otherId, playerId)) return [];
  const seesPlayer = isAware(draft, otherId, playerId);
  const isSeen = isAware(draft, playerId, otherId);
  if (seesPlayer) {
    impress(draft, otherId, playerId);
    noteFound(draft, otherId, playerId);
  }
  if (draft.encounter) {
    if (isSeen && !isAtBase(draft, playerIn(draft).position)) draft.sightings = [...draft.sightings, otherId];
    return [];
  }
  const isInPublic = isAtBase(draft, playerIn(draft).position);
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
  if (seesPlayer && wantsToAsk(draft, otherId, playerId) && !isAsleep(playerIn(draft))) {
    record(draft, otherId, 'approached', [playerId], [grudgeOf(npcOf(draft, otherId) as Npc)]);
    return begin(draft, otherId, 'they-approached');
  }
  if (isSeen) return begin(draft, otherId, seesPlayer ? 'both-noticed' : 'you-noticed');
  if (!isAsleep(playerIn(draft)) && wantsToWarn(draft, otherId)) return begin(draft, otherId, 'they-approached', true);
  return considerPlayer(draft, otherId);
}

const isAware = ({ meetings }: DraftState, id: ContestantId, of: ContestantId): boolean =>
  meetings.some(({ between, aware }) => between.includes(id) && between.includes(of) && aware.includes(id));

/** A companion who is awake has noticed someone, and speaks up when it comes to an attack. */
const isWarned = (draft: DraftState, of: ContestantId): boolean =>
  companionsInSight(draft, draft.playerId).some((one) => !isAsleep(one) && isAware(draft, one.id, of));

/** Someone who knows that the player is there attacks them, or has no wish to. Null if not. */
function considerAttack(draft: DraftState, id: ContestantId, isSurprise: boolean): GameEvent[] | null {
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

/** What there is to tell at the start of a fight. */
function opening(draft: DraftState, otherId: ContestantId, fight: Fight, words: { text?: string } = {}): GameEvent[] {
  const { playerId } = draft;
  const { between: [attacker], isSurprise } = fight;
  const by = sideOf(fight, playerId) === 0 ? 'you' : 'them';
  const objecting = [playerId, ...matesOf(fight, playerId)].filter((id) => fighterIn(fight, id)?.isAgainst);
  return [
    tell(draft, otherId, { type: 'fight-started', by, isSurprise, ...words, ...(fight.melee && { between: fight.between }) }),
    ...objecting.map((id) => deed(draft, fight, id, { deed: 'objects', target: attacker })),
  ];
}

/** Someone who is after the player says so to their face, if they have not only just done so. */
function speakUp(draft: DraftState, id: ContestantId): { text?: string } {
  if (!accuse(draft, id)) return {};
  const said = detailsOf(draft, id);
  draft.accusations = draft.accusations.map((one, i, all) => (i === all.length - 1 ? { ...one, said } : one));
  noteLooks(draft, id);
  const text = accusationOf(draft, id);
  return text === null ? {} : { text };
}

/** The same for the start of an encounter, when they do not attack. Those who are still too weak keep quiet. */
function greet(draft: DraftState, id: ContestantId): { text?: string; warning?: number } {
  const isReady = npcOf(draft, id)?.mind.revenge?.stage !== 'recovering';
  const words = isReady ? speakUp(draft, id) : {};
  return words.text === undefined ? callOut(draft, id) : words;
}

/** Someone warns the player as they meet, without being asked. The player can talk to them after that, or go. */
function callOut(draft: DraftState, id: ContestantId): { text?: string; warning?: number } {
  const wish = wantsToWarn(draft, id);
  if (!wish) return {};
  const { warning } = giveWarning(draft, id, wish.inquiry);
  record(draft, id, 'warned', [draft.playerId], wish.reasons);
  change(draft, { called: warning, cameToTalk: true });
  return { warning, text: calledBy(draft, id, warning) };
}

/** Someone has noticed the player, who has no idea. They may come over, or keep to themselves. */
function considerPlayer(draft: DraftState, id: ContestantId): GameEvent[] {
  const me = npcOf(draft, id) as Npc;
  const player = playerIn(draft);
  if (isAsleep(player)) return [];
  const needsFood = isBegging(me, draft);
  const wish = weighJoining(me, [player], draft.time);
  if (!wish.isYes && !needsFood) {
    keepAway(draft, id, player.id, wish.reasons);
    return [];
  }
  const need = { type: 'need', need: 'no-food' } as const;
  record(draft, id, 'approached', [player.id], needsFood ? [need] : wish.reasons);
  return begin(draft, id, 'they-approached');
}

const isBegging = (me: Npc, { time }: GameState): boolean => foodOf(me) === 0 && isStarving(me, time);

/** Put someone in front of the player, who has to stop what they are doing. */
function begin(draft: DraftState, otherId: ContestantId, how: EncounterStart, isUnseen = false): GameEvent[] {
  const events: GameEvent[] = [];
  const player = playerIn(draft);
  if (player.activity) {
    const { contestant, ...gain } = interrupt(player, draft.time);
    draft.contestants[player.id] = contestant;
    events.push({ type: 'interrupted', contestantId: player.id, action: player.activity.action.type, ...gain });
  }
  const cameToTalk = how === 'they-approached';
  draft.encounter = { other: otherId, stage: 'spotted', isWatched: false, cameToTalk, asked: [], fight: null };
  if (how !== 'you-noticed') face(draft);
  const other = npcOf(draft, otherId) as Npc;
  const asksForFood = cameToTalk && isBegging(other, draft);
  const isQuiet = how === 'you-noticed' || how === 'they-attacked' || how === 'you-caught-up';
  return [...events, tell(draft, otherId, { type: 'encounter', how, asksForFood, ...(isQuiet ? {} : greet(draft, otherId)), ...(isUnseen && { isUnseen }) })];
}

const change = (draft: DraftState, changes: Partial<Encounter>): void => {
  draft.encounter = { ...(draft.encounter as Encounter), ...changes };
};

/** From here on both of them know of each other, and the other one has stopped as well. */
function face(draft: DraftState): void {
  const { other } = draft.encounter as Encounter;
  const { playerId } = draft;
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(playerId) && meeting.between.includes(other)
      ? { ...meeting, aware: meeting.between }
      : meeting,
  );
  impress(draft, other, playerId);
  draft.contestants[other] = interrupt(draft.contestants[other] as Contestant, draft.time).contestant;
  change(draft, { stage: 'face-off' });
}

export function end(draft: DraftState, how: EncounterEnd): GameEvent[] {
  const { other } = draft.encounter as Encounter;
  draft.encounter = null;
  noteLooks(draft, other);
  haveHadItOut(draft, other);
  if (!draft.acquaintances.some(({ id }) => id === other)) {
    draft.acquaintances = [...draft.acquaintances, { id: other, isNamed: false }];
  }
  const events = [tell(draft, other, { type: 'encounter-over', how })];
  const waiting = draft.sightings;
  draft.sightings = [];
  const pursuer = pursuerBeside(draft, other);
  if (pursuer !== null) {
    events.push(...faceUpTo(draft, pursuer));
    draft.sightings = waiting.filter((id) => id !== other && id !== pursuer);
    return events;
  }
  // Someone on their way out does not stop for others, and companions have been met along with them.
  if (playerIn(draft).activity) return events;
  const next = waiting.filter((id) => {
    const one = draft.contestants[id] as Contestant;
    return id !== other && isAlive(one) && canSee(draft, playerIn(draft), one) && !areCompanions(draft, id, other) && !haveJustFought(draft, id, playerIn(draft).id);
  });
  for (const id of next) events.push(...meetPlayer(draft, id));
  return events;
}

/** Whoever is still after the player, if they are in the room by now or come in at this moment. Null if the player is running again. */
function pursuerBeside(draft: DraftState, other: ContestantId): ContestantId | null {
  const { playerId } = draft;
  const player = playerIn(draft);
  const id = flightOf(draft, playerId)?.pursuer ?? null;
  if (id === null || !isAlive(player) || isRunning(player)) return null;
  const one = draft.contestants[id] as Contestant;
  if (!isAlive(one) || one.activity?.action.type !== 'chase' || id === other || haveJustFought(draft, id, playerId)) {
    // They were part of it themselves, or have something else on their mind.
    if (isAlive(one)) record(draft, id, 'stopped-chasing', [playerId], [because('someone-else-there', other)]);
    stopChase(draft, playerId);
    dropFlight(draft, playerId);
    return null;
  }
  return canSee(draft, player, one) || one.activity.endsAt <= draft.time ? id : null;
}

/**
 * Someone who was after the player has had to wait for this. The player has seen them, so there is no
 * catching them unawares, nor any getting away for nothing. The chase is over, so it happens only once.
 */
function faceUpTo(draft: DraftState, id: ContestantId): GameEvent[] {
  const { playerId } = draft;
  const room = playerIn(draft).location?.room as number;
  for (const mate of matesWith(draft, id)) enterRoom(draft, mate.id, room);
  enterRoom(draft, id, room);
  dropFlight(draft, playerId);
  record(draft, id, 'caught-up', [playerId]);
  const events = begin(draft, id, 'both-noticed');
  noteFound(draft, id, playerId);
  return events;
}

/** Let the player do something about whoever is there. It must be one of the choices. */
export function respond(draft: DraftState, action: EncounterAction): GameEvent[] {
  const { other: otherId, asked } = draft.encounter as Encounter;
  const { playerId } = draft;
  if (draft.encounter?.stage === 'fight') return fightOn(draft, action as Move);
  switch (action.type) {
    case 'watch':
      startActivity(draft, playerId, action);
      return [];
    case 'hide':
      if (isFoundOut(draft, 'hiding')) return discovered(draft);
      startActivity(draft, playerId, action);
      return end(draft, 'hidden');
    case 'slip-away':
      if (isFoundOut(draft, 'slippingAway')) return discovered(draft);
      getAway(draft, playerId, otherId, 'slip-away', action.room);
      takeMatesAlong(draft, playerId);
      return end(draft, 'slipped-away');
    case 'approach':
      return comeFaceToFace(draft, 'you-approached');
    case 'attack':
      return attack(draft);
    case 'flee':
      goOnHunting(draft, otherId);
      getAway(draft, playerId, otherId, 'flee', action.room);
      takeMatesAlong(draft, playerId);
      answerFlight(draft, playerId, otherId, false);
      return end(draft, 'left');
    case 'chase':
      giveChase(draft, playerId, otherId);
      return [];
    case 'let-go': {
      const isChasing = flightOf(draft, otherId)?.pursuer === playerId;
      record(draft, playerId, isChasing ? 'stopped-chasing' : 'let-go', [otherId]);
      if (isChasing) stopChase(draft, otherId);
      return end(draft, 'let-go');
    }
    case 'talk':
      return startTalking(draft);
    case 'ask-name':
    case 'ask-seen':
    case 'ask-food':
      change(draft, { asked: [...asked, action.type] });
      return [tell(draft, otherId, answer(draft, npcOf(draft, otherId) as Npc, action.type))];
    case 'give-food':
      return [giveFood(draft, otherId)];
    case 'take': {
      const item = moveItem(draft, otherId, playerId, action.item);
      const took = tell(draft, otherId, { type: 'took', item });
      const { spoils } = draft.encounter as Encounter;
      if (spoils) change(draft, { spoils: { ...spoils, hasTaken: true } });
      return draft.contestants[otherId]?.items.length ? [took] : [took, ...leaveBody(draft)];
    }
    case 'walk-away':
      if (draft.encounter?.talk?.tree === 'hunter') return turnAway(draft);
      if (draft.encounter?.talk?.said.length) return finishTalk(draft, draft.encounter.talk.tree === 'companion' ? 'stays' : 'parted');
      return draft.encounter?.stage === 'spoils' ? leaveBody(draft) : end(draft, 'parted');
    default:
      // The rest are only choices in a fight.
      return [];
  }
}

function isFoundOut(draft: DraftState, seen: Showing): boolean {
  const player = playerIn(draft);
  // In a large place there is a door to go through, rather than a small room to cross.
  const isByDoor = seen === 'slippingAway' && doorsFrom(draft, player) !== null;
  const openness = isByDoor ? CONFIG.hospital.slipAwayOpenPercent : undefined;
  return notices(draft, npcOf(draft, (draft.encounter as Encounter).other) as Npc, player, seen, openness);
}

/** The other person has noticed the player after all. */
const discovered = (draft: DraftState): GameEvent[] => comeFaceToFace(draft, 'they-noticed-you');

/** They know of the player from now on, and may not like it. */
function comeFaceToFace(draft: DraftState, how: EncounterStart): GameEvent[] {
  const { other } = draft.encounter as Encounter;
  face(draft);
  if (wantsWords(draft, other)) {
    confront(draft, other, draft.playerId);
    change(draft, { cameToTalk: true });
  } else {
    const attack = considerAttack(draft, other, false);
    if (attack) return [tell(draft, other, { type: 'encounter', how, asksForFood: false }), ...attack];
  }
  return [tell(draft, other, { type: 'encounter', how, asksForFood: false, ...greet(draft, other) })];
}

/** The player attacks. If the other did not see it coming, the first blow lands before they can act. */
function attack(draft: DraftState): GameEvent[] {
  const { other, stage } = draft.encounter as Encounter;
  const { playerId } = draft;
  const isSurprise = stage === 'spotted';
  if (isSurprise) face(draft);
  record(draft, playerId, 'attacked', [other]);
  const fight = startFight(draft, playerId, other, isSurprise);
  change(draft, { stage: 'fight', fight });
  const events = opening(draft, other, fight);
  if (!isSurprise) {
    goOn(draft, { fight, ending: null }, other, events);
    const now = draft.encounter?.fight;
    // If the one they were after is out of it already, the player has to choose again.
    if (!now || !isIn(now, other)) return events;
  }
  return [...events, ...fightOn(draft, { type: 'attack' })];
}

/** The player takes their turn in a fight, and the others answer. */
function fightOn(draft: DraftState, move: Move): GameEvent[] {
  const events: GameEvent[] = [];
  const { playerId } = draft;
  const encounter = draft.encounter as Encounter & { fight: Fight };
  const { other } = encounter;
  // Without a target, the player means whoever they are facing.
  const target = 'target' in move && move.target !== undefined ? move.target : other;
  const aimed = move.type === 'attack' || move.type === 'give-food' ? { ...move, target } : move;
  if (target !== other) change(draft, { other: target });
  const isOpening = encounter.fight.turns === 0 && encounter.fight.isSurprise;
  const turn = takeFightTurn(draft, encounter.fight, playerId, aimed, events);
  const { fight, next } = passTurn(turn.fight, playerId);
  // After a first blow that nobody saw coming, it goes on as if the other side had been attacked just now.
  goOn(draft, { ...turn, fight }, isOpening ? encounter.fight.between[1] : next, events, target);
  return events;
}

/** Let the others take their turns until it is the player's again, and then see to what comes next. */
function goOn(draft: DraftState, turn: Turn, from: ContestantId, events: GameEvent[], facing?: ContestantId): void {
  const { playerId } = draft;
  const before = draft.encounter;
  const { fight, ending } = carryOn(draft, turn, from, events);
  if (ending) return finishFight(draft, fight, ending, facing ?? before?.other, events);
  const front = facing ?? before?.other;
  const other = front !== undefined && foesOf(fight, playerId).includes(front) ? front : frontOf(fight, playerId);
  // Someone's death may have ended the encounter as far as others are concerned.
  draft.encounter = { ...IN_FIGHT, ...before, other, stage: 'fight', fight };
}

const IN_FIGHT = { isWatched: true, cameToTalk: false, asked: [] } as const;

/** The fight is over, for the player and for everyone else. */
function finishFight(draft: DraftState, fight: Fight, ending: Ending, facing: ContestantId | undefined, events: GameEvent[]): void {
  const { playerId } = draft;
  const isMine = ending.by === playerId;
  const hasFled = fight.melee ? !isIn(fight, playerId) : isMine && ending.end === 'flight';
  concludeFight(draft, fight, ending);
  draft.encounter = null;
  if (!isAlive(playerIn(draft))) return;

  const foes = partyIn(fight, sideOf(fight, playerId) === 0 ? 1 : 0);
  const outAt = (id: ContestantId) => fighterIn(fight, id)?.out?.at ?? -1;
  const [lastOut] = [...foes].sort((one, two) => outAt(two) - outAt(one)) as [ContestantId];
  const isLast = !hasFled && (ending.end === 'death' || ending.end === 'flight');
  const other = isLast || facing === undefined || !foes.includes(facing) ? lastOut : facing;
  // They may be out of sight by now, but the encounter is only over once that has been told.
  draft.encounter = { ...IN_FIGHT, other, stage: 'fight', fight: null };
  const dead = fight.melee
    ? [...foes, ...partyIn(fight, sideOf(fight, playerId))].filter((id) => outOf(fight, id) === 'died' && isForPlayer(draft, fight, id))
    : ending.end === 'death' ? [other] : [];
  if (!isLast || dead.length === 0) {
    const how = { flight: 'they-fled', death: 'they-fled', truce: 'truce', 'broke-off': 'broke-off' } as const;
    for (const id of dead) events.push(...inherit(draft, id));
    if (isLast && ending.end === 'flight') events.push(...letRun(draft, other, 'they-fled'));
    else events.push(...end(draft, hasFled ? 'fled' : how[ending.end]));
    return;
  }
  if (isMine) events.push(tell(draft, other, { type: 'you-killed', weapon: draft.contestants[other]?.death?.weapon ?? null }));
  change(draft, { stage: 'spoils' });
  if (fight.melee) {
    const helpers = matesOf(fight, playerId).filter((id) => fighterIn(fight, id)?.hasHelped);
    change(draft, { spoils: { dead, next: 0, hasTaken: false, companions: dead.filter((id) => !foes.includes(id)), helpers } });
  }
  if (fight.melee || draft.contestants[other]?.items.length === 0) events.push(...leaveBody(draft));
}

const outOf = (fight: Fight, id: ContestantId) => fighterIn(fight, id)?.out?.how;

/** The player takes everything that a fallen companion carried. */
function inherit(draft: DraftState, from: ContestantId): GameEvent[] {
  const count = draft.contestants[from]?.items.length ?? 0;
  return Array.from({ length: count }, () => tell(draft, from, { type: 'took', item: moveItem(draft, from, draft.playerId, 0) }));
}

/** On to the next of the dead who has anything, or else let companions take their share and go on. */
function leaveBody(draft: DraftState): GameEvent[] {
  const { spoils } = draft.encounter as Encounter;
  if (!spoils) return end(draft, 'killed');
  const next = spoils.dead.findIndex((id, i) => i >= spoils.next && (draft.contestants[id] as Contestant).items.length > 0);
  if (next >= 0) {
    change(draft, { other: spoils.dead[next] as ContestantId, spoils: { ...spoils, next: next + 1 } });
    return [];
  }
  const shares = shareSpoils(draft, spoils).map(({ by, took }) =>
    tell(draft, by, { type: 'deed', by, ...(took ? { deed: 'took', item: took } as const : { deed: 'felt-cheated' } as const) }));
  return [...shares, ...end(draft, 'killed')];
}

/** The player has watched someone for a while, who may have gone or noticed them by now. */
export function finishWatching(draft: DraftState): GameEvent[] {
  if (!draft.encounter) return [];
  const { other } = draft.encounter;
  if (!canSee(draft, playerIn(draft), draft.contestants[other] as Contestant)) return end(draft, 'lost-sight');
  if (isFoundOut(draft, 'watching')) return discovered(draft);
  change(draft, { isWatched: true });
  return [tell(draft, other, { type: 'watched' })];
}

function startTalking(draft: DraftState): GameEvent[] {
  const { other: otherId, cameToTalk } = draft.encounter as Encounter;
  const other = npcOf(draft, otherId) as Npc;
  const verdict = weighTalking(other, playerIn(draft), draft.time);
  if (cameToTalk || verdict.isYes) {
    const { goal, revenge } = other.mind;
    const { called } = draft.encounter as Encounter;
    const news = called === undefined ? null : testimonyOf(draft, called);
    change(draft, { stage: 'talk', talk: { ...newTalk(revenge && goal.target === draft.playerId ? 'hunter' : 'stranger'), news } });
    return [tell(draft, otherId, { type: 'agreed-to-talk' })];
  }
  record(draft, otherId, 'refused-talk', [draft.playerId], verdict.reasons);
  const text = partingWords(draft, otherId, verdict.reasons);
  return [tell(draft, otherId, { type: 'would-not-talk', ...(text !== null && { text }) }), ...walkOff(draft, otherId)];
}

/** Someone leaves the player standing, and takes whoever is with them. */
function walkOff(draft: DraftState, id: ContestantId): GameEvent[] {
  getAway(draft, id, draft.playerId, 'flee');
  takeMatesAlong(draft, id);
  return letRun(draft, id, 'they-left');
}

/** Someone has gone, and that is the end of it. But inside a large place, the player can still go after them. */
function letRun(draft: DraftState, id: ContestantId, how: EncounterEnd): GameEvent[] {
  return flightOf(draft, id)?.pursuer === null ? seeThemRun(draft, id) : end(draft, how);
}

/** The player sees by which door someone gets away, and can go after them. */
export function seeThemRun(draft: DraftState, id: ContestantId): GameEvent[] {
  draft.encounter = { ...IN_FIGHT, other: id, stage: 'chase', fight: null };
  return [tell(draft, id, { type: 'ran-off', room: roomAhead(draft.contestants[id] as Contestant) as number })];
}

/** The player has caught up with someone. The first move is theirs, and a blow comes as a surprise. */
export function runDown(draft: DraftState, id: ContestantId): GameEvent[] {
  const events = begin(draft, id, 'you-caught-up');
  record(draft, draft.playerId, 'attacked', [id]);
  const fight = startFight(draft, draft.playerId, id, true);
  change(draft, { ...IN_FIGHT, stage: 'fight', fight });
  return [...events, ...opening(draft, id, fight)];
}

/** What someone says who will not talk. Null if they leave without a word. */
function partingWords(state: GameState, id: ContestantId, reasons: readonly Reason[]): string | null {
  // Words change nothing, so they do not use up any of the dice of the run.
  const rng = deriveRng(state.seed, RNG_STREAM.silences, id, state.time);
  if (nextInt(rng, 100) < RULES.talk.silentPercent) return null;
  return word(WILL_NOT_TALK[unwillingFor(reasons)], state, id, null);
}

function answer(draft: DraftState, me: Npc, question: Question): Told {
  const player = playerIn(draft);
  if (question === 'ask-food') return shareFood(draft, me);
  const verdict = weighAnswering(me, player, question === 'ask-name' ? 'name' : 'seen', draft.time);
  if (!verdict.isYes) {
    record(draft, me.id, 'kept-quiet', [player.id], verdict.reasons);
    if (question === 'ask-seen') learn(draft, 'refused');
    return { type: 'would-not-say', question };
  }
  if (question === 'ask-seen') {
    const seen = testify(draft, me);
    learn(draft, seen);
    return { type: 'told-seen', seen };
  }
  const others = draft.acquaintances.filter(({ id }) => id !== me.id);
  draft.acquaintances = [...others, { id: me.id, isNamed: true }];
  return { type: 'told-name', name: me.name };
}

const learn = (draft: DraftState, news: Talk['news']): void => {
  const talk = draft.encounter?.talk;
  if (talk) change(draft, { talk: { ...talk, news } });
};

/** The most useful thing they know and are willing to tell. */
function testify(draft: DraftState, me: Npc): Testimony {
  const player = playerIn(draft);
  const warning = warningFrom(draft, me.id);
  if (warning !== null) return giveWarning(draft, me.id, warning);
  const { finishedSites, memories } = me.mind;
  const violence = memories.findLast(
    ({ kind, who }) =>
      (kind === 'attacked' || kind === 'attacked-companion' || kind === 'killed-companion') && who !== player.id,
  );
  if (violence) {
    const who = draft.contestants[violence.who as ContestantId] as Contestant;
    return { kind: 'attacker', ...appearanceOf(who), hasKilled: violence.kind === 'killed-companion', time: violence.time };
  }
  if (me.mind.traits.generous >= RULES.talk.placesFromGenerous) {
    const place = draft.sites.find(
      (site) =>
        me.discovered.includes(site.id) && !finishedSites.includes(site.id) && !isVisibleTo(player, site),
    );
    if (place) {
      draft.contestants[player.id] = { ...player, discovered: [...player.discovered, place.id] };
      return { kind: 'hidden-place', site: place.id, siteKind: place.kind, position: place.position };
    }
  }
  const since = draft.time - hoursToTicks(RULES.newsHours);
  const seen = draft.contacts.findLast(
    ({ between, noticedBy, time, position }) =>
      noticedBy.includes(me.id) &&
      !between.includes(player.id) &&
      time >= since &&
      // Everyone saw everyone leave.
      !isAtBase(draft, position),
  );
  if (seen) {
    const [a, b] = seen.between;
    const who = draft.contestants[a === me.id ? b : a] as Contestant;
    draft.heard = [...draft.heard, { who: who.id, from: me.id, position: seen.position, time: seen.time }];
    return { kind: 'person', ...appearanceOf(who), position: seen.position, time: seen.time };
  }
  const searched = draft.sites.find(({ id, kind }) => kind === 'lot' && id === finishedSites.at(-1));
  if (searched) return { kind: 'searched-building', site: searched.id, position: searched.position };
  return { kind: 'nothing' };
}

function shareFood(draft: DraftState, me: Npc): Told {
  const player = playerIn(draft);
  if (foodOf(me) === 0) return { type: 'no-food-given', why: 'has-none' };
  const verdict = weighSharing(me, player, draft.time, !areCompanions(draft, me.id, player.id));
  const kind = !verdict.isYes ? 'refused-food' : foodOf(me) === 1 ? 'gave-last-food' : 'shared-food';
  record(draft, me.id, kind, [player.id], verdict.reasons);
  if (!verdict.isYes) return { type: 'no-food-given', why: 'will-not-share' };
  return { type: 'got-food', food: handOver(draft, me.id, player.id) };
}

function giveFood(draft: DraftState, otherId: ContestantId): GameEvent {
  const kind = foodOf(playerIn(draft)) === 1 ? 'gave-last-food' : 'shared-food';
  const food = handOver(draft, draft.playerId, otherId);
  undergo(draft, otherId, kind, draft.playerId);
  record(draft, draft.playerId, kind, [otherId]);
  return tell(draft, otherId, { type: 'gave-food', food });
}

// Conversations

/** The player says one of the lines on offer, and the other person answers. */
export function say(draft: DraftState, lineId: string): GameEvent[] {
  const encounter = draft.encounter as Encounter & { talk: Talk };
  const { other: otherId, asked, talk: before } = encounter;
  const line = lineFor(draft, lineId) as Line;
  const text = fill(line.text, draft, otherId, before);
  const by = effectOf(draft, otherId, line, before);
  moveFeelings(draft, otherId, by);
  const { affection, trust, fear } = before.moved;
  const moved = { affection: affection + by.affection, trust: trust + by.trust, fear: fear + by.fear };
  change(draft, { talk: { ...before, said: [...before.said, line.id], moved } });

  const happened: GameEvent[] = [];
  if (line.does === 'give-food') {
    happened.push(giveFood(draft, otherId));
  } else if (line.does === 'give-weapon') {
    const player = playerIn(draft);
    const weapon = itemInHand(player.items, bestWeapon(player)) as Item;
    record(draft, player.id, 'gave-weapon', [otherId]);
    happened.push(tell(draft, otherId, { type: 'gave-weapon', item: moveItem(draft, player.id, otherId, player.items.indexOf(weapon)) }));
  } else if (line.does === 'ask-answer') {
    if (before.news && before.news !== 'refused' && before.news.kind === 'hunter') admit(draft, before.news.warning);
  } else if (line.does === 'deny-prey') {
    answerHunter(draft, otherId, 'not-seen');
  } else if (line.does === 'keep-prey') {
    answerHunter(draft, otherId, null);
  } else if (line.does === 'tell-prey') {
    const known = knowledgeOf(draft, preyOf(npcOf(draft, otherId) as Npc, draft.playerId) as ContestantId) as Whereabouts;
    if (known.how !== 'with-you') answerHunter(draft, otherId, { ...known, how: known.how, isDead: known.how === 'killed' });
  } else if (line.does === 'ask-missing') {
    happened.push(askMissing(draft, npcOf(draft, otherId) as Npc));
  } else if (line.does !== undefined && line.does !== 'ask-name' && line.does !== 'ask-seen') {
    // They take in a death once they have answered.
    if (line.does === 'tell-sighting') {
      tellSighting(draft, otherId, line.id);
    } else if (line.does !== 'tell-death') {
      const { goal, events } = actOnGoal(draft, otherId, line.does);
      change(draft, { talk: { ...(draft.encounter as Encounter & { talk: Talk }).talk, goal } });
      happened.push(...events);
    }
  } else if (line.does) {
    change(draft, { asked: [...asked, line.does] });
    happened.push(tell(draft, otherId, answer(draft, npcOf(draft, otherId) as Npc, line.does)));
  }

  const heard = (draft.encounter as Encounter & { talk: Talk }).talk;
  const { finish, ...reaction } = react(draft, line, by, heard);
  const talk = { ...heard, ...reaction };
  change(draft, { talk });
  const says = word(nodeOf(talk).says, draft, otherId, talk);
  if (line.does === 'tell-death') hearOfDeath(draft, otherId);
  const after = finish?.() ?? [];
  const names = after.flatMap((event) => (event.type === 'told-name' ? [introduce(draft, otherId, event.otherId)] : []));
  const reply = [says, ...names].join(' ');
  return [tell(draft, otherId, { type: 'said', line: line.id, text, reply }), ...happened, ...after];
}

/** How someone who joins the player gives their own name, or that of a companion. */
function introduce(state: GameState, speaker: ContestantId, who: ContestantId): string {
  const { text } = bestFit(speaker === who ? INTRODUCTIONS : PRESENTATIONS, factsOf(state, speaker, null)) as Says;
  return fill(text, state, who, null);
}

/** Make them one group. Those whose names the player did not know give them, the one who was asked first. */
function comeAlong(draft: DraftState, id: ContestantId, join: () => void): GameEvent[] {
  const { playerId, acquaintances } = draft;
  join();
  const isNew = (one: ContestantId) => one !== playerId && !acquaintances.some((known) => known.id === one && known.isNamed);
  return partyOf(draft, playerId)
    .filter(isNew)
    .sort((a, b) => Number(b === id) - Number(a === id))
    .map((one) => tell(draft, one, { type: 'told-name', name: (draft.contestants[one] as Contestant).name }));
}


/** The player has told them that the person they are seeking is dead. */
function hearOfDeath(draft: DraftState, id: ContestantId): void {
  const { target } = (npcOf(draft, id) as Npc).mind.goal;
  if (target === null) return;
  undergo(draft, id, 'death', target);
}

/** Whether they have seen anyone who fits the description that the player was given. */
function askMissing(draft: DraftState, me: Npc): GameEvent {
  const player = playerIn(draft);
  const { told, ruledOut } = goalToAskAbout(draft, me.id) as PlayerGoal;
  const verdict = weighAnswering(me, player, 'seen', draft.time);
  if (!verdict.isYes) {
    record(draft, me.id, 'kept-quiet', [player.id], verdict.reasons);
    learn(draft, 'refused');
    return tell(draft, me.id, { type: 'would-not-say', question: 'ask-seen' });
  }
  const fits = (id: ContestantId): boolean => {
    const { sex, apparentAge } = appearanceOf(draft.contestants[id] as Contestant);
    return id !== player.id && !ruledOut.includes(id) && sex === told.sex && apparentAge === told.apparentAge;
  };
  const otherOf = ([a, b]: readonly [ContestantId, ContestantId]) => (a === me.id ? b : a);
  const companion = companionsInSight(draft, me.id).find(({ id }) => fits(id));
  const contact = draft.contacts.findLast(
    ({ between, noticedBy, position }) => noticedBy.includes(me.id) && fits(otherOf(between)) && !isAtBase(draft, position),
  );
  const seen = companion
    ? { who: companion.id, position: companion.position, time: draft.time }
    : contact && { who: otherOf(contact.between), position: contact.position, time: contact.time };
  if (seen) draft.heard = [...draft.heard, { ...seen, from: me.id }];
  const news: Testimony = seen ? { kind: 'person', ...appearanceOf(draft.contestants[seen.who] as Contestant), position: seen.position, time: seen.time } : { kind: 'nothing' };
  learn(draft, news);
  return tell(draft, me.id, { type: 'told-seen', seen: news });
}

/** The player has told them where the person they are seeking is or was. */
function tellSighting(draft: DraftState, id: ContestantId, line: string): void {
  const { target } = (npcOf(draft, id) as Npc).mind.goal;
  const known = target === null ? null : knowledgeOf(draft, target);
  // The same news a second time is no news.
  if (target === null || !known || draft.talks.some((one) => one.with === id && one.said.includes(line))) return;
  const news = { seen: 'seen', heard: 'heard', 'with-you': 'with-you', killed: 'killed' } as const;
  record(draft, draft.playerId, 'brought-word', [id, target], [], { news: news[known.how] });
  pointTo(draft, id, known.position);
}

interface Reaction extends Pick<Talk, 'node' | 'obstacle' | 'insisted'>, Partial<Pick<Talk, 'moved' | 'news'>> {
  /** What is left to do once they have answered, if that was the end of it. */
  finish: (() => GameEvent[]) | null;
}

/** Where a line leads, now that it has been said. */
function react(draft: DraftState, { to }: Line, by: Feeling, talk: Talk): Reaction {
  const { other } = draft.encounter as Encounter;
  if (typeof to !== 'string') {
    if ('joins' in to) return askAlong(draft, to, talk);
    const { outcome, reasons } = weighLettingGo(draft, npcOf(draft, other) as Npc, talk);
    return { node: to[outcome], obstacle: null, finish: () => finishTalk(draft, outcome, reasons) };
  }
  const enough = weighEnough(draft, npcOf(draft, other) as Npc, talk, by);
  if (enough) {
    const { outcome, reasons } = enough;
    return { node: treeOf(talk)[outcome] as string, obstacle: null, finish: () => finishTalk(draft, outcome, reasons) };
  }
  const detour = bringUp(draft, other, talk, to);
  if (detour) return { ...detour, obstacle: null, finish: null };
  const next = nodeOf({ ...talk, node: to });
  return { node: to, obstacle: null, finish: 'end' in next ? () => finishTalk(draft, next.end) : null };
}

/** Something that they would rather talk about than what the player has just said. */
function bringUp(draft: DraftState, id: ContestantId, talk: Talk, to: string): Pick<Talk, 'node'> & Partial<Pick<Talk, 'news'>> | null {
  const ways = treeOf(talk).detours?.[to];
  if (!ways) return null;
  // They were asked, and this is the answer.
  const { news } = talk;
  const { asked } = draft.encounter as Encounter;
  if (asked.includes('ask-seen') && news && news !== 'refused' && news.kind === 'hunter') return { node: ways.warning };
  const { manner, likes } = factsOf(draft, id, talk);
  const warning = manner === 'friendly' || likes === 'high' ? warningFrom(draft, id) : null;
  if (warning !== null) return { node: ways.warning, news: giveWarning(draft, id, warning) };
  if (ways.asks === undefined || !wantsToAsk(draft, id, draft.playerId)) return null;
  askPlayer(draft, id);
  return { node: ways.asks };
}

/** The player leaves someone standing who is after them. That is an answer as well. */
function turnAway(draft: DraftState): GameEvent[] {
  const { other, talk } = draft.encounter as Encounter & { talk: Talk };
  const { outcome, reasons } = weighLettingGo(draft, npcOf(draft, other) as Npc, talk);
  if (outcome !== 'peace') return finishTalk(draft, outcome, reasons);
  // They might have let go of it, if they had been asked.
  return finishTalk(draft, 'leaves', [because('they-ended-it', draft.playerId)]);
}

/** The player has asked them to come along, for the first time in a while or not. */
function askAlong(draft: DraftState, to: Join, talk: Talk): Reaction {
  const { other } = draft.encounter as Encounter;
  if (!insistenceWith(draft, other).isInsisting) {
    const { outcome, obstacle, join } = askToJoin(draft, other, talk);
    const finish = () => {
      const names = join ? comeAlong(draft, other, join) : [];
      return [...names, ...finishTalk(draft, outcome)];
    };
    return { node: to[outcome], obstacle, finish };
  }
  const { outcome, obstacle, join, insisted, by, reasons } = insist(draft, other, talk);
  const { affection, trust, fear } = talk.moved;
  const moved = { affection: affection + by.affection, trust: trust + by.trust, fear: fear + by.fear };
  const node = outcome === 'joins' || outcome === 'refuses' ? to[outcome] : (treeOf(talk)[outcome] as string);
  const finish = () => {
    const names = join ? comeAlong(draft, other, join) : [];
    return [...names, ...finishTalk(draft, outcome, reasons)];
  };
  return { node, obstacle, moved, insisted, finish };
}

/** The end of a conversation. Someone who was asked to join has recorded their reasons already. */
function finishTalk(draft: DraftState, outcome: TalkOutcome, reasons: readonly Reason[] = []): GameEvent[] {
  const { other, talk } = draft.encounter as Encounter & { talk: Talk };
  const { playerId } = draft;
  rememberTalk(draft, other, talk, outcome);
  const isWarning = outcome === 'refuses' && talk.insisted === 'warned';
  const over = tell(draft, other, { type: 'talk-over', outcome, ...(isWarning && { isWarning }) });
  switch (outcome) {
    case 'attacks':
      return [over, ...attackPlayer(draft, other, false, reasons)];
    case 'leaves':
      record(draft, other, 'walked-off', [playerId], reasons);
      goOnHunting(draft, other);
      return [over, ...walkOff(draft, other)];
    case 'peace':
      makePeace(draft, other, reasons);
      break;
    case 'parts':
      leave(draft, other, 'parted', [because('they-ended-it', playerId)]);
      undergo(draft, other, 'turned-away', playerId);
      break;
    case 'parted':
    case 'stays':
      record(draft, other, 'talked', [playerId], [because('they-ended-it', playerId)]);
      break;
    default:
  }
  return [over, ...end(draft, 'parted')];
}

/** The player turns to someone who travels with them. */
export function talkToCompanion(draft: DraftState, id: ContestantId): GameEvent[] {
  draft.encounter = { other: id, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: newTalk('companion') };
  impress(draft, id, draft.playerId);
  draft.contestants[id] = interrupt(draft.contestants[id] as Contestant, draft.time).contestant;
  return [tell(draft, id, { type: 'agreed-to-talk' })];
}
