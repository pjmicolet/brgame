import {
  companionsView,
  encounterView,
  isShooter,
  weaponChoices,
  type CompanionView,
  type Contestant,
  type ContestantId,
  type GameState,
  type ItemType,
} from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { shortNameOf } from './companionText.ts';
import { directionOf, isConfirmKey } from './controls.ts';
import { personOf } from './encounterText.ts';
import { fightersIn } from './fightText.ts';
import { itemLabel } from './text.ts';

/** Turning on a companion: whom the player can turn to, the question before it, and what it led to. */

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

export interface CompanyEntry {
  type: 'talk' | 'attack';
  companion: ContestantId;
  label: string;
}

const isAsleepInView = ({ doing }: CompanionView): boolean => doing === 'sleeping';

/** Everything to be done with whoever is beside the player: talking comes first. */
export function companyEntries(state: GameState): CompanyEntry[] {
  const companions = companionsView(state);
  const talk = companions
    .filter(({ canTalk }) => canTalk)
    .map((one): CompanyEntry => ({ type: 'talk', companion: one.id, label: `Talk to ${shortNameOf(one)}` }));
  const attack = companions
    .filter(({ canAttack }) => canAttack)
    .map((one): CompanyEntry => ({
      type: 'attack',
      companion: one.id,
      label: `Attack ${shortNameOf(one)}${isAsleepInView(one) ? ' (asleep)' : ''}`,
    }));
  return [...talk, ...attack];
}

export interface AttackQuestion {
  /** What is asked, then what to know before answering. */
  lines: readonly string[];
  /** Going back comes first, and is what the question opens with. */
  options: readonly { label: string; weapon: ItemType | null | 'back' }[];
}

/** Null if they can no longer be attacked. */
export function attackQuestion(state: GameState, companion: ContestantId): AttackQuestion | null {
  const companions = companionsView(state);
  const victim = companions.find(({ id }) => id === companion);
  if (!victim?.canAttack) return null;
  const player = playerIn(state);
  const shotsOf = (weapon: ItemType | null) =>
    Math.max(0, ...player.items.filter(({ type }) => type === weapon).map(({ shots }) => shots ?? 0));
  const weapons = weaponChoices(player);
  const options = weapons.map((weapon) => {
    if (weapon === null) return { label: 'With bare hands', weapon };
    const name = itemLabel(weapon).toLowerCase();
    if (!isShooter(weapon)) return { label: `With the ${name}`, weapon };
    const shots = shotsOf(weapon);
    return { label: shots > 0 ? `Shoot with the ${name} (${shots})` : `Swing the empty ${name}`, weapon };
  });
  const isAsleep = isAsleepInView(victim);
  const canFire = weapons.some((weapon) => isShooter(weapon) && shotsOf(weapon) > 0);
  const who = shortNameOf(victim);
  const he = victim.sex === 'female' ? 'She' : 'He';
  const othersSleep = companions.some((one) => one.id !== companion && isAsleepInView(one));
  return {
    lines: [
      `Attack ${who}?`,
      isAsleep ? `${he} is asleep.` : `${he} is awake.`,
      ...(isAsleep && othersSleep ? [canFire ? 'A shot wakes everyone.' : 'The others may wake.'] : []),
    ],
    options: [{ label: 'Go back', weapon: 'back' }, ...options],
  };
}

export type AttackAnswer = { type: 'choose'; choice: number } | { type: 'back' } | { type: 'go-on' } | { type: 'wait' };

/** As for the other questions: a held or tapped key must not answer it, and the list does not go round. */
export function answerAttack(choice: number, count: number, { code, repeat }: KeyPress, waitFor: number): AttackAnswer | null {
  if (repeat) return null;
  if (code === 'Escape') return { type: 'back' };
  const direction = directionOf(code);
  if (waitFor > 0) return direction ? { type: 'wait' } : null;
  if (direction) {
    const by = direction === 'south' || direction === 'east' ? 1 : -1;
    return { type: 'choose', choice: Math.min(count - 1, Math.max(0, choice + by)) };
  }
  if (isConfirmKey(code)) return { type: choice === 0 ? 'back' : 'go-on' };
  return null;
}

const list = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** Who woke up, and who takes the player's side, when the player has turned on `victim`. */
export function describeTurning(before: GameState, after: GameState, victim: ContestantId): string {
  const sleepers = companionsView(before).filter(isAsleepInView);
  const woke = sleepers.filter(({ id }) => {
    const now = after.contestants[id] as Contestant;
    return now.health > 0 && now.death === null && now.activity?.action.type !== 'sleep';
  });
  const sides = (fightersIn(encounterView(after)) ?? []).filter(({ side, isYou }) => side === 'yours' && !isYou);
  // Whoever takes a side is told of as doing so, which says that they are awake.
  const woken = woke.filter(({ id }) => !sides.some((one) => one.id === id));
  const names = woken.map((one) => (one.name ? one.name.given : personOf(one).who));
  const said: string[] = [];
  if (names.length > 0) {
    // The one who was struck first.
    const order = [...woken].sort((a, b) => Number(b.id === victim) - Number(a.id === victim));
    const inOrder = order.map((one) => (one.name ? one.name.given : personOf(one).who));
    said.push(`${list(inOrder)} ${inOrder.length === 1 ? 'wakes' : 'wake up'}.`);
  }
  if (sides.length > 0) {
    const mates = sides.map((one) => (one.name ? one.name.given : personOf(one).who));
    said.push(`${list(mates)} ${mates.length === 1 ? 'takes' : 'take'} your side.`);
  }
  const text = said.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
