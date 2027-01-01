import { planAgainstPlayer } from '../encounters/threat-opening.ts';
import type { Npc } from '../factors.ts';
import { createItem } from '../items.ts';
import { deriveRng, RNG_STREAM, type Rng } from '../rng.ts';
import { copyState, step } from '../step.ts';
import { weighCallingBluff, weighGivingIn } from '../threats.ts';
import { weighAttacking } from '../violence.ts';
import type { DraftState, Item } from '../types.ts';
import { weighHurting } from '../demeanour.ts';
import { arm, change, playerIn, type Persona } from './basics.ts';
import { isFaceOff, meetStranger, type Meeting } from './meeting.ts';

const ATTEMPTS = 200;
/** What the other has on them: enough to be worth threatening for. */
const STOCK: readonly Item[] = [createItem('bread'), createItem('tinned-food'), createItem('knife')];

/** Face to face with someone who has food and a knife, and would give up some food to the player as they are. */
export function faceWithWeapon(draft: DraftState, rng: Rng, weapon: Item, meeting: Pick<Meeting, 'characters' | 'company'>): DraftState {
  arm(draft, weapon);
  const met = meetStranger(draft, rng, {
    ...meeting,
    healthPercent: 100,
    suits: (state, stranger) =>
      weighGivingIn(state, stocked(stranger), playerIn(state), 'food', false).isYes && !weighAttacking(state, stranger, playerIn(state)).isYes,
    isRight: isFaceOff,
  });
  return stock(met);
}

/** The same with an empty pistol, and someone who is sure to say so. */
export function faceDoubter(draft: DraftState, rng: Rng, characters: readonly Persona[]): DraftState {
  arm(draft, { ...createItem('pistol'), shots: 0 });
  const suits: Meeting['suits'] = (state, stranger) =>
    weighCallingBluff(stranger, draft.playerId).isYes && !weighAttacking(state, stranger, playerIn(state)).isYes;
  const met = stock(meetStranger(draft, rng, { characters, healthPercent: 100, suits, isRight: isFaceOff }));
  for (let i = 0; i < ATTEMPTS; i++) {
    met.rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 3, i);
    if (isCalled(met)) return met;
  }
  throw new Error(`Seed ${draft.seed}: nobody calls the bluff`);
}

/** Someone starving with nothing but this weapon threatens the player, who has food and a knife. */
export function faceThreat(draft: DraftState, rng: Rng, weapon: Item, characters: readonly Persona[], suits: Meeting['suits']): DraftState {
  change(draft, draft.playerId, { items: [createItem('bread'), createItem('tinned-food'), createItem('knife')] });
  return meetStranger(draft, rng, {
    characters,
    healthPercent: 100,
    strangerHas: [weapon],
    isStarving: true,
    suits: (state, stranger) =>
      planAgainstPlayer(state, stranger.id) !== null && !weighAttacking(state, stranger, playerIn(state)).isYes && suits(state, stranger),
    isRight: ({ encounter }) => encounter?.stage === 'threatened',
  });
}

/** The same, with someone who is sure to hurt the player if they give in. */
export function faceRuthless(draft: DraftState, rng: Rng, weapon: Item, characters: readonly Persona[]): DraftState {
  const met = faceThreat(draft, rng, weapon, characters, (state, stranger) => weighHurting(state, stranger, playerIn(state)).isYes);
  for (let i = 0; i < ATTEMPTS; i++) {
    met.rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 3, i);
    const gaveIn = step(copyState(met), { type: 'hand-over' });
    if (gaveIn.ok && playerIn(gaveIn.state).health < playerIn(met).health) return met;
  }
  throw new Error(`Seed ${draft.seed}: nobody hurts the player`);
}

const stocked = (stranger: Npc): Npc => ({ ...stranger, items: STOCK });

function stock(met: DraftState): DraftState {
  if (met.encounter) change(met, met.encounter.other, { items: STOCK });
  return met;
}

function isCalled(met: DraftState): boolean {
  return (['demand-food', 'demand-weapon'] as const).every((type) => {
    const demanded = step(copyState(met), { type });
    return demanded.ok && demanded.state.encounter?.stage === 'bluff';
  });
}
