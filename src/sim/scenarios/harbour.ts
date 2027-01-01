import { actionCost } from '../actions.ts';
import { assert, required } from '../assert.ts';
import { clockAt } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { createItem } from '../items.ts';
import { companionsOf } from '../groups.ts';
import { learnOf } from '../knowledge.ts';
import { soundAlarm } from '../soldier-fire.ts';
import { DUNES, harbourRoomOf, movesBetween, QUAY, soldiersIn } from '../soldiers.ts';
import { describePlace } from '../places.ts';
import type { Rng } from '../rng.ts';
import { copyState, step } from '../step.ts';
import { arm, bring, change, playerIn } from '../staging/basics.ts';
import { campWithCompanions } from '../staging/companions.ts';
import { standAtLargePlace, standNearLargePlace } from '../staging/places.ts';
import { playerInRoom } from '../walking.ts';
import type { Contestant, DraftState, GameState, HarbourRoomKind } from '../types.ts';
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

/** Two companions, awake and armed, beside the player in the dunes, who has a pistol. */
function gatherInDunes(draft: DraftState, rng: Rng): DraftState {
  campWithCompanions(draft, rng, 2);
  standAtLargePlace(draft, rng, 'harbour', 'dunes');
  const { position, location } = playerIn(draft);
  arm(draft, createItem('pistol'));
  for (const [i, { id, items }] of companionsOf(draft, draft.playerId).entries()) {
    const others = items.filter(({ kind }) => kind !== 'weapon');
    bring(draft, id, position);
    change(draft, id, { location: location && { place: location.place, room: DUNES }, items: [...others, createItem(i === 0 ? 'crossbow' : 'axe')] });
  }
  return draft;
}

/** Whether no soldier comes to the quay for as long as it takes the player to leave from there. */
function isQuayQuiet(state: GameState): boolean {
  const until = state.time + actionCost(playerIn(state), { type: 'leave-by-boat', with: [] });
  return soldiersIn(state, QUAY).length === 0 && !movesBetween(state, state.time, until).some(({ to }) => to === 'quay');
}

function watchUntilQuiet(start: GameState): GameState {
  let state = start;
  while (!isQuayQuiet(state)) {
    const result = step(state, { type: 'watch-soldiers' });
    assert(result.ok && clockAt(result.state.time).isNight, 'The quay was never quiet');
    state = result.state;
  }
  return state;
}

/** The player's group at the boat, with all it needs. `collars` are the player's and those of the companions. */
function goToBoat(start: GameState, collars: readonly Contestant['collar'][]): GameState {
  const draft = copyState(watchUntilQuiet(start));
  const { id: playerId, items, location, position } = playerIn(draft);
  const place = describePlace(draft, required(location, 'The player is not in the harbour').place);
  for (const [i, { id }] of [playerIn(draft), ...companionsOf(draft, playerId)].entries()) {
    const collar = required(collars[i], 'There are more people than collars');
    // It may have been a long wait, and some fell asleep.
    bring(draft, id, position);
    change(draft, id, { location: { place: place.id, room: QUAY }, collar, ...(collar === 'disarmed' && { collarOpenedAt: draft.time }) });
  }
  const needed = (['collar-tool', 'boat-battery', 'boat-fuel'] as const).map((type) => createItem(type));
  change(draft, playerId, { location: playerInRoom(draft, place, QUAY), items: [...items, ...needed] });
  return draft;
}

const atBoat = (label: string, collar: Contestant['collar']): Scenario => ({
  ...alone(label, RULES.nightHours, 'dunes'),
  then: (state) => goToBoat(state, [collar]),
});

const groupAtBoat = (label: string, lastCollar: Contestant['collar']): Scenario => ({
  label,
  hours: RULES.nightHours,
  needs: 3,
  set: gatherInDunes,
  then: (state) => goToBoat(state, ['disarmed', 'disarmed', lastCollar]),
});

export const HARBOUR_SCENES = {
  'harbour-outside': {
    label: 'Harbour: outside',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      standNearLargePlace(draft, rng, 'harbour', TILES_AWAY);
      return draft;
    },
  },
  'harbour-known': {
    label: 'Harbour: known before',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      standNearLargePlace(draft, rng, 'harbour', TILES_AWAY);
      learnOf(draft, draft.playerId, required(draft.sites.find(({ kind }) => kind === 'harbour'), 'There is no harbour'));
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
    set: gatherInDunes,
  },
  'boat-ready': atBoat('Boat: ready to leave', 'disarmed'),
  'boat-live-collar': atBoat('Boat: own collar live', 'live'),
  'boat-group': groupAtBoat('Boat: group', 'disarmed'),
  'boat-group-live-collar': groupAtBoat('Boat: group, one live', 'live'),
} satisfies Record<string, Scenario>;
