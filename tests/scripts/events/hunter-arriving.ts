import { hoursToTicks } from '../../../src/sim/clock.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { DIRECTIONS, nextTile, turned } from '../../../src/sim/directions.ts';
import { isWalkable, terrainAt } from '../../../src/sim/map.ts';
import { deriveRng, RNG_STREAM } from '../../../src/sim/rng.ts';
import { KILLER } from '../../../src/sim/scenarios/characters.ts';
import { REVENGE } from '../../../src/sim/scenarios/revenge.ts';
import type { Scenario } from '../../../src/sim/scenarios/scenario.ts';
import { bring, change, giveCharacter, playerIn } from '../../../src/sim/staging/basics.ts';
import { copyState, step } from '../../../src/sim/step.ts';
import type { Action, Contestant, DraftState } from '../../../src/sim/types.ts';

/** Someone who is after the player walks onto their tile after this many hours, and attacks them in the middle of what they do. */
export const hunterArrives = (label: string, inHours: number, player: (one: Contestant) => Partial<Contestant>, action: Action): Scenario => ({
  ...REVENGE['hunted-near'],
  label,
  set: (draft, rng) => {
    const staged = REVENGE['hunted-near'].set(draft, rng);
    change(staged, staged.playerId, player(playerIn(staged)));
    sendToPlayer(staged, inHours);
    return withLuck(staged, action);
  },
});

/** Chance decides whether they notice the player. */
function withLuck(staged: DraftState, action: Action): DraftState {
  for (let i = 0; i < CONFIG.scenarios.attempts; i++) {
    const attempt = copyState(staged);
    attempt.rng = deriveRng(staged.seed, RNG_STREAM.scenarios, 1, i);
    const result = step(attempt, action);
    if (result.ok && ['interrupted', 'fight-started'].every((type) => result.events.some((event) => event.type === type))) return attempt;
  }
  throw new Error(`Seed ${staged.seed}: nobody interrupts the player`);
}

function sendToPlayer(draft: DraftState, inHours: number): void {
  const { position } = playerIn(draft);
  const hunter = draft.contestants.find(({ mind }) => mind?.goal?.target === draft.playerId);
  const side = DIRECTIONS.find((direction) => isWalkable(terrainAt(draft.map, nextTile(position, direction))));
  if (!hunter || !side) throw new Error(`Seed ${draft.seed}: nobody can walk up to the player`);
  giveCharacter(draft, hunter.id, KILLER);
  bring(draft, hunter.id, nextTile(position, side));
  const action = { type: 'move', direction: turned(side, 2) } as const;
  change(draft, hunter.id, { activity: { action, startedAt: draft.time, endsAt: draft.time + hoursToTicks(inHours) } });
}
