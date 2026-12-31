import { required } from '../assert.ts';
import { CONFIG } from '../config.ts';
import { createItem } from '../items.ts';
import { companionsOf } from '../groups.ts';
import { soundAlarm } from '../soldier-fire.ts';
import { DUNES, harbourRoomOf } from '../soldiers.ts';
import { copyState } from '../step.ts';
import { arm, bring, change, playerIn } from '../staging/basics.ts';
import { campWithCompanions } from '../staging/companions.ts';
import { standAtLargePlace, standNearLargePlace } from '../staging/places.ts';
import type { DraftState, HarbourRoomKind } from '../types.ts';
import type { Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;
const NIGHTFALL = CONFIG.time.duskHour - CONFIG.time.dawnHour;
const TILES_AWAY = 4;

const alone = (label: string, hours: number, room: HarbourRoomKind): Scenario => ({
  label,
  hours,
  set: (draft, rng) => {
    standAtLargePlace(draft, rng, 'harbour', room);
    return draft;
  },
});

/** The soldier of the gate has just come in and seen the player. The others are where their rounds took them. */
function beSpotted(draft: DraftState): DraftState {
  const room = required(harbourRoomOf(draft, playerIn(draft)), 'The player is not in the harbour');
  soundAlarm(draft, room);
  const { wounds, alarm } = required(draft.harbour, 'There is no alarm');
  draft.harbour = { wounds, alarm: alarm && { ...alarm, from: [room, ...alarm.from.slice(1)] } };
  return draft;
}

/** Two companions, awake and armed, beside the player, who has a pistol. */
function bringGroup(draft: DraftState): void {
  const { position, location } = playerIn(draft);
  arm(draft, createItem('pistol'));
  for (const [i, { id, items }] of companionsOf(draft, draft.playerId).entries()) {
    const others = items.filter(({ kind }) => kind !== 'weapon');
    bring(draft, id, position);
    change(draft, id, { location: location && { place: location.place, room: DUNES }, items: [...others, createItem(i === 0 ? 'crossbow' : 'axe')] });
  }
}

export const HARBOUR_SCENES = {
  'harbour-outside': {
    label: 'Harbour: outside',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      standNearLargePlace(draft, rng, 'harbour', TILES_AWAY);
      return draft;
    },
  },
  'harbour-watch': alone('Harbour: nightfall', NIGHTFALL, 'dunes'),
  'harbour-spotted': {
    ...alone('Harbour: spotted', RULES.nightHours, 'harbour-yard'),
    then: (state) => beSpotted(copyState(state)),
  },
  'harbour-group': {
    label: 'Harbour: armed group',
    hours: RULES.nightHours,
    needs: 3,
    set: (draft, rng) => {
      campWithCompanions(draft, rng, 2);
      standAtLargePlace(draft, rng, 'harbour', 'dunes');
      bringGroup(draft);
      return draft;
    },
  },
} satisfies Record<string, Scenario>;
