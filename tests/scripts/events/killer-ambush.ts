import { CONFIG } from '../../../src/sim/config.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';

/** An example of an event in a file, for `npm run event`: someone who has killed before strikes from hiding. */
export default encounter('Killer: ambush', CONFIG.scenarios.dayHours, {
  isKiller: true,
  playerNeeds: 'pistol',
  suits: () => true,
  characters: [],
  isRight: ({ encounter }) => encounter?.fight?.isSurprise === true && encounter.fight.harm !== undefined,
});

export const actions = 'attack';
