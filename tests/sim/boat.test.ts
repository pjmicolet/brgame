import { describe, expect, it } from 'vitest';
import { boatView, createGame, parseReplay, playReplay, recordAction, startReplay, step, takeTurn, type Contestant, type ContestantId, type DraftState, type EscapeItemType, type GameState, type LargeKind, type Site } from '../../src/sim/index.ts';
import { required } from '../../src/sim/assert.ts';
import { checkBoat } from '../../src/sim/boat.ts';
import { isAlive } from '../../src/sim/condition.ts';
import { companionsOf } from '../../src/sim/groups.ts';
import { createItem } from '../../src/sim/items.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { inspect } from '../../src/sim/search.ts';
import { alone, DUSK, MINUTE, roomOf, RULES, scenario, SOLDIERS, typesOf, withLuck } from './harbour-setup.ts';
import { accept, patchContestant, perform, playerOf } from './helpers.ts';
import { ASLEEP } from './people.ts';

const leave = (...chosen: ContestantId[]) => ({ type: 'leave-by-boat', with: chosen }) as const;
const GROUP = scenario('boat-group', 2);
const [FIRST, SECOND] = companionsOf(GROUP, GROUP.playerId).map(({ id }) => id) as [ContestantId, ContestantId];
const STRANGER = required(GROUP.contestants.find((one) => isAlive(one) && ![GROUP.playerId, FIRST, SECOND].includes(one.id)), 'Nobody else is alive').id;
const STURDY = { health: 10_000, maxHealth: 10_000 };

const deadSoldiers = (from: number) => Object.fromEntries(SOLDIERS.slice(from).map((soldier) => [soldier, RULES.soldier.health]));

/** From the first soldier. The others are dead. */
const underFire = (state: GameState): GameState => ({
  ...state,
  harbour: {
    wounds: deadSoldiers(1),
    alarm: { room: roomOf('quay'), since: state.time, from: SOLDIERS.map(() => roomOf('quay')), until: state.time + MINUTE },
  },
});

function reasonFor(state: GameState, ...chosen: ContestantId[]) {
  const result = step(state, leave(...chosen));
  return result.ok ? null : result.reason;
}

describe('leaving by boat', () => {
  it('ends the run as an escape, alone', () => {
    const start = scenario('boat-ready', 1);
    const { state, events } = perform(start, leave());
    expect(events).toEqual([{ type: 'left-by-boat', contestantId: 0, with: [] }, { type: 'ended', outcome: 'escaped' }]);
    expect(state).toMatchObject({ outcome: 'escaped', aboard: [] });
    expect(state.time - start.time).toBeGreaterThanOrEqual(RULES.boat.minutes * MINUTE);
  });

  it('takes those who were chosen, and nobody else', () => {
    expect(perform(GROUP, leave(FIRST, SECOND)).state).toMatchObject({ outcome: 'escaped', aboard: [FIRST, SECOND] });
    expect(perform(GROUP, leave(SECOND)).state).toMatchObject({ outcome: 'escaped', aboard: [SECOND] });
  });

  it('is an escape even if nobody else is left alive', () => {
    const start = patchContestant(alone('quay', DUSK), 0, { collar: 'disarmed', items: [createItem('boat-fuel'), createItem('boat-battery')] });
    expect(perform({ ...start, harbour: { wounds: deadSoldiers(0), alarm: null } }, leave()).state.outcome).toBe('escaped');
  });

  it('kills whoever has a live collar at sea, and nobody gets away', () => {
    const { state, events } = perform(patchContestant(GROUP, 0, { collar: 'live' }), leave(FIRST, SECOND));
    expect(typesOf(events)).toEqual(['left-by-boat', 'died', 'ended']);
    expect(playerOf(state).death).toMatchObject({ cause: 'detonation' });
    expect(state).toMatchObject({ outcome: 'died', aboard: [FIRST, SECOND] });
  });

  it('plays back exactly from a replay', () => {
    const options = { scenario: 'boat-group' } as const;
    const state = accept(step(GROUP, leave(FIRST, SECOND)));
    const replay = recordAction(startReplay({ commit: 'a', isDirty: false }, GROUP.seed, options, GROUP), leave(FIRST, SECOND), state);
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    const played = playReplay(parsed.replay);
    expect(played.divergence).toBeNull();
    expect(played.state).toStrictEqual(state);
  });
});

