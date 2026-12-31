import { describe, expect, it } from 'vitest';
import { CONFIG, harbourView, step, type Action, type GameState } from '../../src/sim/index.ts';
import { hoursToTicks, startOfDay } from '../../src/sim/clock.ts';
import { noticeLargePlaces } from '../../src/sim/knowledge.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { DUNES, harbourRoomOf, isAlarm, isAtQuay, roomOfSoldier, soldiersIn } from '../../src/sim/soldiers.ts';
import { copyState } from '../../src/sim/step.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { alone, DUSK, FEW, harbourOf, MINUTE, performAll, roomOf, ROOMS, RULES, scenario, SEEDS, SOLDIERS, typesOf, withLuck } from './harbour-setup.ts';
import { patchContestant, perform, playerOf, soloGame } from './helpers.ts';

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

const LONE_WAY = theLoneWay();

/** The first minute of the night at which the lone way meets no soldier. */
function clearMinute(state: GameState): number | undefined {
  const isClear = (start: number) =>
    LONE_WAY.steps.every(({ room, after }) => SOLDIERS.every((soldier) => roomOfSoldier(state, soldier, start + after) !== room));
  return Array.from({ length: NIGHT / MINUTE }, (_, minute) => minute).find((minute) => isClear(DUSK + minute * MINUTE));
}

describe('the soldiers', () => {
  it('stand at their posts by day', () => {
    for (const time of [0, DUSK - 1, startOfDay(2) + hoursToTicks(1)]) {
      const state = alone('dunes', time);
      expect(SOLDIERS.map((soldier) => ROOMS[roomOfSoldier(state, soldier)])).toEqual(RULES.duties.map(({ post }) => post));
    }
  });

  it('go from room to room through doors, never into the dunes, by day and night and at the change of guard', () => {
    for (const seed of FEW) {
      const state = soloGame(seed);
      const { rooms } = describePlace(state, placeOfSite(harbourOf(state)));
      for (const soldier of SOLDIERS) {
        let before = roomOfSoldier(state, soldier, 0);
        for (let time = 10; time < startOfDay(3); time += 10) {
          const room = roomOfSoldier(state, soldier, time);
          expect(room).not.toBe(DUNES);
          if (room !== before) expect(rooms[before]?.doors).toContain(room);
          before = room;
        }
      }
    }
  });

  it('walk the same round every night, and start elsewhere in it in another run', () => {
    const roundIn = (seed: number, day: number) => {
      const state = soloGame(seed);
      return SOLDIERS.map((soldier) =>
        Array.from({ length: 120 }, (_, i) => roomOfSoldier(state, soldier, startOfDay(day) + DUSK + (10 + i) * MINUTE)),
      );
    };
    expect(roundIn(1, 1)).toEqual(roundIn(1, 3));
    expect(roundIn(1, 1)).not.toEqual(roundIn(2, 1));
  });

  it('leave someone alone a way from the dunes to the quay each night', { timeout: 60_000 }, () => {
    expect(SEEDS.filter((seed) => clearMinute(soloGame(seed)) === undefined)).toEqual([]);
  });

  it('are not contestants', () => {
    const [state, solo] = [scenario('harbour-spotted', 1), soloGame(1)];
    expect(state.encounter).toBeNull();
    expect(solo.contestants).toHaveLength(1);
    expect(solo).not.toHaveProperty('harbour');
  });
});

