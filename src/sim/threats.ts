import { isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { conditionOf } from './encounter-view.ts';
import { isAsleep, isHungry, type Npc } from './factors.ts';
import { feelingToward, memoryStrength } from './feelings.ts';
import { companionsInSight } from './groups.ts';
import { asSeenBy } from './gun-looks.ts';
import { isGun } from './items.ts';
import { fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { caresAbout } from './siding.ts';
import type { Contestant, ContestantId, Demand, GameState, Impression, ItemType } from './types.ts';
import { situation } from './violence.ts';

/** How threatening the player is to someone, and what that makes of them. */

const RULES = CONFIG.threats;

function lookOf({ items }: Contestant): number {
  const looks: Partial<Record<ItemType, number>> = RULES.looks;
  return Math.max(0, ...items.map(({ type, shots }) => (isGun(type) && shots === 0 ? RULES.emptyGun : (looks[type] ?? 0))));
}

function menaceOf(state: GameState, one: Contestant): number {
  const company = companionsInSight(state, one.id).filter((mate) => !isAsleep(mate)).length;
  return lookOf(one) + company * RULES.perCompanion - RULES.hurt[conditionOf(one)];
}

const playerIn = ({ contestants, playerId }: GameState): Contestant => contestants[playerId] as Contestant;

/** How much more dangerous the player looks to someone than they are themselves, going by `myLooks`. */
function threatTo(state: GameState, me: Npc, myLooks: Contestant = me): number {
  const { playerId, time } = state;
  const threat = menaceOf(state, asSeenBy(me, playerIn(state))) - menaceOf(state, myLooks);
  const lost = Math.min(1, memoryStrength(me.mind, 'backed-down', playerId, time)) * (100 - RULES.backedDownPercent);
  return threat > 0 ? (threat * (100 - lost)) / 100 : threat;
}

/** What the player can see beforehand of what a threat would do. */
export function impressionOn(state: GameState, me: Npc): Impression {
  if (me.isKiller) return 'unimpressed';
  const threat = threatTo(state, me, asSeenBy(playerIn(state), me));
  const { uneasyFrom, frightenedFrom } = RULES.hints;
  if (threat >= frightenedFrom) return 'frightened';
  return threat >= uneasyFrom ? 'uneasy' : 'unimpressed';
}

/** The gun that someone believes the player can fire: one that is loaded, if there is any. */
export function gunShownTo(me: Npc, player: Contestant): ItemType | null {
  const loadedIn = ({ items }: Contestant) => items.find(({ type, shots }) => isGun(type) && shots !== 0)?.type;
  return loadedIn(player) ?? loadedIn(asSeenBy(me, player)) ?? null;
}

const fromFear = (state: GameState, { mind }: Npc, percent: number): Factor => ({
  points: (feelingToward(mind, state.playerId, state.time).fear * percent) / 100,
  reason: { type: 'feeling', feeling: 'fear', isHigh: true, toward: state.playerId },
});

export function weighGivingIn(state: GameState, me: Npc, demand: Demand, isProvedLoaded: boolean): Verdict {
  const rules = RULES.givingIn;
  const { playerId, time, killings } = state;
  const threat = threatTo(state, me);
  const isKnownToKill = killings.some(({ by, knownTo }) => by === playerId && knownTo.includes(me.id));
  const hunger = isStarving(me, time) ? rules.starving : isHungry(me, time) ? rules.hungry : 0;
  return judge([
    situation(-rules.reluctance[demand], 'stands-ground', playerId),
    situation(threat, threat > 0 ? 'outmatched' : 'not-impressed', playerId),
    fromTrait(me.mind, 'bold', -rules.boldPercent),
    fromTrait(me.mind, 'calm', -rules.calmPercent),
    fromFear(state, me, rules.fearPercent),
    situation(isKnownToKill ? rules.knownToKill : 0, 'known-to-kill', playerId),
    { points: demand === 'food' ? -hunger : 0, reason: { type: 'need', need: 'hungry' } },
    situation(-rules.askedAgain * strainOf(state, me), 'asked-again', playerId),
    situation(isProvedLoaded ? rules.provedLoaded : 0, 'proved-loaded', playerId),
  ]);
}

const strainOf = ({ playerId, time }: GameState, { mind }: Npc): number =>
  memoryStrength(mind, 'threatened', playerId, time);

/** How far being threatened drives someone to attack. */
export const fromProvocation = (state: GameState, me: Npc): Factor =>
  situation(RULES.provoked * (1 + strainOf(state, me)), 'was-threatened', state.playerId);

/** The score is the chance in percent that they say the gun isn't loaded. */
export function weighCallingBluff({ mind }: Npc, playerId: ContestantId): Verdict {
  const { base, boldPercent, calmPercent } = RULES.bluff;
  return judge([
    situation(base, 'doubts-the-gun', playerId),
    fromTrait(mind, 'bold', boldPercent),
    fromTrait(mind, 'calm', calmPercent),
  ]);
}

/** Whether someone who won't give in gets away rather than stand there. */
export function weighRunningOff(state: GameState, me: Npc): Verdict {
  const { reluctance, threatPercent, boldPercent, calmPercent, fearPercent } = RULES.running;
  return judge([
    situation(-reluctance, 'stands-ground', state.playerId),
    situation((threatTo(state, me) * threatPercent) / 100, 'outmatched', state.playerId),
    fromTrait(me.mind, 'bold', -boldPercent),
    fromTrait(me.mind, 'calm', -calmPercent),
    fromFear(state, me, fearPercent),
  ]);
}

/** Whether a companion of the player holds it against them that they threatened someone. */
export function weighMinding(state: GameState, me: Npc, victimId: ContestantId): Verdict {
  const { tolerance, fairness, generousPercent, honestPercent, caresAbout: cares } = RULES.minding;
  const { value } = me.mind;
  return judge([
    situation(-tolerance, 'used-to-company', state.playerId),
    { points: value === 'fairness' ? fairness : 0, reason: { type: 'value', value } },
    fromTrait(me.mind, 'generous', generousPercent),
    fromTrait(me.mind, 'honest', honestPercent),
    situation(caresAbout(me, victimId, state.time) ? cares : 0, 'cares-about', victimId),
  ]);
}
