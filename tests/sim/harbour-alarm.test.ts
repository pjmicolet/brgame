import { describe, expect, it } from 'vitest';
import { companionsView, CONFIG, harbourView, parseReplay, playReplay, recordAction, simulateGame, startReplay, step, type Action, type GameEvent, type GameState } from '../../src/sim/index.ts';
import { required } from '../../src/sim/assert.ts';
import { createItem } from '../../src/sim/items.ts';
import { healthOfSoldier, isAlarm, livingSoldiers, roomOfSoldier } from '../../src/sim/soldiers.ts';
import { alone, DUSK, MINUTE, performAll, roomOf, RULES, scenario, SEEDS, SOLDIERS, typesOf, withLuck } from './harbour-setup.ts';
import { accept, patchContestant, perform, playerOf, roundTrip, soloGame } from './helpers.ts';

const REST: Action = { type: 'rest' };
const ATTACK: Action = { type: 'attack-soldier', soldier: 0 };
const FORWARD: Action = { type: 'step', way: 'forward' };
const times = (count: number, action: Action): Action[] => Array.from({ length: count }, () => action);
const TO_GATE: Action[] = [{ type: 'turn', facing: 'north' }, FORWARD, FORWARD];
/** From the yard through the gate and the dunes, and out. */
const OUT: Action[] = [
  { type: 'turn', facing: 'west' }, FORWARD, FORWARD,
  { type: 'turn', facing: 'south' }, FORWARD, FORWARD, FORWARD,
  { type: 'turn', facing: 'west' }, FORWARD,
];
const LUCK = SEEDS.slice(0, 40);
const SPOTTED = scenario('harbour-spotted', 1);
const alarmIn = ({ harbour }: GameState) => required(harbour?.alarm, 'There is no alarm');
const isDead = (state: GameState) => playerOf(state).health <= 0;

/** Each seed whose group meets the soldier of the gate, and fights him until he or the player is dead or he is out of reach. */
const GROUP_FIGHTS: { state: GameState; events: GameEvent[] }[] = SEEDS.slice(1, 50).flatMap((seed) => {
    let { state, events } = performAll(scenario('harbour-group', seed), TO_GATE);
    if (!harbourView(state)?.soldiers.some(({ id }) => id === 0)) return [];
    while (!state.outcome && harbourView(state)?.soldiers.some(({ id }) => id === 0)) {
      const round = perform(state, ATTACK);
      state = round.state;
      events = [...events, ...round.events];
    }
    return [{ state, events }];
});

describe('an alarm', () => {
  it('brings the other soldiers to where the group was seen, a room at a time', () => {
    const state = SPOTTED;
    const { room, since, from } = alarmIn(state);
    expect(SOLDIERS.map((soldier) => roomOfSoldier(state, soldier, since))).toEqual(from);
    const enough = since + 7 * RULES.secondsPerRoom;
    expect(SOLDIERS.map((soldier) => roomOfSoldier(state, soldier, enough))).toEqual(SOLDIERS.map(() => room));
  });

  it('ends some minutes after the group was last seen, to the second', () => {
    const { until } = alarmIn(SPOTTED);
    expect(until - SPOTTED.time).toBe(RULES.alarmMinutes * MINUTE);
    expect(isAlarm({ ...SPOTTED, time: until - 1 })).toBe(true);
    expect(isAlarm({ ...SPOTTED, time: until })).toBe(false);
  });

  it('is told to be over when it runs out on someone who hides', () => {
    const inDunes = { ...alone('dunes', DUSK), harbour: { wounds: {}, alarm: { room: roomOf('harbour-gate'), since: DUSK, from: [1, 5, 3, 6], until: DUSK + MINUTE } } };
    const { state, events } = perform(inDunes, REST);
    expect(typesOf(events)).toContain('alarm-over');
    expect(typesOf(events)).not.toContain('soldier-shot');
    expect(isAlarm(state)).toBe(false);
  });

  it('kills whoever stays, mostly within a few minutes', () => {
    const dead = LUCK.filter((luck) => isDead(performAll(withLuck(SPOTTED, luck), times(5, REST)).state));
    expect(dead.length).toBeGreaterThan(LUCK.length * 0.8);
  });

  it('can be survived by running out at once, which ends it', () => {
    const runs = LUCK.map((luck) => performAll(withLuck(SPOTTED, luck), OUT));
    const alive = runs.filter(({ state }) => !isDead(state));
    expect(alive.length).toBeGreaterThan(LUCK.length * 0.7);
    for (const { state, events } of alive) {
      expect(playerOf(state).location).toBeNull();
      expect(typesOf(events)).toContain('alarm-over');
      expect(isAlarm(state)).toBe(false);
      expect(harbourView(state)).toBeNull();
    }
    const shot = runs.filter(({ events }) => events.some((event) => event.type === 'soldier-shot' && event.damage !== null));
    expect(shot.length).toBeGreaterThan(0);
  });

  it('does not reach outside: no soldier shoots at someone who has left', () => {
    const { state } = performAll(withLuck(SPOTTED, 3), OUT);
    const { events } = performAll(state, times(5, REST));
    expect(typesOf(events).filter((type) => type.startsWith('soldier'))).toEqual([]);
  });
});

