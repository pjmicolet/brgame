import { CONFIG } from '../config.ts';
import { createItem } from '../items.ts';
import { largeKinds } from '../large-places.ts';
import { change, playerIn } from '../staging/basics.ts';
import { readCodePart } from '../staging/places.ts';
import { copyState } from '../step.ts';
import type { Contestant, GameState, LargeKind } from '../types.ts';
import type { Scenario } from './scenario.ts';
import { TALKS } from './talks.ts';

/** Next to a companion, with the tool for the collars, having read the parts of the code in these places. */
const withCompanion = (label: string, read: readonly LargeKind[], changes: Partial<Contestant> = {}): Scenario => {
  const start = TALKS['with-companion'];
  return {
    ...start,
    label,
    then: (state: GameState) => {
      const draft = copyState(start.then(state));
      for (const large of read) readCodePart(draft, large);
      change(draft, draft.playerId, { items: [...playerIn(draft).items, createItem('collar-tool')], ...changes });
      return draft;
    },
  };
};

const allButOne = largeKinds().filter((kind) => kind !== 'lighthouse');

export const COLLARS = {
  'collar-whole-code': withCompanion('Collar: whole code', largeKinds()),
  'collar-one-missing': withCompanion('Collar: one part missing', allButOne),
  'collar-last-try': withCompanion('Collar: last try', allButOne, { wrongTries: CONFIG.collar.tries - 1 }),
} satisfies Record<string, Scenario>;
