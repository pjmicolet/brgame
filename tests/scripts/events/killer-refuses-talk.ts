import { CONFIG } from '../../../src/sim/config.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';
import { isFaceOff } from '../../../src/sim/staging/meeting.ts';

/** A killer who is too badly hurt to attack, and still will not talk. */
export default encounter('Killer: will not talk', CONFIG.scenarios.dayHours, {
  isKiller: true,
  healthPercent: 20,
  suits: () => true,
  characters: [],
  isRight: isFaceOff,
});

export const actions = 'talk';