describe('seeing the danger', () => {
  it('begins outdoors: whoever comes near sees that soldiers hold it', () => {
    const game = soloGame(1);
    const { position } = harbourOf(game);
    const near = copyState(patchContestant({ ...game, sites: [harbourOf(game)] }, 0, { departsAt: 0, position, location: null }));
    expect(noticeLargePlaces(near)).toContainEqual(expect.objectContaining({ type: 'learned-of-place', how: 'saw', heldBySoldiers: true }));
  });

  it('shows every soldier from the dunes, and elsewhere only those in the same room', () => {
    expect(harbourView(alone('dunes', 0))?.soldiers.map(({ roomKind }) => roomKind)).toEqual(RULES.duties.map(({ post }) => post));
    expect(harbourView(alone('harbour-gate', 0))?.soldiers).toEqual([{ id: 0, room: roomOf('harbour-gate'), roomKind: 'harbour-gate', isHurt: false }]);
    expect(harbourView(alone('barracks', 0))?.soldiers).toEqual([]);
    expect(harbourView(soloGame(1))).toBeNull();
  });

  it('takes ten minutes of watching to learn who went where', () => {
    const before = alone('dunes', DUSK + 20 * MINUTE);
    const { state, events } = performAll(before, Array.from({ length: 6 }, () => ({ type: 'watch-soldiers' })));
    expect(state.time - before.time).toBe(6 * RULES.watchMinutes * MINUTE);
    const moves = events.flatMap((event) => (event.type === 'watched-soldiers' ? event.moves : []));
    expect(moves.length).toBeGreaterThan(0);
    for (const { soldier, from, to, time } of moves) {
      expect(ROOMS[roomOfSoldier(before, soldier, time)]).toBe(to);
      expect(from).not.toBe(to);
    }
  });

  it('is not possible from other rooms or outdoors', () => {
    const watch: Action = { type: 'watch-soldiers' };
    expect(step(alone('barracks', 0), watch)).toMatchObject({ ok: false, reason: 'out-of-reach' });
    expect(step(patchContestant(soloGame(1), 0, { departsAt: 0, location: null }), watch)).toMatchObject({ ok: false, reason: 'not-in-location' });
  });

  it('is safe in the dunes, even with a soldier at the gate', () => {
    for (const time of [0, DUSK]) {
      const { state, events } = performAll(alone('dunes', time), Array.from({ length: 10 }, () => ({ type: 'rest' })));
      expect(typesOf(events)).not.toContain('soldier-noticed');
      expect(isAlarm(state)).toBe(false);
    }
  });
});

describe('being noticed', () => {
  /** How often of 200 times a single step within the gate is noticed. */
  function timesNoticed(state: GameState): number {
    const inGate = { ...state, harbour: { wounds: {}, alarm: null } };
    return SEEDS.filter((luck) => typesOf(perform(withLuck(inGate, luck), { type: 'step', way: 'forward' }).events).includes('soldier-noticed')).length;
  }
  const nightAtGate = DUSK + SEEDS.map((n) => n * MINUTE).find((after) => after > 5 * MINUTE && soldiersIn(alone('dunes', DUSK + after), roomOf('harbour-gate')).length === 1)!;

  it('is likely by day and much less so at night', () => {
    const day = timesNoticed(alone('harbour-gate', 0));
    const night = timesNoticed(alone('harbour-gate', nightAtGate));
    expect(day).toBeGreaterThan(120);
    expect(night).toBeGreaterThan(10);
    expect(night).toBeLessThan(50);
  });

  it('is likelier for a group', () => {
    const { state } = performAll(scenario('harbour-group', 1), [{ type: 'turn', facing: 'north' }, { type: 'step', way: 'forward' }, { type: 'step', way: 'forward' }]);
    expect(harbourRoomOf(state, playerOf(state))).toBe(roomOf('harbour-gate'));
    expect(timesNoticed({ ...state, time: nightAtGate - (nightAtGate % MINUTE) })).toBeGreaterThan(timesNoticed(alone('harbour-gate', nightAtGate)));
  });

  it('never happens in a room without a soldier', () => {
    const state = alone('barracks', 0);
    const noticed = SEEDS.filter((luck) => typesOf(perform(withLuck(state, luck), { type: 'rest' }).events).includes('soldier-noticed'));
    expect(noticed).toEqual([]);
  });

  it('does not happen to someone who takes the lone way at a clear minute', () => {
    for (const seed of FEW) {
      const time = DUSK + (clearMinute(soloGame(seed)) as number) * MINUTE;
      const { state, events } = performAll(alone('dunes', time, seed), LONE_WAY.actions);
      expect(isAtQuay(state)).toBe(true);
      expect(typesOf(events)).not.toContain('soldier-noticed');
    }
  });
});
