import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  lockedDoorView,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  visibleScene,
  type Contestant,
  type GameEvent,
  type GameState,
  type ItemType,
  type Location,
  type OpenDoorAction,
} from '../../src/sim/index.ts';
import { chanceToOpen, waysToOpen } from '../../src/sim/break-in.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { createKeys } from '../../src/sim/locks.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { createRng } from '../../src/sim/rng.ts';
import { accept, patchContestant, perform, playerOf } from './helpers.ts';

const PHARMACY = HOSPITAL_ROOMS.indexOf('pharmacy');
const { ways, tiredLossPercent, leastPercent } = CONFIG.locks;
const HOUR = 3600;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const tryWith = (way: OpenDoorAction['way'], tool: ItemType | null): OpenDoorAction => ({ type: 'open-door', room: PHARMACY, way, tool });
const HANDS = tryWith('break', null);

const START = createGame(1, { contestants: 1, scenario: 'pharmacy-hands' });
const SITE = START.sites.findIndex(({ kind }) => kind === 'hospital');
/** Alone and rested in front of the locked pharmacy, with nothing but these. */
function atDoor(...tools: (PlainItemType | 'keys')[]): GameState {
  const { place } = playerOf(START).location as Location;
  return patchContestant(START, 0, { items: tools.map((tool) => (tool === 'keys' ? createKeys(place) : createItem(tool))), fatigue: 0 });
}
const roll = (state: GameState, i: number): GameState => ({ ...state, rng: createRng(i, 70) });
const reasonOf = (state: GameState, action: unknown) => {
  const result = step(state, action as OpenDoorAction);
  return result.ok ? null : result.reason;
};
const isOpen = (state: GameState) => visibleScene(state, 0)?.doors.includes(PHARMACY) ?? false;
const typesHeld = (state: GameState) => playerOf(state).items.map(({ type }) => type);
type Tried = Extract<GameEvent, { type: 'tried-door' }>;
/** Many tries by themselves, from the same start. */
function outcomes(start: GameState, action: OpenDoorAction, times = 1000) {
  return range(times).map((i) => {
    const result = step(roll(start, i), action);
    if (!result.ok) throw new Error(result.reason);
    return { state: result.state, tried: result.events.find((event) => event.type === 'tried-door') as Tried };
  });
}
const percentOf = <T>(all: readonly T[], test: (one: T) => boolean) => (100 * all.filter(test).length) / all.length;

const HELD = { keys: 'unlock', axe: 'break', knife: 'pry', 'frying-pan': 'break' } as const;

describe('the ways in', () => {
  it('depend on what is in the hand, with bare hands always one of them', () => {
    const waysWith = (...tools: Parameters<typeof atDoor>) =>
      waysToOpen(playerOf(atDoor(...tools)), PHARMACY).map(({ way, tool }) => `${way} ${tool ?? 'hands'}`);
    expect(waysWith()).toEqual(['break hands']);
    expect(waysWith('axe')).toEqual(['pry axe', 'break axe', 'break hands']);
    expect(waysWith('knife')).toEqual(['pry knife', 'break hands']);
    expect(waysWith('keys')).toEqual(['unlock keys', 'break hands']);
    expect(waysWith('pistol')).toEqual(['break hands']);
  });

  it('take the time and have the chance set for the tool', () => {
    for (const [tool, way] of Object.entries(HELD) as [keyof typeof HELD, OpenDoorAction['way']][]) {
      const start = atDoor(tool);
      const effort = (ways[way] as Record<string, { percent: number; minutes: number }>)[tool] as { percent: number; minutes: number };
      const all = outcomes(start, tryWith(way, tool), 1500);
      for (const { state } of all.slice(0, 5)) expect(state.time - start.time).toBe(effort.minutes * 60);
      expect(Math.abs(percentOf(all, ({ tried }) => tried.outcome === 'opened') - effort.percent), tool).toBeLessThan(5);
    }
  });

  it('open the door for good, or leave it as it was', () => {
    for (const { state, tried } of outcomes(atDoor('axe'), tryWith('break', 'axe'), 100)) {
      expect(isOpen(state)).toBe(tried.outcome === 'opened');
      if (tried.outcome === 'opened') expect(playerOf(perform(state, { type: 'go', room: PHARMACY }).state).location?.room).toBe(PHARMACY);
    }
  });

  it('can be tried again after a failure', () => {
    const failed = outcomes(atDoor('frying-pan'), tryWith('break', 'frying-pan'), 50).find(({ tried }) => tried.outcome === 'failed' && !tried.broke);
    expect(reasonOf(failed?.state as GameState, tryWith('break', 'frying-pan'))).toBeNull();
  });
});

describe('the keys', () => {
  it('always work, and are kept', () => {
    for (const { state, tried } of outcomes(atDoor('keys'), tryWith('unlock', 'keys'), 200)) {
      expect(tried).toMatchObject({ outcome: 'opened', broke: null });
      expect(typesHeld(state)).toEqual(['keys']);
    }
  });
});

describe('a tool', () => {
  it('may break whether or not the door opens, and is then gone', () => {
    const all = outcomes(atDoor('knife', 'knife'), tryWith('pry', 'knife'));
    const broken = all.filter(({ tried }) => tried.broke !== null);
    expect(new Set(broken.map(({ tried }) => tried.outcome))).toEqual(new Set(['opened', 'failed']));
    expect(Math.abs(percentOf(all, ({ tried }) => tried.broke === 'knife') - ways.pry.knife.snapsPercent)).toBeLessThan(6);
    for (const { state, tried } of all) expect(typesHeld(state)).toEqual(tried.broke ? ['knife'] : ['knife', 'knife']);
  });
});

