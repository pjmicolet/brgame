import type { Npc } from './factors.ts';
import { createItem } from './items.ts';
import { deriveRng, RNG_STREAM, type Rng } from './rng.ts';
import { change, meetStranger, playerIn, type Meeting } from './staging.ts';
import { copyState, step } from './step.ts';
import { weighCallingBluff, weighGivingIn } from './threats.ts';
import type { DraftState, GameState, Item } from './types.ts';

const ATTEMPTS = 200;
/** What the other has on them: enough to be worth threatening for. */
const STOCK: readonly Item[] = [createItem('bread'), createItem('tinned-food'), createItem('knife')];

/** Face to face with someone who has food and a knife, and would give up some food to the player as they are. */
export function faceWithWeapon(draft: DraftState, rng: Rng, weapon: Item, meeting: Pick<Meeting, 'characters' | 'company'>): DraftState {
  arm(draft, weapon);
  const met = meetStranger(draft, rng, {
    ...meeting,
    healthPercent: 100,
    suits: (state, stranger) => weighGivingIn(state, stocked(stranger), 'food', false).isYes,
    isRight: isFaceOff,
  });
  return stock(met);
}

/** The same with an empty pistol, and someone who is sure to say so. */
export function faceDoubter(draft: DraftState, rng: Rng, characters: Meeting['characters']): DraftState {
  arm(draft, { ...createItem('pistol'), shots: 0 });
  const suits: Meeting['suits'] = (_, stranger) => weighCallingBluff(stranger, draft.playerId).isYes;
  const met = stock(meetStranger(draft, rng, { characters, healthPercent: 100, suits, isRight: isFaceOff }));
  for (let i = 0; i < ATTEMPTS; i++) {
    met.rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 3, i);
    if (isCalled(met)) return met;
  }
  throw new Error(`Seed ${draft.seed}: nobody calls the bluff`);
}

/** The player has this and no other weapon. */
export const arm = (draft: DraftState, weapon: Item): void =>
  change(draft, draft.playerId, { items: [...playerIn(draft).items.filter(({ kind }) => kind !== 'weapon'), weapon] });

const isFaceOff = ({ encounter }: GameState): boolean => encounter?.stage === 'face-off' && !encounter.cameToTalk;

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
