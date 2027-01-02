import { CONFIG } from '../../../src/sim/config.ts';
import { qualityOf, refusesToKill } from '../../../src/sim/qualities.ts';
import { wantsWords } from '../../../src/sim/revenge/words.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';
import { goalOf } from '../../../src/sim/staging/basics.ts';

/** Someone who is after the player, but hates killing and can be talked out of it. */
export default encounter('Hunted: can be talked round', CONFIG.scenarios.grudge.hours, {
  hasGrudge: true,
  suits: (state, stranger) => refusesToKill(stranger.mind) && qualityOf(stranger.mind, 'empathy') >= 90 && wantsWords(state, stranger.id),
  characters: [35, 50, 65].map((aggression) => ({
    base: 'pacifist',
    traits: { empathy: 100, aggression, determinism: 100, temptation: 20 },
    value: 'family',
    goal: goalOf('leave', null, 'answers'),
  })),
  isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
});

export const actions = 'talk say:say-sorry say:offer-hunter-weapon say:give-my-word';
