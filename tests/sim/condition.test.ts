import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createContestant,
  createGame,
  hunger,
  isExhausted,
  isInAnnouncedZone,
  isStarving,
  isWalkable,
  nextActor,
  perception,
  step,
  takeTurn,
  terrainAt,
  tiredness,
  type Action,
  type Contestant,
  type GameEvent,
  type GameState,
  type Item,
  type Position,
  type StepResult,
} from '../../src/sim/index.ts';
import { accept, deepFreeze, patchContestant, playerOf, roundTrip, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const STEP = 450;
const { tiredAfterHours, exhaustedAfterHours, wokenGraceHours } = CONFIG.sleep;
const TIRED = tiredAfterHours * HOUR;
const LIMIT = exhaustedAfterHours * HOUR;
const HALFWAY = (TIRED + LIMIT) / 2;

const game = deepFreeze(createGame(42));
const base = createContestant(0, { x: 0, y: 0 });
const FOOD = { kind: 'food' } as Item;
const SCAN: Action = { type: 'scan' };
const REST: Action = { type: 'rest' };
const EAT: Action = { type: 'eat' };
const EAST: Action = { type: 'move', direction: 'east' };
const WEST: Action = { type: 'move', direction: 'west' };

const patch = (changes: Partial<Contestant>, state: GameState = game) =>
  deepFreeze(patchContestant(state, 0, changes));
const eventsOf = (result: StepResult): GameEvent[] => (result.ok ? result.events : []);
const typesOf = (result: StepResult) => eventsOf(result).map(({ type }) => type);

const canWalk = (at: Position) => isWalkable(terrainAt(game.map, at));
/** Start of a clear stretch, so that walking east and back is always possible. */
const road = (() => {
  for (let y = 0; y < game.map.height; y++) {
    for (let x = 0; x < game.map.width; x++) {
      if (canWalk({ x, y }) && canWalk({ x: x + 1, y })) return { x, y };
    }
  }
  throw new Error('No road');
})();

describe('tiredness', () => {
  it.each([
    [0, 0],
    [TIRED, 0],
    [HALFWAY, 0.5],
    [LIMIT, 1],
    [LIMIT * 2, 1],
  ])('after %i ticks awake is %d', (fatigue, expected) => {
    expect(tiredness({ ...base, fatigue })).toBe(expected);
  });

  it('slows everything but sleep, steadily worse', () => {
    const cost = (fatigue: number, action: Action) => actionCost({ ...base, fatigue }, action);
    expect([0, TIRED, HALFWAY, LIMIT].map((f) => cost(f, SCAN))).toEqual([
      HOUR, HOUR, 1.25 * HOUR, 1.5 * HOUR,
    ]);
    expect(cost(LIMIT, { type: 'sleep', hours: 8 })).toBe(8 * HOUR);
  });

  it('never more than doubles the time together with injury', () => {
    for (let health = 1; health <= 100; health++) {
      for (const fatigue of [0, HALFWAY, LIMIT]) {
        const cost = actionCost({ ...base, health, fatigue }, EAST);
        expect(Number.isInteger(cost)).toBe(true);
        expect(cost).toBeGreaterThanOrEqual(STEP);
        expect(cost).toBeLessThanOrEqual(2 * STEP);
      }
    }
    expect(actionCost({ ...base, health: 55, fatigue: HALFWAY }, SCAN)).toBe(1.75 * HOUR);
  });
});

describe('collapse', () => {
  it('comes with the activity that reaches the limit, not before', () => {
    const cost = actionCost({ ...base, fatigue: LIMIT - 2 * HOUR }, SCAN);
    const short = step(patch({ fatigue: LIMIT - 2 * HOUR }), SCAN);
    expect(cost).toBeLessThan(2 * HOUR);
    expect(typesOf(short)).toEqual(['scanned']);
    expect(isExhausted({ ...base, fatigue: LIMIT - 1 })).toBe(false);
    expect(isExhausted({ ...base, fatigue: LIMIT })).toBe(true);
  });

  it('finishes the activity first, then sleeps by the normal rules', () => {
    const start = patch({ position: road, fatigue: LIMIT - 1 });
    const result = step(start, EAST);
    expect(typesOf(result)).toEqual(['moved', 'collapsed', 'slept']);
    const walk = actionCost(playerOf(start), EAST);
    const state = accept(result);
    expect(state.time).toBe(walk + 8 * HOUR);
    expect(playerOf(state).position).toEqual({ x: road.x + 1, y: road.y });
    expect(playerOf(state).fatigue).toBe(LIMIT - 1 + walk - 16 * HOUR);
  });

  it('leaves others free to act while the collapsed contestant sleeps', () => {
    const two = {
      ...game,
      contestants: [{ ...base, position: road, fatigue: LIMIT - 1 }, { ...base, id: 1, position: road }],
    };
    let state = accept(takeTurn(two, 0, REST));
    state = accept(takeTurn(state, 1, { type: 'sleep', hours: 2 }));
    expect(state.time).toBe(2 * HOUR);
    expect(playerOf(state).activity?.action).toEqual({ type: 'sleep', hours: 8 });
    expect(nextActor(state)).toBe(1);
    expect(takeTurn(state, 0, SCAN)).toMatchObject({ reason: 'not-your-turn' });
    expect(roundTrip(state)).toStrictEqual(state);
  });

  /** Dawn of day 2 announces zones that depend only on the RNG, so this finds one of them. */
  const lateNight = deepFreeze({ ...game, time: DAY - 3 * HOUR, zones: { active: [], announced: [] } });
  const nextDay = accept(step(lateNight, { type: 'sleep', hours: 3 }));
  const doomed = ((): Position => {
    for (let y = 0; y < game.map.height; y++) {
      for (let x = 0; x < game.map.width; x++) {
        const here = { x, y };
        const east = { x: x + 1, y };
        if (canWalk(here) && canWalk(east) && isInAnnouncedZone(nextDay, here) && isInAnnouncedZone(nextDay, east)) return here;
      }
    }
    throw new Error('Nothing announced');
  })();

  it('is woken by an announcement with time to act, however exhausted', () => {
    const start = patch({ position: doomed, fatigue: LIMIT + HOUR, health: 1, ...WELL_FED }, lateNight);
    const result = step(start, SCAN);
    expect(typesOf(result)).toEqual(['scanned', 'collapsed', 'dawn', 'woken']);
    const player = playerOf(accept(result));
    expect(player.fatigue).toBe((exhaustedAfterHours - wokenGraceHours) * HOUR);
    expect(player.activity).toBeNull();
  });

  it('still leaves the slowest contestant the full walk out of a closing zone', () => {
    let state = accept(
      step(patch({ position: doomed, fatigue: LIMIT + HOUR, health: 1, ...WELL_FED }, lateNight), SCAN),
    );
    expect(state.time).toBe(DAY);
    // Move the zones out of the way, to count steps rather than follow a real route.
    state = { ...state, zones: { active: [], announced: [] } };
    let collapses = 0;
    for (let i = 0; i < 31; i++) {
      const result = step(state, i % 2 === 0 ? EAST : WEST);
      collapses += typesOf(result).filter((type) => type === 'collapsed').length;
      state = accept(result);
    }
    expect(collapses).toBe(1);
    expect(state.time).toBeLessThan(2 * DAY);
  });

  it('is never longer than the time set aside for leaving a closing zone', () => {
    expect(CONFIG.sleep.collapseHours).toBeLessThanOrEqual(CONFIG.zones.escapeSleepHours);
    expect(wokenGraceHours).toBeGreaterThan(0);
  });
});

describe('perception', () => {
  const NOON = 6 * HOUR;
  const MIDNIGHT = 18 * HOUR;
  const at = (survival: number, fatigue: number, time: number) =>
    perception({ ...base, stats: { ...base.stats, survival }, fatigue }, time);

  it('is 100 for an average, rested contestant by day', () => {
    expect(at(5, 0, NOON)).toBe(100);
  });

  it('rises with Survival and falls with tiredness and night', () => {
    expect([1, 5, 10].map((survival) => at(survival, 0, NOON))).toEqual([60, 100, 150]);
    expect([TIRED, HALFWAY, LIMIT].map((fatigue) => at(5, fatigue, NOON))).toEqual([100, 75, 50]);
    expect(at(5, 0, MIDNIGHT)).toBe(60);
    expect(at(5, LIMIT, MIDNIGHT)).toBe(30);
  });

  it('changes exactly at dusk and dawn', () => {
    expect([14 * HOUR - 1, 14 * HOUR, DAY - 1, DAY].map((time) => at(5, 0, time))).toEqual([
      100, 60, 60, 100,
    ]);
  });
});

describe('hunger', () => {
  const FULL = CONFIG.hunger.fullHours * HOUR;

  it('builds up from full to starving', () => {
    expect(base.nourishedUntil).toBe(FULL);
    expect([0, FULL / 2, FULL, 2 * FULL].map((time) => hunger(base, time))).toEqual([0, 0.5, 1, 1]);
    expect([FULL - 1, FULL].map((time) => isStarving(base, time))).toEqual([false, true]);
  });

  it('costs a point of health for each hour past the limit, even in one long activity', () => {
    const healthAfter = (hours: number) =>
      playerOf(accept(step(patch({ nourishedUntil: 2 * HOUR }), { type: 'sleep', hours }))).health;
    expect([1, 2, 3, 4, 10].map(healthAfter)).toEqual([100, 100, 99, 98, 92]);
  });

  it('kills at the exact time, before an activity ending then', () => {
    const result = step(patch({ nourishedUntil: 0, health: 3 }), { type: 'sleep', hours: 10 });
    expect(typesOf(result)).toEqual(['died', 'ended']);
    const state = accept(result);
    expect(state).toMatchObject({ time: 3 * HOUR, outcome: 'died' });
    expect(playerOf(state)).toMatchObject({
      health: 0,
      activity: null,
      death: { cause: 'hunger', time: 3 * HOUR },
    });
  });

  it('is too late to finish eating at the moment of death', () => {
    const cost = actionCost({ ...base, health: 1 }, EAT);
    const start = (nourishedUntil: number) => patch({ health: 1, nourishedUntil, items: [FOOD] });
    expect(typesOf(step(start(cost - HOUR), EAT))).toEqual(['died', 'ended']);
    expect(typesOf(step(start(cost - HOUR + 1), EAT))).toEqual(['ate']);
  });

  it('stops rest from healing', () => {
    const healed = (nourishedUntil: number) =>
      playerOf(accept(step(patch({ health: 50, nourishedUntil }), REST))).health;
    const end = actionCost({ ...base, health: 50 }, REST);
    expect(healed(end + 1)).toBe(55);
    expect(healed(end)).toBe(50);
    expect(healed(end - HOUR)).toBe(49);
  });
});

describe('eat', () => {
  const COST = HOUR / 6;
  const FULL = CONFIG.hunger.fullHours * HOUR;
  const PER_FOOD = CONFIG.hunger.hoursPerFood * HOUR;
  const weapon = { kind: 'weapon' } as Item;

  it('uses one item of food and takes little time', () => {
    const result = step(patch({ items: [weapon, FOOD, FOOD], nourishedUntil: HOUR }), EAT);
    const state = accept(result);
    expect(eventsOf(result)).toEqual([{ type: 'ate', contestantId: 0, food: FOOD }]);
    expect(state.time).toBe(COST);
    expect(playerOf(state)).toMatchObject({
      items: [weapon, FOOD],
      nourishedUntil: HOUR + PER_FOOD,
      fatigue: COST,
    });
  });

  it('counts from now when already starving', () => {
    const late = { ...game, time: 10 * HOUR };
    const state = accept(step(patch({ items: [FOOD], nourishedUntil: 0 }, late), EAT));
    expect(playerOf(state).nourishedUntil).toBe(10 * HOUR + COST + PER_FOOD);
  });

  it('cannot take anyone past full', () => {
    const state = accept(step(patch({ items: [FOOD], nourishedUntil: FULL }), EAT));
    expect(playerOf(state).nourishedUntil).toBe(COST + FULL);
  });

  it('is rejected without food', () => {
    const state = patch({ items: [weapon] });
    expect(step(state, EAT)).toEqual({ ok: false, state, reason: 'no-food' });
  });
});
