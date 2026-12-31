import { CONFIG } from '../../../src/sim/config.ts';
import { wantsWords } from '../../../src/sim/revenge/words.ts';
import { encounter } from '../../../src/sim/scenarios/scenario.ts';

/** Someone who is after the player, but hates killing and can be talked out of it. */
export default encounter('Hunted: can be talked round', CONFIG.scenarios.grudge.hours, {
  hasGrudge: true,
  suits: (state, stranger) => stranger.mind.value === 'no-killing' && stranger.mind.traits.generous >= 90 && wantsWords(state, stranger.id),
  characters: [60, 75, 90].map((bold) => ({
    traits: { loyal: 60, generous: 100, bold, calm: 100, trusting: 95, honest: 95 },
    value: 'no-killing',
    goal: { kind: 'truth', target: null },
  })),
  isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
});

export const actions = 'talk say:say-sorry say:offer-hunter-weapon say:give-my-word';
