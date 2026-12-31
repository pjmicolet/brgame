import { NIGHTS } from '../../../src/sim/scenarios/nights.ts';
import type { Scenario } from '../../../src/sim/scenarios/scenario.ts';
import { change } from '../../../src/sim/staging/basics.ts';

/** A companion comes for the player at night, who is too weak to survive the first blow. */
export default {
  ...NIGHTS['companion-strikes'],
  label: 'Killed asleep',
  set: (draft, rng) => {
    const camp = NIGHTS['companion-strikes'].set(draft, rng);
    change(camp, camp.playerId, { health: 10 });
    return camp;
  },
} satisfies Scenario;

export const actions = 'sleep:8';
