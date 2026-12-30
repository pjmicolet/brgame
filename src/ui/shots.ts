import {
  encounterView,
  isShooter,
  type ContestantEvent,
  type GameState,
  type ItemType,
} from '../sim/index.ts';
import { itemLabel } from './text.ts';

/** Words for shots from guns and crossbows, which must never read like blows. */

interface Fired {
  by: number;
  /** At the player, or at someone else. */
  atYou: boolean;
  weapon: ItemType | null;
  isEmpty: boolean;
}

/** A blow from either of the two events it comes as, as far as telling who fired goes. */
function firedBy(event: ContestantEvent, playerId: number): Fired | null {
  if (event.type === 'struck') {
    const { weapon, isEmpty, otherId } = event;
    return { by: event.by === 'you' ? playerId : otherId, atYou: event.by === 'them', weapon, isEmpty };
  }
  if (event.type !== 'deed' || event.deed !== 'struck') return null;
  const { by, target, weapon, isEmpty } = event;
  return { by, atYou: target === playerId, weapon, isEmpty };
}

/**
 * Whether this blow was a shot, and not an empty gun or crossbow used as a club. A shot leaves some
 * in it, or is the last one, or comes before the last one in the same step. `events` are the step's.
 */
export function isShot(event: ContestantEvent, after: GameState, events: readonly ContestantEvent[]): boolean {
  const blow = firedBy(event, after.playerId);
  if (!blow || !isShooter(blow.weapon)) return false;
  const held = after.contestants[blow.by]?.items.filter(({ type }) => type === blow.weapon) ?? [];
  if (blow.isEmpty || held.length === 0 || held.some(({ shots }) => (shots ?? 0) > 0)) return true;
  return events.slice(events.indexOf(event) + 1).some((later) => {
    const next = firedBy(later, after.playerId);
    return next !== null && next.by === blow.by && next.weapon === blow.weapon && next.isEmpty;
  });
}

/** The last blow that someone aimed at the player with this. */
const lastBlowAtYou = (by: number, weapon: ItemType | null, playerId: number, events: readonly ContestantEvent[]) =>
  events.findLast((event) => {
    const blow = firedBy(event, playerId);
    return blow !== null && blow.atYou && blow.by === by && blow.weapon === weapon;
  });

/** Whether the player was killed with a gun or crossbow used as a club. */
export function wasClubbed(after: GameState, events: readonly ContestantEvent[]): boolean {
  const death = events.find((event) => event.type === 'died' && event.contestantId === after.playerId);
  if (death?.type !== 'died' || death.by === undefined || !isShooter(death.weapon ?? null)) return false;
  const blow = lastBlowAtYou(death.by, death.weapon ?? null, after.playerId, events);
  return blow !== undefined && !isShot(blow, after, events);
}

/** What the first blow of a surprise attack on the player is fired from, if it is a shot. */
export function openingShot(after: GameState, events: readonly ContestantEvent[]): 'gun' | 'crossbow' | null {
  const started = events.find((event) => event.type === 'fight-started');
  if (started?.type !== 'fight-started' || started.by !== 'them' || !started.isSurprise) return null;
  const first = events.find((event) => {
    const blow = firedBy(event, after.playerId);
    return blow !== null && blow.atYou && blow.by === started.otherId;
  });
  if (!first || !isShot(first, after, events)) return null;
  return firedBy(first, after.playerId)?.weapon === 'crossbow' ? 'crossbow' : 'gun';
}

/** The health the player had right after this, going back from what they have at the end. */
export function healthAfter(event: ContestantEvent, after: GameState, events: readonly ContestantEvent[]): number {
  const from = events.indexOf(event);
  const later = from < 0 ? [] : events.slice(from + 1);
  const lost = later.reduce((sum, one) => sum + (one.type === 'struck' && one.by === 'them' ? (one.damage ?? 0) : 0), 0);
  return (after.contestants[after.playerId]?.health ?? 0) + lost;
}

/** Turns over from one round to the next, so that the same words don't come twice running. */
export const variantSeed = (before: GameState, after: GameState, by: number): number =>
  by + (encounterView(after)?.fight?.round ?? (encounterView(before)?.fight?.round ?? 0) + 1);

export const pick = <T>(variants: readonly [T, ...T[]], seed: number): T => variants[seed % variants.length] ?? variants[0];

interface Shot {
  weapon: ItemType | null;
  /** How to speak of who fires, such as "the man". */
  who: string;
  /** "you", or how to speak of whom it is aimed at. */
  whom: string;
  /** Only there for a burst: how many of its bullets hit. */
  hits: number | undefined;
  seed: number;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A shot that hits, without a full stop, so that what it cost can follow. */
export function describeHit({ weapon, who, whom, hits, seed }: Shot): string {
  const [Who, gun] = [capital(who), weapon === null ? 'gun' : itemLabel(weapon).toLowerCase()];
  const you = whom === 'you';
  if (weapon === 'crossbow') {
    return pick([`${Who} shoots ${whom} with a bolt from the ${gun}`, `A bolt from ${who}'s ${gun} hits ${whom}`], seed);
  }
  if (hits !== undefined) {
    return pick([`BRRAK! ${Who} sprays ${whom} with the ${gun}`, `${Who} fires a burst from the ${gun} into ${whom}`], seed);
  }
  return pick([
    `BANG! ${Who} shoots ${whom} with the ${gun}`,
    `A shot from ${who}'s ${gun} hits ${whom}`,
    you ? `${Who} fires the ${gun}, and you are hit` : `${Who} fires the ${gun} and hits ${whom}`,
  ], seed);
}

export function describeMiss({ weapon, who, whom, hits, seed }: Shot): string {
  const [Who, gun] = [capital(who), weapon === null ? 'gun' : itemLabel(weapon).toLowerCase()];
  if (weapon === 'crossbow') {
    return pick([`${Who} shoots a bolt at ${whom} from the ${gun} and misses.`, `A bolt from ${who}'s ${gun} flies past ${whom}.`], seed);
  }
  if (hits !== undefined) {
    return pick([
      `BRRAK! ${Who} fires a burst from the ${gun} at ${whom}. Every bullet misses.`,
      `Bullets from ${who}'s ${gun} tear past ${whom}. None hits.`,
    ], seed);
  }
  return pick([
    `BANG! ${Who} fires the ${gun} at ${whom} and misses.`,
    `${Who} shoots at ${whom} with the ${gun}. The bullet goes wide.`,
    `A shot from ${who}'s ${gun} cracks past ${whom}. Missed.`,
  ], seed);
}

/** What the player is told of being killed by a shot. Empty for anything else. */
export function describeShotDead(
  { by, weapon }: Extract<ContestantEvent, { type: 'died' }>,
  after: GameState,
  events: readonly ContestantEvent[],
): string {
  if (by === undefined || !isShooter(weapon ?? null)) return '';
  const blow = lastBlowAtYou(by, weapon ?? null, after.playerId, events);
  if (blow && !isShot(blow, after, events)) return '';
  return weapon === 'crossbow' ? 'A bolt has killed you. You are dead.' : 'You have been shot dead.';
}
