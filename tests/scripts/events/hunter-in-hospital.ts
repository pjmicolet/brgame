import { CONFIG } from '../../../src/sim/config.ts';
import { KILLER } from '../../../src/sim/scenarios/characters.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';
import { step } from '../../../src/sim/step.ts';
import type { GameState } from '../../../src/sim/types.ts';

/** Chance decides, and someone after the player nearly always looks up. */
function slipsAway(state: GameState): boolean {
  const result = step(state, { type: 'slip-away' });
  return state.encounter?.stage === 'spotted' && result.ok && result.events.some(({ type }) => type === 'encounter-over');
}

/** Someone who is after the player rests in the same room of the hospital, and has not seen them. */
export default encounter('Hunted: in the hospital', CONFIG.scenarios.grudge.hours, {
  hasGrudge: true,
  room: 'stairs',
  strangerDoes: { type: 'rest' },
  suits: () => true,
  characters: [KILLER],
  isRight: slipsAway,
});

export const actions = 'slip-away';
