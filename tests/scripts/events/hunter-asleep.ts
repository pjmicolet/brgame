import { CONFIG } from '../../../src/sim/config.ts';
import { KILLER } from '../../../src/sim/scenarios/characters.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';

/** The player comes across someone who is after them, fast asleep. */
export default encounter('Hunted: asleep', CONFIG.scenarios.asleepHours, {
  hasGrudge: true,
  strangerDoes: { type: 'sleep', hours: CONFIG.sleep.collapseHours },
  suits: () => true,
  characters: [KILLER],
  isRight: ({ encounter }) => encounter?.stage === 'spotted',
});

export const actions = 'attack';
