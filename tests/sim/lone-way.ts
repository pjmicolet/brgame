import { hoursToTicks } from '../../src/sim/clock.ts';
import { CONFIG, type Action, type GameState } from '../../src/sim/index.ts';
import { harbourRoomOf, roomOfSoldier } from '../../src/sim/soldiers.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { alone, DUSK, MINUTE, roomOf, RULES, SOLDIERS } from './harbour-setup.ts';
import { perform, playerOf } from './helpers.ts';

const NIGHT = hoursToTicks(CONFIG.time.hoursPerDay) - DUSK;

/** From the dunes over the store and the shed to the quay, with the room after each step and the time until then. */
function theLoneWay(): { actions: Action[]; steps: { room: number; after: number }[] } {
  const nobody = { wounds: Object.fromEntries(SOLDIERS.map((soldier) => [soldier, RULES.soldier.health])), alarm: null };
  let state: GameState = { ...alone('dunes', DUSK), harbour: nobody };
  const [actions, steps]: [Action[], { room: number; after: number }[]] = [[], []];
  for (const room of ['harbour-store', 'boat-shed', 'quay'] as const) {
    for (const action of walkFor(state, { type: 'go', room: roomOf(room) })) {
      state = perform(state, action).state;
      actions.push(action);
      steps.push({ room: harbourRoomOf(state, playerOf(state)) as number, after: state.time - DUSK });
    }
  }
  return { actions, steps };
}

export const LONE_WAY = theLoneWay();

/** The first minute of the night at which the lone way meets no soldier. */
export function clearMinute(state: GameState): number | undefined {
  const isClear = (start: number) =>
    LONE_WAY.steps.every(({ room, after }) => SOLDIERS.every((soldier) => roomOfSoldier(state, soldier, start + after) !== room));
  return Array.from({ length: NIGHT / MINUTE }, (_, minute) => minute).find((minute) => isClear(DUSK + minute * MINUTE));
}
