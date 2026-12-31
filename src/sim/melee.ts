import { isAsleep, npcOf, type Npc } from './factors.ts';
import { escapeOdds, firstBlowOf, handOver, someone, strike } from './blows.ts';
import { CONFIG } from './config.ts';
import { getAway } from './getaway.ts';
import { companionsInSight, record } from './groups.ts';
import { undergo } from './lives.ts';
import { moveAgainst, rearm, type Decision, type Move, type Turn } from './moves.ts';
import { witnessKilling } from './revenge/witnessing.ts';
import { nextInt } from './rng.ts';
import { kill } from './run.ts';
import { addFailedRun, addHarm, fighterIn, foesOf, frontOf, isActive, isIn, isPrincipal, matesOf, muster, patchFighter, sideOf } from './sides.ts';
import { chooseSide, chooseTarget, weighApproval, weighFollowing } from './siding.ts';
import type { ContestantId, Deeds, DraftState, Fight, Fighter, GameEvent, Melee, SocialKind } from './types.ts';
import { bestWeapon, weighTruce } from './violence.ts';

/**
 * Fights with companions on either side. Everyone has a turn in a fixed order, and NPCs weigh
 * again each time what they do. Flight and death take people out one by one, until one side is gone.
 */

const RULES = CONFIG.fighting;

/** Everyone who takes part, or undefined if it stays between the two. */
export function gather(draft: DraftState, attackerId: ContestantId, victimId: ContestantId): Melee | undefined {
  const [attackers, victims] = muster(draft, [attackerId, victimId]);
  if (attackers.length + victims.length === 0) return undefined;
  const fighter = (id: ContestantId, side: 0 | 1): Fighter => ({
    id,
    side,
    inHand: bestWeapon(someone(draft, id)),
    hasPleaded: false,
    stance: null,
    about: null,
    hasHadTurn: false,
    hasHelped: false,
    isAgainst: false,
    out: null,
  });
  // The two it begins with go first, as they would if they were alone.
  const people = [fighter(victimId, 1), fighter(attackerId, 0)];
  for (let i = 0; i < Math.max(attackers.length, victims.length); i++) {
    const [theirs, mine] = [victims[i], attackers[i]];
    if (theirs !== undefined) people.push(fighter(theirs, 1));
    if (mine !== undefined) people.push(fighter(mine, 0));
  }
  return { people, round: 1, quiet: 0, hasStruck: [false, false], offeredBy: null };
}

/** The companions of an attacker make up their minds about it before anything else happens. */
export function judgeAttack(draft: DraftState, fight: Fight): Fight {
  const [attackerId, victimId] = fight.between;
  let judged = fight;
  for (const id of matesOf(fight, attackerId)) {
    const me = npcOf(draft, id);
    if (!me) continue;
    const { isYes, reasons } = weighApproval(draft, me, attackerId, victimId);
    if (isYes) continue;
    judged = patchFighter(judged, id, { isAgainst: true });
    const isDear = reasons.some((reason) => reason.type === 'situation' && reason.situation === 'cares-about');
    record(draft, id, 'disapproved', [attackerId, victimId], reasons);
    undergo(draft, id, isDear ? 'attacked-dear' : 'needless-attack', attackerId, { to: victimId, how: 'saw' });
  }
  return judged;
}

/** Companions who see what happens to someone do not forget. Returns who they are. */
export function tellWitnesses(draft: DraftState, victimId: ContestantId, by: ContestantId, kind: SocialKind): ContestantId[] {
  const witnesses = companionsInSight(draft, victimId).filter((one) => !isAsleep(one) && one.id !== by).map(({ id }) => id);
  for (const id of witnesses) undergo(draft, id, kind, by, { to: victimId, how: 'saw' });
  return witnesses;
}

/** Something that someone did, for the player if they are still in the fight. */
export function deed({ playerId }: DraftState, fight: Fight, by: ContestantId, what: Deeds): GameEvent {
  const about = 'target' in what ? what.target : frontOf(fight, playerId);
  return { type: 'deed', contestantId: playerId, otherId: by === playerId ? about : by, by, ...what };
}