describe('soldiers at the quay', () => {
  it('shoot without keeping the player from leaving', () => {
    const { state, events } = perform(underFire(patchContestant(GROUP, 0, STURDY)), leave());
    expect(typesOf(events)).toContain('soldier-shot');
    expect(typesOf(events)).not.toContain('interrupted');
    expect(state.outcome).toBe('escaped');
  });

  it('may kill someone who was chosen, and the others leave without them', () => {
    const start = [0, SECOND].reduce((state, id) => patchContestant(state, id, STURDY), patchContestant(GROUP, FIRST, { health: 1 }));
    const { state } = perform(withLuck(underFire(start), 4), leave(FIRST, SECOND));
    expect(state.contestants[FIRST]?.death?.cause).toBe('soldiers');
    expect(state).toMatchObject({ outcome: 'escaped', aboard: [SECOND] });
  });

  it('may kill the player, and the boat never leaves', () => {
    const { state, events } = perform(underFire(patchContestant(scenario('boat-ready', 1), 0, { health: 1 })), leave());
    expect(typesOf(events)).not.toContain('left-by-boat');
    expect(state.outcome).toBe('died');
    expect(state).not.toHaveProperty('aboard');
  });

  it('interrupt the player when they first notice them', () => {
    const byDay = patchContestant(alone('quay', 0), 0, { collar: 'disarmed', items: playerOf(GROUP).items });
    const { state, events } = perform(withLuck(byDay, 1), leave());
    expect(typesOf(events)).toEqual(expect.arrayContaining(['soldier-noticed', 'interrupted']));
    expect(typesOf(events)).not.toContain('left-by-boat');
    expect(state.outcome).toBeNull();
  });
});

describe('the boat cannot leave', () => {
  const without = (type: EscapeItemType) => patchContestant(GROUP, 0, { items: playerOf(GROUP).items.filter((item) => item.type !== type) });

  it('from anywhere but the quay', () => {
    const inShed = patchContestant(GROUP, 0, { location: alone('boat-shed', DUSK).contestants[0]!.location });
    expect(reasonFor(inShed)).toBe('not-at-quay');
    expect(boatView(inShed)).toBeNull();
    expect(reasonFor(patchContestant(GROUP, 0, { location: null }))).toBe('not-at-quay');
  });

  it('without fuel or a battery', () => {
    expect(reasonFor(without('boat-fuel'))).toBe('no-fuel');
    expect(reasonFor(without('boat-battery'))).toBe('no-battery');
    expect(boatView(without('boat-fuel'))).toMatchObject({ hasFuel: false, hasBattery: true });
    expect(boatView(without('boat-battery'))).toMatchObject({ hasFuel: true, hasBattery: false });
  });

  it('during an encounter', () => {
    const encounter = { other: STRANGER, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null } as const;
    expect(reasonFor({ ...GROUP, encounter })).toBe('in-encounter');
  });

  it('with more people than seats', () => {
    expect(RULES.boat.seats).toBe(3);
    expect(reasonFor(GROUP, FIRST, SECOND, STRANGER)).toBe('boat-full');
  });

  it('with a stranger', () => {
    expect(reasonFor(GROUP, STRANGER)).toBe('cannot-come');
  });

  it('with a companion who is far, asleep, or has a live collar', () => {
    const cases = [
      ['far', { location: { place: playerOf(GROUP).location!.place, room: roomOf('boat-shed') } }],
      ['asleep', ASLEEP],
      ['live-collar', { collar: 'live' }],
    ] as const;
    for (const [whyNot, changes] of cases) {
      const state = patchContestant(GROUP, FIRST, changes as Partial<Contestant>);
      expect(boatView(state)?.companions).toEqual([{ id: FIRST, canCome: false, whyNot }, { id: SECOND, canCome: true }]);
      expect(reasonFor(state, FIRST, SECOND)).toBe('cannot-come');
      expect(reasonFor(state, SECOND)).toBeNull();
    }
  });

  it('with a list that makes no sense, or for anyone but the player', () => {
    for (const chosen of [[FIRST, FIRST], [0.5], '1', undefined]) {
      expect(step(GROUP, { type: 'leave-by-boat', with: chosen as number[] })).toMatchObject({ ok: false, reason: 'invalid-action' });
    }
    expect(checkBoat(GROUP, GROUP.contestants[FIRST] as Contestant, leave())).toBe('invalid-action');
    expect(takeTurn(GROUP, FIRST, leave()).ok).toBe(false);
  });
});

it('warns of a live collar before the player leaves', () => {
  expect(boatView(scenario('boat-live-collar', 1))).toMatchObject({ isFatal: true });
  expect(boatView(GROUP)).toMatchObject({ isFatal: false, seats: 3 });
});

const FOUND_IN: Readonly<Record<EscapeItemType, LargeKind>> = { 'collar-tool': 'power-station', 'boat-battery': 'power-station', 'boat-fuel': 'harbour' };
const ESCAPE_ITEMS = Object.keys(FOUND_IN) as EscapeItemType[];

it.each(ESCAPE_ITEMS)('others leave the %s where it is, and the player finds it after them', (type) => {
  const draft = { ...createGame(1, { contestants: 2 }), traces: {} } as DraftState;
  const place = describePlace(draft, placeOfSite(draft.sites.find(({ kind }) => kind === FOUND_IN[type]) as Site));
  const thing = hoardsIn(draft, place).find(({ item }) => item.type === type)?.thing as number;
  expect(inspect(draft, draft.contestants[1] as Contestant, place.id, thing).found).toEqual([]);
  expect(inspect(draft, playerOf(draft), place.id, thing).found).toEqual([createItem(type)]);
});

// The way across the harbour at night is in `harbour.test.ts`.
