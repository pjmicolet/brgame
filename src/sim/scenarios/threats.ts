import { CONFIG } from '../config.ts';
import { dreadOf } from '../demeanour.ts';
import { createItem } from '../items.ts';
import { playerIn } from '../staging/basics.ts';
import { faceDoubter, faceRuthless, faceThreat, faceWithWeapon } from '../staging/threats.ts';
import { FEARFUL, LOYAL, TOUGH } from './characters.ts';
import type { Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

/** Not the kind to fight over a loaf of bread. */
const WEARY = { base: 'pacifist', traits: { empathy: 40, aggression: 35, determinism: 30, temptation: 25 }, value: 'family', goal: { kind: 'truth', target: null } } as const;

/** Driven to threaten people, but not to attack them out of the blue. */
const STEADY = { base: 'ordinary', traits: { empathy: 55, aggression: 55, determinism: 90, temptation: 75 }, value: 'family', goal: { kind: 'refuse', target: null } } as const;
const FRIGHTENED = { ...STEADY, base: 'frightened', traits: { ...FEARFUL, empathy: 40, temptation: 80 } } as const;
const COLD = { base: 'opportunist', traits: { empathy: 25, aggression: 60, determinism: 95, temptation: 100 }, value: 'family', goal: { kind: 'refuse', target: null } } as const;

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
  'threat-from-loaded-gun': {
    label: 'Threatened: loaded pistol',
    hours: RULES.dayHours,
    set: (draft, rng) =>
      faceThreat(draft, rng, createItem('pistol'), [STEADY], (state, me) => dreadOf(state, me, playerIn(state)) === 'calm'),
    needs: 2,
  },
  'threat-from-empty-gun': {
    label: 'Threatened: empty pistol',
    hours: RULES.dayHours,
    set: (draft, rng) => faceThreat(draft, rng, { ...createItem('pistol'), shots: 0 }, [STEADY], () => true),
    needs: 2,
  },
  'threat-from-frightened': {
    label: 'Threatened: scared',
    hours: RULES.dayHours,
    set: (draft, rng) =>
      faceThreat(draft, rng, createItem('pistol'), [FRIGHTENED], (state, me) => dreadOf(state, me, playerIn(state)) !== 'calm'),
    needs: 2,
  },
  'threat-from-blade': {
    label: 'Threatened: knife',
    hours: RULES.dayHours,
    set: (draft, rng) => faceThreat(draft, rng, createItem('knife'), [STEADY], () => true),
    needs: 2,
  },
  'threat-from-ruthless': {
    label: 'Threatened: hurts anyway',
    hours: RULES.dayHours,
    set: (draft, rng) => faceRuthless(draft, rng, createItem('knife'), [COLD]),
    needs: 2,
  },
  'threat-from-ruthless-gun': {
    label: 'Threatened: shoots anyway',
    hours: RULES.dayHours,
    set: (draft, rng) => faceRuthless(draft, rng, createItem('pistol'), [COLD]),
    needs: 2,
  },
} satisfies Record<string, Scenario>;