/** What NPCs choose, and what goes on record about it. */
export function decideInMelee(draft: DraftState, fight: Fight, id: ContestantId): Decision {
  const me = npcOf(draft, id) as Npc;
  const { inHand, stance, about } = fighterIn(fight, id) as Fighter;
  const holdBack = (reasons: Decision['reasons']): Decision => {
    if (stance !== 'holds-back' && stance !== 'stopped') record(draft, id, 'held-back', withOrAgainst(fight, id), reasons);
    return { move: { type: 'hold-back' }, reasons };
  };
  if (isPrincipal(fight, id)) {
    if (stance === 'stopped') return holdBack([]);
    const { target, verdict } = chooseTarget(draft, fight, me);
    if (target === null) return holdBack(verdict.reasons);
    const { move, reasons } = moveAgainst(me, someone(draft, target), fight, draft.time);
    const isAimed = move.type === 'attack' || move.type === 'give-food';
    return { move: isAimed ? { ...move, target } : move, reasons };
  }

  const choice = chooseSide(draft, fight, id);
  const { reasons } = choice;
  switch (choice.does) {
    case 'run':
      return { move: { type: 'flee' }, reasons };
    case 'plead':
      return { move: { type: 'talk' }, reasons };
    case 'hold-back':
      return holdBack(reasons);
    case 'protect':
      if (stance !== 'protects' || about !== choice.whom) record(draft, id, 'protected', [choice.whom], reasons);
      return { move: { type: 'protect', companion: choice.whom }, reasons };
    case 'strike':
      if (stance !== 'strikes') record(draft, id, 'joined-fight', [choice.whom], reasons);
      return { move: rearm(me, inHand) ?? { type: 'attack', target: choice.whom }, reasons };
  }
}

/** The companions whose fight it is, or if they are gone, the others. */
function withOrAgainst(fight: Fight, id: ContestantId): ContestantId[] {
  const mates = matesOf(fight, id);
  return mates.length > 0 ? mates : foesOf(fight, id);
}