describe('death by a soldier', () => {
  const lastRest = (() => {
    const hurt = patchContestant(SPOTTED, 0, { health: 1 });
    const luck = LUCK.find((one) => isDead(performAll(withLuck(hurt, one), [REST]).state)) as number;
    return perform(withLuck(hurt, luck), REST).state;
  })();

  it('has a cause of its own and is nobody\'s murder', () => {
    expect(playerOf(lastRest).death).toEqual({ cause: 'soldiers', time: lastRest.time });
    expect(lastRest.outcome).not.toBeNull();
  });

  it('of a companion is seen by the player', () => {
    const group = performAll(scenario('harbour-group', 1), TO_GATE).state;
    const { state } = performAll(group, [ATTACK]);
    const [mate] = companionsView(state);
    const hurt = patchContestant(patchContestant(state, mate?.id as number, { health: 1 }), 0, { health: 1000, maxHealth: 1000 });
    const after = LUCK.map((luck) => perform(withLuck(hurt, luck), REST).state).find(({ contestants }) => (contestants[mate?.id as number]?.health ?? 1) <= 0);
    expect(after?.contestants[mate?.id as number]?.death).toMatchObject({ cause: 'soldiers' });
    expect(after?.seenDead).toContain(mate?.id);
  });
});

describe('attacking a soldier', () => {
  it('is only possible in the same room', () => {
    const inBarracks = alone('barracks', 0);
    expect(step(inBarracks, ATTACK)).toMatchObject({ ok: false, reason: 'out-of-reach' });
    expect(step(alone('harbour-gate', 0), { type: 'attack-soldier', soldier: 1 })).toMatchObject({ ok: false, reason: 'out-of-reach' });
    expect(step(alone('harbour-gate', 0), { type: 'attack-soldier', soldier: 0.5 })).toMatchObject({ ok: false, reason: 'invalid-action' });
    expect(step(patchContestant(soloGame(1), 0, { departsAt: 0, location: null }), ATTACK)).toMatchObject({ ok: false, reason: 'not-in-location' });
  });

  it('raises the alarm', () => {
    expect(isAlarm(perform(alone('harbour-gate', 0), ATTACK).state)).toBe(true);
  });

  it('nearly always costs someone alone with a knife their life', () => {
    const armed = patchContestant(SPOTTED, 0, { items: [createItem('knife')] });
    const wins = LUCK.filter((luck) => {
      let state = withLuck(armed, luck);
      while (!state.outcome && livingSoldiers(state).includes(0)) state = accept(step(state, ATTACK));
      return !state.outcome;
    });
    expect(wins.length).toBeLessThanOrEqual(LUCK.length * 0.1);
  });

  it('usually ends well for three armed people, but not always for all of them', () => {
    const won = GROUP_FIGHTS.filter(({ events }) => typesOf(events).includes('soldier-killed'));
    expect(won.length).toBeGreaterThan(GROUP_FIGHTS.length * 0.7);
    const lost = GROUP_FIGHTS.filter(({ state }) => state.contestants.some(({ death }) => death?.cause === 'soldiers'));
    expect(lost.length).toBeGreaterThan(0);
  });

  it('leaves a dead soldier dead: he is nowhere, no longer attacked, and still dead the next day', () => {
    const { state } = GROUP_FIGHTS.find(({ state: one }) => !livingSoldiers(one).includes(0)) as { state: GameState };
    expect(healthOfSoldier(state, 0)).toBeLessThanOrEqual(0);
    expect(step(state, ATTACK)).toMatchObject({ ok: false, reason: 'out-of-reach' });
    expect(livingSoldiers({ ...state, time: state.time + CONFIG.time.hoursPerDay * 3600 })).toEqual([1, 2, 3]);
  });
});

it('plays back exactly from a replay, and survives saving', () => {
  const options = { scenario: 'harbour-group' } as const;
  let state = scenario('harbour-group', 1);
  let replay = startReplay({ commit: 'a', isDirty: false }, 1, options, state);
  for (const action of [{ type: 'watch-soldiers' } as const, ...TO_GATE, REST, REST]) {
    if (state.outcome) break;
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
  }
  if (harbourView(state)?.soldiers.some(({ id }) => id === 0)) {
    state = accept(step(state, ATTACK));
    replay = recordAction(replay, ATTACK, state);
  }
  expect(state.harbour).toBeDefined();
  expect(state).toStrictEqual(roundTrip(state));
  const parsed = parseReplay(JSON.stringify(replay));
  if (!parsed.ok) throw new Error(parsed.error);
  const { divergence, state: played } = playReplay(parsed.replay);
  expect(divergence).toBeNull();
  expect(played).toStrictEqual(state);
});

it('nobody goes there of their own accord in a whole run', { timeout: 60_000 }, () => {
  for (const seed of [1, 2]) {
    const { sites, history, contestants } = simulateGame(seed);
    const visited = history.filter(({ visit }) => visit).map(({ site }) => sites[site as number]?.kind);
    expect(visited.length).toBeGreaterThan(0);
    expect(visited).not.toContain('harbour');
    expect(contestants.filter(({ death }) => death?.cause === 'soldiers')).toEqual([]);
  }
});
