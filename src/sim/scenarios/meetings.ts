import { CONFIG } from '../config.ts';
import { weighAnswering } from '../encounters.ts';
import { playerIn } from '../staging/basics.ts';
import { isFaceOff } from '../staging/meeting.ts';
import { bestWeapon } from '../violence.ts';
import { AGGRESSIVE, FEARFUL, TRUSTING } from './characters.ts';
import { attacks, isPeaceful, isWary, joins, talks, unarmed } from './dispositions.ts';
import { encounter, seenFirst, type Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

export const MEETINGS = {
  'meet-friendly': encounter('Meet: friendly', RULES.dayHours, {
    suits: (state, stranger) =>
      isPeaceful(state, stranger) &&
      talks(state, stranger) &&
      joins(state, stranger) &&
      weighAnswering(stranger, playerIn(state), 'name', state.time).isYes,
    characters: [{ base: 'protector', traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } }],
    isRight: isFaceOff,
  }),
  'meet-wary': encounter('Meet: wary', RULES.dayHours, {
    strangerNeeds: 'tinned-food',
    suits: (state, stranger) =>
      isWary(state, stranger) && !talks(state, stranger) && !joins(state, stranger),
    characters: [{ base: 'pacifist', traits: { ...FEARFUL, aggression: 60 }, value: 'family', goal: { kind: 'survive', target: null } }],
    isRight: isFaceOff,
  }),
  /**
   * Someone hostile attacks as soon as they notice the player, unless they think they would lose.
   * This one would attack the player, if it were not for the pistol.
   */
  'meet-hostile': encounter('Meet: hostile, armed', RULES.dayHours, {
    healthPercent: 100,
    strangerNeeds: 'knife',
    playerNeeds: 'pistol',
    suits: (state, stranger) =>
      bestWeapon(stranger) !== null &&
      attacks(state, stranger, unarmed(state)) &&
      !attacks(state, stranger, playerIn(state)),
    characters: AGGRESSIVE,
    isRight: isFaceOff,
  }),
  'meet-unaware': seenFirst('Meet: has not seen you', RULES.dayHours, { strangerDoes: { type: 'rest' } }),
  'seen-first-outdoors': seenFirst('Seen first: outdoors', RULES.dayHours, { strangerDoes: { type: 'rest' } }),
  'seen-first-busy': seenFirst('Seen first: busy', RULES.dayHours, { strangerNeeds: 'bread', strangerDoes: { type: 'eat' } }),
  'seen-first-hospital': seenFirst('Seen first: hospital', RULES.dayHours, { strangerDoes: { type: 'rest' }, room: 'stairs' }),
  'seen-first-asleep': seenFirst('Seen first: asleep', RULES.asleepHours, { strangerDoes: { type: 'sleep', hours: CONFIG.sleep.collapseHours } }),
} satisfies Record<string, Scenario>;
