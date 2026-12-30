import { CONFIG } from '../config.ts';
import { createItem } from '../items.ts';
import { faceDoubter, faceWithWeapon } from '../staging/threats.ts';
import { LOYAL, TOUGH } from './characters.ts';
import type { Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

/** Not the kind to fight over a loaf of bread. */
const WEARY = { traits: { loyal: 50, generous: 50, bold: 30, calm: 40, trusting: 50, honest: 60 }, value: 'no-killing', goal: { kind: 'truth', target: null } } as const;

export const THREATS = {
  'threat-gun': {
    label: 'Threaten: loaded pistol',
    hours: RULES.dayHours,
    set: (draft, rng) => faceWithWeapon(draft, rng, createItem('pistol'), { characters: [WEARY] }),
    needs: 2,
  },
  'threat-empty-gun': {
    label: 'Threaten: empty pistol',
    hours: RULES.dayHours,
    set: (draft, rng) => faceDoubter(draft, rng, TOUGH),
    needs: 2,
  },
  'threat-group': {
    label: 'Threaten: three of you',
    hours: RULES.dayHours,
    set: (draft, rng) => faceWithWeapon(draft, rng, createItem('knife'), { characters: [WEARY], company: { player: [LOYAL, LOYAL], stranger: [] } }),
    needs: 4,
  },
} satisfies Record<string, Scenario>;
