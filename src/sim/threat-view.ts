import { weaponSeenOn } from './demanding.ts';
import { readingOf } from './demeanour.ts';
import { foodOf, type Npc } from './factors.ts';
import { gunShownTo } from './threats.ts';
import type { Contestant, EncounterAction, EncounterView, GameState, ItemType, Threat } from './types.ts';
import { bestWeapon } from './violence.ts';

/** What the player sees of someone who threatens them, and how they can answer. */

/** Whoever threatens the player with a gun holds it up, even if it is empty and they have something better. */
export function weaponShown({ encounter, contestants, playerId }: GameState, other: Contestant): ItemType | null {
  const gun = encounter?.threat ? gunShownTo(contestants[playerId] as Contestant, other) : null;
  return gun ?? bestWeapon(other);
}

export const viewThreat = (state: GameState, { demand, text, looks }: Threat, other: Npc): NonNullable<EncounterView['threat']> => ({
  demand,
  text,
  reading: looks > 0 ? readingOf(state, other, state.contestants[state.playerId] as Contestant) : null,
});

/** Only what is true can be said, so nobody can claim to have nothing who has it. */
export function answersToThreat({ encounter, contestants, playerId }: GameState): EncounterAction[] {
  const me = contestants[playerId] as Contestant;
  const other = contestants[encounter?.other ?? -1] as Contestant;
  const hasIt = encounter?.threat?.demand === 'food' ? foodOf(me) > 0 : weaponSeenOn(other, me) !== null;
  return [
    { type: hasIt ? 'hand-over' : 'have-nothing' },
    { type: 'refuse' },
    ...(gunShownTo(me, other) === null ? [] : [{ type: 'call-bluff' } as const]),
    { type: 'analyse' },
    { type: 'attack' },
    { type: 'flee' },
  ];
}
