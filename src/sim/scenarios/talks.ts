import { CONFIG } from '../config.ts';
import { newTalk, weighAsking } from '../conversation.ts';
import type { Manner } from '../dialogue/types.ts';
import { insistenceWith, mannerOf } from '../facts.ts';
import type { Persona } from '../staging/basics.ts';
import { isFaceOff, type Meeting } from '../staging/meeting.ts';
import { DEVOTED, TOUGH, TRUSTING } from './characters.ts';
import { comesAlong, isPeaceful, talks } from './dispositions.ts';
import { act, askAlong } from './player-turns.ts';
import { encounter, type Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

/** They talk to strangers, but would rather go their own way. */
const RESERVED: readonly Persona[] = [
  { base: 'ordinary', traits: { empathy: 40, aggression: 35, determinism: 70, temptation: 25 }, value: 'own-life', goal: { kind: 'truth', target: null } },
  { base: 'pacifist', traits: { empathy: 55, aggression: 30, determinism: 75, temptation: 35 }, value: 'family', goal: { kind: 'truth', target: null } },
];

/** Someone the player is talking to already, who comes across in a certain way. */
const talk = (label: string, manner: Manner, characters: readonly Persona[], needs = 2): Scenario => ({
  ...encounter(label, RULES.dayHours, {
    ...(manner === 'grieving' && { isMourning: true }),
    healthPercent: 100,
    suits: (state, stranger) =>
      isPeaceful(state, stranger) && talks(state, stranger) && mannerOf(stranger, state.time) === manner,
    characters,
    isRight: isFaceOff,
  }),
  needs,
  then: (state) => act(state, { type: 'talk' }),
});

/** Someone who is looking for a person they know. */
const seeker = (label: string, meeting: Pick<Meeting, 'seeks'> & Partial<Meeting>): Scenario => ({
  ...encounter(label, RULES.dayHours, {
    healthPercent: 100,
    suits: (state, stranger) => isPeaceful(state, stranger) && talks(state, stranger),
    characters: [
      { base: 'ordinary', traits: TRUSTING, value: 'family', goal: { kind: 'company', target: null } },
      { base: 'pacifist', traits: TRUSTING, value: 'family', goal: { kind: 'company', target: null } },
    ],
    isRight: isFaceOff,
    ...meeting,
  }),
  needs: 3,
});

export const TALKS = {
  'meet-seeker': seeker('Meet: looking for someone', { seeks: RULES.soughtFar }),
  'meet-refused': encounter('Meet: said no a while ago', RULES.dayHours, {
    healthPercent: 100,
    hasRefused: true,
    suits: (state, stranger) =>
      isPeaceful(state, stranger) && talks(state, stranger) && insistenceWith(state, stranger.id).isInsisting,
    characters: [...RESERVED, ...TOUGH],
    isRight: isFaceOff,
  }),
  'meet-with-news': seeker('Meet: with bad news', { seeks: null }),
  'with-seeker': {
    ...seeker('Companion on a search', {
      seeks: RULES.soughtNear,
      suits: (state, stranger) =>
        isPeaceful(state, stranger) &&
        talks(state, stranger) &&
        // Taking an interest in whom they look for makes up for the rest.
        weighAsking(state, stranger, newTalk('stranger')).score >= RULES.nearlyJoins,
    }),
    then: (state) =>
      ['just-talk', 'ask-goal', 'offer-help', 'take-favour', 'look-together'].reduce(
        (now, line) => act(now, { type: 'say', line }),
        act(state, { type: 'talk' }),
      ),
  },
  'talk-frightened': talk('Talk: frightened', 'frightened', [
    { base: 'pacifist', traits: { empathy: 60, aggression: 35, determinism: 15, temptation: 35 }, value: 'family', goal: { kind: 'home', target: null } },
    { base: 'pacifist', traits: { empathy: 80, aggression: 30, determinism: 35, temptation: 60 }, value: 'family', goal: { kind: 'company', target: null } },
  ]),
  'talk-friendly': talk('Talk: friendly', 'friendly', [
    { base: 'protector', traits: { ...TRUSTING, empathy: 80 }, value: 'fairness', goal: { kind: 'company', target: null } },
  ]),
  // Those further down are less likely to attack, or more likely to talk.
  'talk-hard': talk('Talk: hard', 'hard', TOUGH),
  'talk-grieving': talk(
    'Talk: grieving',
    'grieving',
    [
      { base: 'ordinary', traits: { empathy: 60, aggression: 45, determinism: 55, temptation: 35 }, value: 'family', goal: { kind: 'home', target: null } },
      { base: 'pacifist', traits: { empathy: 85, aggression: 35, determinism: 55, temptation: 60 }, value: 'family', goal: { kind: 'truth', target: null } },
    ],
    3,
  ),
  'with-companion': {
    ...encounter('With a companion', RULES.dayHours, {
      suits: comesAlong,
      characters: [DEVOTED],
      isRight: isFaceOff,
    }),
    then: (state) => askAlong(act(state, { type: 'talk' })),
  },
} satisfies Record<string, Scenario>;
