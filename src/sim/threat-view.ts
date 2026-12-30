import { readingOf } from './demeanour.ts';
import { foodOf, type Npc } from './factors.ts';
import { gunShownTo } from './threats.ts';
import type { Contestant, EncounterAction, EncounterView, GameState, Threat } from './types.ts';
import { weaponSeenOn } from './violence.ts';

/** What the player sees of someone who threatens them, and how they can answer. */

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