/** Take one turn. The move must be possible. */
export function takeMeleeTurn(draft: DraftState, before: Fight, by: ContestantId, move: Move, events: GameEvent[]): Turn {
  const { playerId } = draft;
  const isTold = isIn(before, playerId);
  const tell = (what: Deeds) => {
    if (isTold) events.push(deed(draft, before, by, what));
  };
  /** For what the player and those on the other side do, there are events of their own. */
  const isOwnEvent = by === playerId || sideOf(before, by) !== sideOf(before, playerId);
  const tellOwn = (told: object, what: Deeds, otherId = by) => {
    if (!isTold) return;
    if (!isOwnEvent) return void tell(what);
    const other = by === playerId ? frontOf(before, playerId) : otherId;
    events.push({ contestantId: playerId, otherId: other, by: by === playerId ? 'you' : 'them', ...told } as GameEvent);
  };

  const melee = before.melee as Melee;
  const me = fighterIn(before, by) as Fighter;
  // The player has the choice until they have made it.
  const answered = by === playerId ? { offer: null } : {};
  const rests = move.type === 'hold-back' || move.type === 'protect';
  let fight: Fight = {
    ...before,
    ...answered,
    turns: before.turns + 1,
    melee: { ...melee, quiet: rests ? melee.quiet + 1 : 0, ...(by === playerId && { offeredBy: null }) },
  };
  fight = patchFighter(fight, by, { hasHadTurn: true });

  switch (move.type) {
    case 'attack': {
      const aimed = move.target !== undefined && isIn(before, move.target) ? move.target : frontOf(before, by);
      const guard = melee.people.find(({ stance, about, out }) => out === null && stance === 'protects' && about === aimed);
      const foe = guard && nextInt(draft.rng, 100) < RULES.shieldPercent ? guard.id : aimed;
      const meantFor = foe === aimed ? {} : { meantFor: aimed };
      const blow = strike(draft, by, foe, me.inHand, firstBlowOf(before));
      const { damage, ...seen } = blow;
      if (by === playerId || foe === playerId) {
        const [otherId, side] = by === playerId ? [foe, 'you'] : [by, 'them'];
        events.push({ contestantId: playerId, otherId, by: side, type: 'struck', ...seen, damage: foe === playerId ? damage : null, ...meantFor } as GameEvent);
      } else {
        tell({ deed: 'struck', target: foe, ...seen, ...meantFor });
      }

      const isNews = !(isPrincipal(before, by) && isPrincipal(before, foe)) && me.about !== foe;
      if (isNews && (me.side === 0 || !isActive(before, foe))) undergo(draft, foe, 'attacked', by);
      const hasStruck = me.side === 0 ? [true, melee.hasStruck[1]] as const : [melee.hasStruck[0], true] as const;
      fight = { ...fight, melee: { ...(fight.melee as Melee), hasStruck } };
      fight = patchFighter(fight, by, { stance: 'strikes', about: aimed, hasHelped: true });
      // Nobody who is struck can stay out of it as if nothing had happened.
      if (!isActive(before, foe)) fight = patchFighter(fight, foe, { stance: null });

      const victim = someone(draft, foe);
      if (victim.health > damage) {
        draft.contestants[foe] = { ...victim, health: victim.health - damage };
        return after({ ...fight, ...addHarm(fight, by, foe, damage) }, by);
      }
      witnessKilling(draft, foe, by, tellWitnesses(draft, foe, by, 'killed-companion'), melee.people.map(({ id }) => id));
      events.push(...kill(draft, foe, 'killed', { by, weapon: blow.weapon }));
      undergo(draft, by, 'death', foe);
      record(draft, by, 'killed', [foe], [], blow.weapon ? { item: blow.weapon } : {});
      const turn = after(takeOut(fight, foe, 'died'), by, 'death');
      const isWonByPlayer = by === playerId && turn.ending?.end === 'death';
      if (foe !== playerId && !isWonByPlayer) tell({ deed: 'killed', target: foe, weapon: blow.weapon });
      return turn;
    }
    case 'use-weapon': {
      const { weapon } = move;
      tellOwn({ type: 'changed-weapon', weapon }, { deed: 'changed-weapon', weapon });
      return after(patchFighter(fight, by, { inHand: weapon }), by);
    }
    case 'flee': {
      const chaser = foesOf(before, by).find((id) => fighterIn(before, id)?.about === by) ?? frontOf(before, by);
      if (nextInt(draft.rng, 100) >= escapeOdds(before, someone(draft, by), someone(draft, chaser))) {
        tellOwn({ type: 'flee-failed' }, { deed: 'flee-failed' });
        return after(patchFighter({ ...fight, ...addFailedRun(fight, by) }, by, { stance: 'runs', about: null }), by);
      }
      getAway(draft, by, chaser, 'flee');
      if (by !== playerId) tell({ deed: 'fled' });
      return after(takeOut(fight, by, 'fled'), by, 'flight');
    }
    case 'protect':
      if (me.stance !== 'protects' || me.about !== move.companion) tell({ deed: 'protects', target: move.companion });
      return after(patchFighter(fight, by, { stance: 'protects', about: move.companion, hasHelped: true }), by);
    case 'hold-back':
      if (me.stance === 'stopped') return after(fight, by);
      if (me.stance !== 'holds-back') tell({ deed: 'holds-back' });
      return after(patchFighter(fight, by, { stance: 'holds-back', about: null }), by);
    case 'talk':
    case 'give-food':
      tellOwn(
        { type: 'truce-offered', withFood: move.type === 'give-food' },
        { deed: 'asked-to-stop', withFood: move.type === 'give-food' },
      );
      fight = patchFighter(fight, by, { stance: 'pleads', hasPleaded: true, hasHelped: true });
      return plead(draft, fight, by, move, isTold ? events : null);
    case 'accept-truce': {
      const offer = melee.offeredBy as NonNullable<Melee['offeredBy']>;
      const food = before.offer === 'food' ? handOver(draft, offer.id, by) : null;
      if (offer.isForAll) return { fight, ending: { end: 'truce', by: offer.id } };
      if (isTold) events.push({ type: 'made-peace', contestantId: playerId, otherId: offer.id, food });
      makePeace(draft, by, offer.id);
      return after(patchFighter(fight, offer.id, { stance: 'stopped' }), by);
    }
  }
}

function makePeace(draft: DraftState, a: ContestantId, b: ContestantId): void {
  undergo(draft, a, 'made-peace', b);
  undergo(draft, b, 'made-peace', a);
}

/** Someone is out of it. Whatever they offered is off the table, and nobody has to protect them any more. */
function takeOut(fight: Fight, id: ContestantId, how: 'died' | 'fled'): Fight {
  const melee = fight.melee as Melee;
  const isOff = melee.offeredBy?.id === id;
  const people = melee.people.map((one) =>
    one.id === id
      ? { ...one, out: { how, at: fight.turns } }
      : one.stance === 'protects' && one.about === id
        ? { ...one, stance: null, about: null }
        : one,
  );
  return { ...fight, offer: isOff ? null : fight.offer, melee: { ...melee, people, offeredBy: isOff ? null : melee.offeredBy } };
}

