import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import type { Persona } from '../staging/basics.ts';
import type { Traits } from '../types.ts';

export const TRUSTING: Traits = { loyal: 70, generous: 85, bold: 50, calm: 75, trusting: 95, honest: 90 };
export const FEARFUL: Traits = { loyal: 40, generous: 35, bold: 15, calm: 15, trusting: 5, honest: 40 };
const RUTHLESS: Traits = { loyal: 20, generous: 5, bold: 95, calm: 60, trusting: 5, honest: 10 };

/** Would travel with the player if asked. */
export const DEVOTED = { traits: { ...TRUSTING, loyal: 90 }, value: 'fairness', goal: { kind: 'company', target: null } } as const;

const VIOLENT_PAST = { kind: 'violent-past', who: null, to: null, how: 'suffered', time: -hoursToTicks(CONFIG.experiences.hardening.sinksInHours), hardening: 100 } as const;

/** Attacks on sight rather than threaten anyone. */
export const KILLER = { traits: RUTHLESS, value: 'own-life', goal: { kind: 'survive', target: null }, violentPast: VIOLENT_PAST } as const;

/** From someone who would attack almost anyone to someone who only just would. */
export const AGGRESSIVE = [5, 30, 60, 90].flatMap((generous) =>
  Array.from({ length: 19 }, (_, i) => ({
    traits: { ...RUTHLESS, generous, bold: 95 - 5 * i },
    value: 'family',
    goal: { kind: 'survive', target: null },
  }) as const),
);

/** Hard, but ready to talk. */
export const TOUGH: readonly Persona[] = [
  { traits: { loyal: 55, generous: 50, bold: 75, calm: 60, trusting: 42, honest: 70 }, value: 'own-life', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 55, generous: 60, bold: 60, calm: 70, trusting: 44, honest: 75 }, value: 'family', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 55, generous: 70, bold: 50, calm: 80, trusting: 44, honest: 80 }, value: 'fairness', goal: { kind: 'company', target: null } },
];

export const LOYAL = { traits: { loyal: 90, generous: 50, bold: 70, calm: 65, trusting: 65, honest: 65 }, value: 'fairness', goal: { kind: 'company', target: null } } as const;
export const TIMID = { traits: { loyal: 35, generous: 50, bold: 10, calm: 20, trusting: 55, honest: 50 }, value: 'own-life', goal: { kind: 'home', target: null } } as const;