describe('bare hands', () => {
  it('make someone more tired than the time would, and never hurt them', () => {
    const start = atDoor();
    const { minutes, tiringHours } = ways.break.hands;
    for (const { state } of outcomes(start, HANDS, 50)) {
      expect(playerOf(state).fatigue).toBe(minutes * 60 + tiringHours * HOUR);
      expect(playerOf(state).health).toBe(playerOf(start).health);
    }
  });

  it('have less of a chance the more tired they are, but never none', () => {
    const chanceAfter = (hours: number) => chanceToOpen({ ...playerOf(atDoor()), fatigue: hours * HOUR }, HANDS);
    const { tiredAfterHours, exhaustedAfterHours } = CONFIG.sleep;
    expect(chanceAfter(tiredAfterHours)).toBe(ways.break.hands.percent);
    expect(chanceAfter((tiredAfterHours + exhaustedAfterHours) / 2)).toBeLessThan(ways.break.hands.percent);
    expect(chanceAfter(exhaustedAfterHours)).toBeCloseTo(ways.break.hands.percent * (1 - tiredLossPercent / 100));
    expect(chanceAfter(1000)).toBeGreaterThanOrEqual(leastPercent);
  });
});

describe('what is refused', () => {
  it('is anything that makes no sense', () => {
    const state = atDoor('axe', 'pistol');
    for (const way of ['kick', 'constructor', undefined, 1]) expect(reasonOf(state, { ...HANDS, way })).toBe('invalid-action');
    for (const tool of ['pistol', 'constructor', 'keys', 1]) expect(reasonOf(state, { ...HANDS, tool })).toBe('invalid-action');
    expect(reasonOf(state, tryWith('pry', null))).toBe('invalid-action');
    expect(reasonOf(state, { ...HANDS, room: '4' })).toBe('invalid-action');
  });

  it('is a tool that is not carried', () => {
    expect(reasonOf(atDoor('knife'), tryWith('break', 'axe'))).toBe('not-a-choice');
    expect(reasonOf(atDoor(), tryWith('unlock', 'keys'))).toBe('not-a-choice');
  });

  it('is a door that is not right in front', () => {
    const facing = playerOf(START).location?.stance?.facing;
    const away = accept(step(atDoor(), { type: 'turn', facing: facing === 'north' ? 'south' : 'north' }));
    expect(reasonOf(away, HANDS)).toBe('out-of-reach');
    expect(reasonOf(atDoor(), { ...HANDS, room: HOSPITAL_ROOMS.indexOf('records') })).toBe('out-of-reach');
    expect(reasonOf(patchContestant(atDoor(), 0, { location: null }), HANDS)).toBe('not-in-location');
  });

  it('is a door that is open already', () => {
    const { state } = perform(atDoor('keys'), tryWith('unlock', 'keys'));
    expect(reasonOf(state, HANDS)).toBe('out-of-reach');
  });
});

it('a door that someone else opened meanwhile costs the time, but no tool or strength', () => {
  const start = atDoor('knife');
  const player = playerOf(start);
  const activity = { action: tryWith('pry', 'knife'), startedAt: start.time, endsAt: start.time + 60 } satisfies Contestant['activity'];
  const state = { ...start, openedDoors: [{ site: SITE, room: PHARMACY }], contestants: [{ ...player, activity }] };
  const { state: after, events } = playNpcs(state);
  expect(events).toContainEqual(expect.objectContaining({ type: 'tried-door', outcome: 'open-already', broke: null }));
  expect(typesHeld(after)).toEqual(['knife']);
});

describe('the view of a locked door', () => {
  const viewWith = (...tools: Parameters<typeof atDoor>) =>
    lockedDoorView(atDoor(...tools))?.ways.map(({ action: { way, tool }, ...rest }) => ({ by: `${way} ${tool ?? 'hands'}`, ...rest }));

  it('puts chance and noise in words', () => {
    expect(lockedDoorView(atDoor())).toMatchObject({ room: PHARMACY, roomKind: 'pharmacy' });
    expect(viewWith('axe', 'keys')).toEqual([
      { by: 'unlock keys', chance: 'certain', noise: 'silent', minutes: 1, mayBreak: false, isTiring: false },
      expect.objectContaining({ by: 'pry axe', noise: 'quiet', mayBreak: true }),
      expect.objectContaining({ by: 'break axe', chance: 'good', noise: 'very-loud', mayBreak: true, isTiring: false }),
      expect.objectContaining({ by: 'break hands', chance: 'poor', mayBreak: false, isTiring: true }),
    ]);
  });

  it('gives a tired player less of a chance', () => {
    const tired = patchContestant(atDoor(), 0, { fatigue: CONFIG.sleep.exhaustedAfterHours * HOUR });
    expect(lockedDoorView(tired)?.ways[0]?.chance).toBe('slight');
  });

  it('offers only what the sim accepts', () => {
    const state = atDoor('axe', 'knife', 'keys', 'frying-pan');
    for (const { action } of lockedDoorView(state)?.ways ?? []) expect(reasonOf(state, action)).toBeNull();
  });

  it('is not there once the door is open, or when facing something else', () => {
    expect(lockedDoorView({ ...atDoor(), openedDoors: [{ site: SITE, room: PHARMACY }] })).toBeNull();
    expect(lockedDoorView(createGame(1, { contestants: 1, scenario: 'hospital-ward' }))).toBeNull();
  });
});

it('a try is recorded in the replay', () => {
  const options = { contestants: 1, scenario: 'pharmacy-hands' } as const;
  const start = createGame(1, options);
  const state = accept(step(start, HANDS));
  const parsed = parseReplay(JSON.stringify(recordAction(startReplay({ commit: 'abc1234', isDirty: false }, 1, options, start), HANDS, state)));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(playReplay(parsed.replay)).toMatchObject({ divergence: null, state });
});
