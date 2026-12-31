import { hoursToTicks } from '../../../src/sim/clock.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { MEETINGS } from '../../../src/sim/scenarios/meetings.ts';
import type { Scenario } from '../../../src/sim/scenarios/scenario.ts';
import { makeKiller } from '../../../src/sim/killers.ts';
import type { Npc } from '../../../src/sim/factors.ts';
import { drawPeople, playerIn } from '../../../src/sim/staging/basics.ts';

/** Someone friendly saw a killer near here two hours ago. */
export default {
  ...MEETINGS['meet-friendly'],
  label: 'Told of a killer',
  needs: 3,
  set: (draft, rng) => {
    const met = MEETINGS['meet-friendly'].set(draft, rng);
    const witness = met.encounter?.other as number;
    const killer = drawPeople(met, rng).find((id) => id !== witness) as number;
    met.contestants[killer] = makeKiller(met.contestants[killer] as Npc, rng);
    met.contacts.push({
      between: [Math.min(witness, killer), Math.max(witness, killer)],
      noticedBy: [witness],
      position: playerIn(met).position,
      time: met.time - hoursToTicks(CONFIG.scenarios.sightingHoursAgo),
    });
    return met;
  },
} satisfies Scenario;

export const actions = 'talk ask-seen';
