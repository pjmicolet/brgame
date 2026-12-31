import { CONFIG } from '../../../src/sim/config.ts';
import { accusationOf } from '../../../src/sim/facts.ts';
import { wantsWords } from '../../../src/sim/revenge/words.ts';
import { KILLER, LOYAL } from '../../../src/sim/scenarios/characters.ts';
import { attacks } from '../../../src/sim/scenarios/dispositions.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';
import { playerIn } from '../../../src/sim/staging/basics.ts';

/** Someone who is after the player finds them, and both have a companion. */
export default {
  ...encounter('Hunted: two on two', CONFIG.scenarios.grudge.hours, {
    hasGrudge: true,
    playerNeeds: 'knife',
    company: { player: [LOYAL], stranger: [KILLER] },
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)) && !wantsWords(state, stranger.id),
    characters: [KILLER],
    isRight: (state) => state.encounter?.fight?.isSurprise === false && accusationOf(state, state.encounter.other) !== null,
  }),
  needs: 4,
};

export const actions = 'attack';
