import { CONFIG } from '../../../src/sim/config.ts';
import { KILLER } from '../../../src/sim/scenarios/characters.ts';
import { attacks } from '../../../src/sim/scenarios/dispositions.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';
import { playerIn } from '../../../src/sim/staging/basics.ts';
import { step } from '../../../src/sim/step.ts';
import type { GameState } from '../../../src/sim/types.ts';

/** Chance decides how many bullets hit. */
function burstHits(state: GameState): boolean {
  const result = step(state, { type: 'attack' });
  return result.ok && result.events.some((event) => event.type === 'struck' && event.by === 'you' && (event.hits ?? 0) > 1);
}

/** The player has an automatic gun, against someone who has not struck yet. */
export default encounter('Fight: automatic gun', CONFIG.scenarios.dayHours, {
  healthPercent: 100,
  playerNeeds: 'automatic',
  suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
  characters: [KILLER],
  isRight: (state) => state.encounter?.fight?.isSurprise === false && burstHits(state),
});

export const actions = 'attack';
