import { CONFIG } from '../config.ts';
import { mannerOf } from '../facts.ts';
import { refusesToKill } from '../judge.ts';
import { wantsToAsk } from '../revenge/asking.ts';
import { wantsWords } from '../revenge/words.ts';
import { playerIn, type Persona } from '../staging/basics.ts';
import { setHunter } from '../staging/hunters.ts';
import type { GameState, Mind } from '../types.ts';
import { wantsToWarn } from '../warnings.ts';
import { DEVOTED, KILLER, TRUSTING } from './characters.ts';
import { attacks, comesAlong, isPeaceful, talks } from './dispositions.ts';
import { act, askAlong } from './player-turns.ts';
import { encounter, type Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

/** Bold enough to come after someone, and decent enough to talk first. */
const HONOURABLE: readonly Persona[] = [
  { traits: { loyal: 60, generous: 75, bold: 75, calm: 75, trusting: 65, honest: 85 }, value: 'fairness', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 60, generous: 75, bold: 90, calm: 85, trusting: 65, honest: 85 }, value: 'fairness', goal: { kind: 'truth', target: null } },
];

/** Decent enough to talk first, and not bold enough to attack someone with a gun. But easily angered. */
const HESITANT: readonly Persona[] = [
  { traits: { loyal: 60, generous: 75, bold: 45, calm: 15, trusting: 65, honest: 100 }, value: 'fairness', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 60, generous: 90, bold: 35, calm: 15, trusting: 75, honest: 100 }, value: 'fairness', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 95, generous: 100, bold: 35, calm: 15, trusting: 95, honest: 100 }, value: 'fairness', goal: { kind: 'truth', target: null } },
];

/** They want revenge, but not badly enough to refuse an apology for ever. */
const GENTLE: readonly Persona[] = [
  { traits: { loyal: 80, generous: 85, bold: 70, calm: 90, trusting: 75, honest: 85 }, value: 'no-killing', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 90, generous: 85, bold: 90, calm: 90, trusting: 75, honest: 85 }, value: 'no-killing', goal: { kind: 'truth', target: null } },
];

/** Someone whom the player attacked and hurt earlier in the day, and who has come after them since. */
const hunted = (label: string, how: 'far' | 'near'): Scenario => ({
  label,
  hours: RULES.grudge.hours,
  needs: 2,
  set: (draft, rng) => setHunter(draft, rng, how, [KILLER]),
});

/** Someone who talked with the player before about what they did, and got no answer that they could live with. */
const returns = (label: string, characters: readonly Persona[], suits: (mind: Mind) => boolean): Scenario => ({
  ...encounter(label, RULES.grudge.hours, {
    hasGrudge: true,
    hasTalked: ['own-up', 'what-do-you-want', 'let-it-end'],
    playerNeeds: 'pistol',
    suits: (state, stranger) => wantsWords(state, stranger.id) && suits(stranger.mind),
    characters,
    isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
  }),
  then: (state) => act(state, { type: 'talk' }),
});

/** Someone would call out their warning as they meet. Here they keep it for later. */
function unsaid(state: GameState): GameState {
  const { called: _, ...met } = state.encounter as NonNullable<GameState['encounter']>;
  return { ...state, encounter: met, warnings: [], history: state.history.filter(({ type }) => type !== 'warned') };
}

export const REVENGE = {
  'hunted-far': hunted('Hunted: far away', 'far'),
  'hunted-near': hunted('Hunted: close by', 'near'),
  'hunted-met': encounter('Hunted: face to face', RULES.grudge.hours, {
    hasGrudge: true,
    playerNeeds: 'knife',
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)) && !wantsWords(state, stranger.id),
    characters: [KILLER],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  }),
  /** Someone who is after the player hears them out first. */
  'hunter-talks': encounter('Hunted: wants to talk', RULES.grudge.hours, {
    hasGrudge: true,
    suits: (state, stranger) => wantsWords(state, stranger.id),
    characters: HONOURABLE,
    isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
  }),
  'hunter-returns': returns('Hunted: talks again', HESITANT, (mind) => !refusesToKill(mind)),
  'hunter-returns-harmless': returns('Hunted: again, harmless', GENTLE, refusesToKill),
  'hunter-asks': {
    ...encounter('Asked about someone', RULES.grudge.hours, {
      healthPercent: 100,
      isAfterOther: true,
      suits: (state, stranger) => isPeaceful(state, stranger) && talks(state, stranger) && wantsToAsk(state, stranger.id, state.playerId),
      characters: HONOURABLE,
      isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
    }),
    needs: 3,
  },
  'warned-stranger': {
    ...encounter('Warned: by a stranger', RULES.grudge.hours, {
      healthPercent: 100,
      wasAsked: true,
      suits: (state, stranger) =>
        isPeaceful(state, stranger) && talks(state, stranger) && mannerOf(stranger, state.time) === 'friendly',
      characters: [{ traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } }],
      isRight: ({ encounter }) => encounter?.stage === 'face-off',
    }),
    needs: 3,
    then: (state) => act(unsaid(state), { type: 'talk' }),
  },
  /** They call out to the player as they meet. */
  'meet-warner': {
    ...encounter('Warned: called out to', RULES.grudge.hours, {
      healthPercent: 100,
      wasAsked: true,
      suits: (state, stranger) => isPeaceful(state, stranger) && wantsToWarn(state, stranger.id) !== null,
      characters: [
        { traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } },
        { traits: { ...TRUSTING, bold: 90, calm: 95, generous: 100, trusting: 100, honest: 100 }, value: 'no-killing', goal: { kind: 'company', target: null } },
      ],
      isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.called !== undefined,
    }),
    needs: 3,
  },
  /** They say it as soon as the player has done anything. */
  'warned-companion': {
    ...encounter('Warned: by a companion', RULES.grudge.hours, {
      healthPercent: 100,
      wasAsked: true,
      suits: comesAlong,
      characters: [DEVOTED],
      isRight: ({ encounter }) => encounter?.stage === 'face-off',
    }),
    needs: 3,
    then: (state) => askAlong(act(unsaid(state), { type: 'talk' })),
  },
} satisfies Record<string, Scenario>;