/** The fight after a turn, which ended it if a side has nobody left, nobody wants to go on, or nobody can. */
function after(fight: Fight, by: ContestantId, end: 'death' | 'flight' = 'flight'): Turn {
  const { people, quiet } = fight.melee as Melee;
  const present = people.filter(({ out }) => out === null);
  if (new Set(present.map(({ side }) => side)).size < 2) return { fight, ending: { end, by } };
  const isWornOut = fight.turns >= (RULES.mostTurns * people.length) / 2 || quiet >= present.length;
  return { fight, ending: isWornOut ? { end: 'broke-off', by } : null };
}

/**
 * Someone asks the other side to stop. The player, and the two it began with, speak for everyone
 * on their side. Others do if those who are fighting would rather stop as well. If not, they can
 * only ask to be left out of it themselves.
 */
function plead(
  draft: DraftState,
  before: Fight,
  by: ContestantId,
  move: Extract<Move, { type: 'talk' | 'give-food' }>,
  events: GameEvent[] | null,
): Turn {
  const { playerId } = draft;
  const withFood = move.type === 'give-food';
  const mates = matesOf(before, by);
  const isPlayers = mates.includes(playerId);
  const front = frontOf(before, by);
  const goesAlong = (id: ContestantId): boolean => {
    const mate = npcOf(draft, id);
    return !mate || !isActive(before, id) || weighFollowing(draft, before, mate, by, front).isYes;
  };
  const isForAll = by === playerId || isPlayers || isPrincipal(before, by) || mates.every(goesAlong);
  const foes = foesOf(before, by);
  let fight = before;
  if (foes.includes(playerId) && draft.contestants[playerId]?.mind === null) {
    fight = { ...fight, offer: withFood ? 'food' : 'words', melee: { ...(fight.melee as Melee), offeredBy: { id: by, isForAll } } };
    return after(fight, by);
  }

  const wanted = 'target' in move ? move.target : undefined;
  const addressee = wanted !== undefined && foes.includes(wanted) ? wanted : front;
  const asked = isForAll ? foes.filter((id) => isActive(before, id) || id === addressee) : [addressee];
  let isUnanimous = true;
  for (const id of asked) {
    const other = npcOf(draft, id) as Npc;
    const { isYes, reasons } = weighTruce(other, someone(draft, by), fight, withFood && id === addressee, draft.time);
    if (!isYes) {
      isUnanimous = false;
      events?.push(
        by === playerId
          ? { type: 'truce-refused', contestantId: playerId, otherId: id }
          : deed(draft, before, id, { deed: 'would-not-stop' }),
      );
      continue;
    }
    record(draft, id, 'made-peace', [by], reasons);
    if (withFood && id === addressee) handOver(draft, by, id);
    if (isForAll) fight = patchFighter(fight, id, { stance: 'stopped' });
    events?.push(deed(draft, before, id, { deed: 'agreed-to-stop' }));
  }
  if (!isUnanimous) return after(fight, by);
  if (!isForAll) {
    makePeace(draft, by, addressee);
    return after(patchFighter(fight, by, { stance: 'stopped' }), by);
  }
  // A companion has talked them round, but the player has the last word.
  if (isPlayers && draft.contestants[playerId]?.mind === null) {
    fight = { ...fight, offer: 'words', melee: { ...(fight.melee as Melee), offeredBy: { id: addressee, isForAll } } };
    events?.push({ type: 'talked-round', contestantId: playerId, otherId: addressee, companion: by });
    return after(fight, by);
  }
  return { fight, ending: { end: 'truce', by } };
}

/** What an NPC does with their turn in a fight of several people. */
export function takeNpcMeleeTurn(draft: DraftState, fight: Fight, id: ContestantId, events: GameEvent[]): Turn {
  const { move, reasons } = decideInMelee(draft, fight, id);
  const foe = frontOf(fight, id);
  if (move.type === 'talk' || move.type === 'give-food') record(draft, id, 'offered-peace', [foe], reasons);
  const turn = takeMeleeTurn(draft, fight, id, move, events);
  if (fighterIn(turn.fight, id)?.out?.how === 'fled') record(draft, id, 'fled', [foe], reasons);
  return turn;
}

