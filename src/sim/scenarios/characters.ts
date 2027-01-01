import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import type { Persona } from '../staging/basics.ts';
import type { Traits } from '../types.ts';

export const TRUSTING: Traits = { empathy: 100, aggression: 35, determinism: 65, temptation: 45 };
export const FEARFUL: Traits = { empathy: 0, aggression: 40, determinism: 0, temptation: 0 };
const RUTHLESS: Traits = { empathy: 10, aggression: 85, determinism: 85, temptation: 90 };

/** Would travel with the player if asked. */
export const DEVOTED = { base: 'protector', traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } } as const;

const VIOLENT_PAST = { kind: 'violent-past', who: null, to: null, how: 'suffered', time: -hoursToTicks(CONFIG.experiences.hardening.sinksInHours), hardening: 100 } as const;

/** Attacks on sight rather than threaten anyone. */
export const KILLER = { base: 'hothead', traits: RUTHLESS, value: 'own-life', goal: { kind: 'survive', target: null }, violentPast: VIOLENT_PAST } as const;

/** From someone who would attack almost anyone to someone who only just would. */
export const AGGRESSIVE = [10, 40, 70, 95].flatMap((empathy) =>
  Array.from({ length: 19 }, (_, i) => ({
    base: 'hothead',
    traits: { ...RUTHLESS, empathy, aggression: 90 - 5 * i },
    value: 'family',
    goal: { kind: 'survive', target: null },
  }) as const),
);

/** Hard, but ready to talk. */
export const TOUGH: readonly Persona[] = [
  { base: 'ordinary', traits: { empathy: 50, aggression: 70, determinism: 70, temptation: 30 }, value: 'own-life', goal: { kind: 'truth', target: null } },
  { base: 'ordinary', traits: { empathy: 50, aggression: 50, determinism: 70, temptation: 25 }, value: 'family', goal: { kind: 'truth', target: null } },
  { base: 'ordinary', traits: { empathy: 55, aggression: 40, determinism: 75, temptation: 20 }, value: 'fairness', goal: { kind: 'company', target: null } },
];

export const LOYAL = { base: 'protector', traits: { empathy: 65, aggression: 60, determinism: 85, temptation: 30 }, value: 'fairness', goal: { kind: 'company', target: null } } as const;
export const TIMID = { base: 'frightened', traits: { empathy: 45, aggression: 25, determinism: 0, temptation: 40 }, value: 'own-life', goal: { kind: 'home', target: null } } as const;
