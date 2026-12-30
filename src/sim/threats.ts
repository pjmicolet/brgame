import { conditionOf } from './appearance.ts';
import { isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { isAsleep, isHungry, type Npc } from './factors.ts';
import { feelingToward, memoryStrength } from './feelings.ts';
import { companionsInSight } from './groups.ts';
import { asSeenBy } from './gun-looks.ts';
import { isGun } from './items.ts';
import { fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { caresAbout } from './siding.ts';
import type { Contestant, ContestantId, Demand, GameState, Impression, ItemType } from './types.ts';
import { situation } from './violence.ts';

/** How threatening one person is to another, and what that makes of them. */

const RULES = CONFIG.threats;

/** How dangerous the weapons of someone make them look. */
export function lookOf({ items }: Contestant): number {
  const looks: Partial<Record<ItemType, number>> = RULES.looks;
  return Math.max(0, ...items.map(({ type, shots }) => (isGun(type) && shots === 0 ? RULES.emptyGun : (looks[type] ?? 0))));
}

function menaceOf(state: GameState, one: Contestant): number {
  const company = companionsInSight(state, one.id).filter((mate) => !isAsleep(mate)).length;
  return lookOf(one) + company * RULES.perCompanion - RULES.hurt[conditionOf(one)];
}

/** How much more dangerous `by` looks to someone than they are themselves, going by `myLooks`. */
function threatTo(state: GameState, me: Contestant, by: Contestant, myLooks = me): number {
  const threat = menaceOf(state, asSeenBy(me, by)) - menaceOf(state, myLooks);
  if (threat <= 0 || !me.mind) return threat;
  const lost = Math.min(1, memoryStrength(me.mind, 'backed-down', by.id, state.time)) * (100 - RULES.backedDownPercent);
  return (threat * (100 - lost)) / 100;
}

/** The same as far as `by` can tell, who takes the gun of the other to be loaded. */
export const threatShownTo = (state: GameState, me: Contestant, by: Contestant): number =>
  threatTo(state, me, by, asSeenBy(by, me));

/** What `by` can see beforehand of what a threat would do. */
export function impressionOn(state: GameState, me: Npc, by: Contestant): Impression {
  if (me.isKiller) return 'unimpressed';
  const threat = threatShownTo(state, me, by);
  const { uneasyFrom, frightenedFrom } = RULES.hints;
  if (threat >= frightenedFrom) return 'frightened';
  return threat >= uneasyFrom ? 'uneasy' : 'unimpressed';
}

export const loadedGunOf = ({ items }: Contestant): ItemType | null =>
  items.find(({ type, shots }) => isGun(type) && shots !== 0)?.type ?? null;

/** The gun that someone believes the other can fire: one that is loaded, if there is any. */
export const gunShownTo = (me: Contestant, other: Contestant): ItemType | null =>
  loadedGunOf(other) ?? loadedGunOf(asSeenBy(me, other));

export const fromFear = ({ mind }: Npc, toward: ContestantId, now: number, percent: number): Factor => ({
  points: (feelingToward(mind, toward, now).fear * percent) / 100,
  reason: { type: 'feeling', feeling: 'fear', isHigh: true, toward },
});

export function weighGivingIn(state: GameState, me: Npc, by: Contestant, demand: Demand, isProvedLoaded: boolean): Verdict {
  const rules = RULES.givingIn;
  const { time, killings } = state;
  const threat = threatTo(state, me, by);
  const isKnownToKill = killings.some((one) => one.by === by.id && one.knownTo.includes(me.id));
  const hunger = isStarving(me, time) ? rules.starving : isHungry(me, time) ? rules.hungry : 0;
  return judge([
    situation(-rules.reluctance[demand], 'stands-ground', by.id),
    situation(threat, threat > 0 ? 'outmatched' : 'not-impressed', by.id),
    fromTrait(me.mind, 'bold', -rules.boldPercent),
    fromTrait(me.mind, 'calm', -rules.calmPercent),
    fromFear(me, by.id, time, rules.fearPercent),
    situation(isKnownToKill ? rules.knownToKill : 0, 'known-to-kill', by.id),
    { points: demand === 'food' ? -hunger : 0, reason: { type: 'need', need: 'hungry' } },
    situation(-rules.askedAgain * strainOf(me, by.id, time), 'asked-again', by.id),
    situation(isProvedLoaded ? rules.provedLoaded : 0, 'proved-loaded', by.id),
  ]);
}

const strainOf = ({ mind }: Npc, by: ContestantId, now: number): number =>
  memoryStrength(mind, 'threatened', by, now);

/** How far being threatened drives someone to attack. */
export const fromProvocation = (me: Npc, by: ContestantId, now: number): Factor =>
  situation(RULES.provoked * (1 + strainOf(me, by, now)), 'was-threatened', by);

/** The score is the chance in percent that they say the gun isn't loaded. */
export function weighCallingBluff({ mind }: Npc, by: ContestantId): Verdict {
  const { base, boldPercent, calmPercent } = RULES.bluff;
  return judge([
    situation(base, 'doubts-the-gun', by),
    fromTrait(mind, 'bold', boldPercent),
    fromTrait(mind, 'calm', calmPercent),
  ]);
}

/** Whether someone who won't give in gets away rather than stand there. */
export function weighRunningOff(state: GameState, me: Npc, by: Contestant): Verdict {
  const { reluctance, threatPercent, boldPercent, calmPercent, fearPercent } = RULES.running;
  return judge([
    situation(-reluctance, 'stands-ground', by.id),
    situation((threatTo(state, me, by) * threatPercent) / 100, 'outmatched', by.id),
    fromTrait(me.mind, 'bold', -boldPercent),
    fromTrait(me.mind, 'calm', -calmPercent),
    fromFear(me, by.id, state.time, fearPercent),
  ]);
}

/** Whether a companion of `by` holds it against them that they threatened someone. */
export function weighMinding(state: GameState, me: Npc, by: ContestantId, victimId: ContestantId): Verdict {
  const { tolerance, fairness, generousPercent, honestPercent, caresAbout: cares } = RULES.minding;
  const { value } = me.mind;
  return judge([
    situation(-tolerance, 'used-to-company', by),
    { points: value === 'fairness' ? fairness : 0, reason: { type: 'value', value } },
    fromTrait(me.mind, 'generous', generousPercent),
    fromTrait(me.mind, 'honest', honestPercent),
    situation(caresAbout(me, victimId, state.time) ? cares : 0, 'cares-about', victimId),
  ]);
}
