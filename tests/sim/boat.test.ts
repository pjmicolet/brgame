import { describe, expect, it } from 'vitest';
import { boatView, createGame, parseReplay, playReplay, recordAction, startReplay, step, takeTurn, type Contestant, type ContestantId, type DraftState, type EscapeItemType, type GameState, type LargeKind, type Site } from '../../src/sim/index.ts';
import { checkBoat } from '../../src/sim/boat.ts';
import { codePlaces } from '../../src/sim/collar-code.ts';
import { createItem } from '../../src/sim/items.ts';
import { LARGE_PLACES } from '../../src/sim/large-places.ts';
import { explore } from '../../src/sim/paths.ts';
import { describePlace, hoardsIn, placeOfSite, type Place } from '../../src/sim/places.ts';
import { placeTexts } from '../../src/sim/readings.ts';
import { inspect } from '../../src/sim/search.ts';
import { alone, DUSK, MINUTE, roomOf, RULES, scenario, SEEDS, SOLDIERS, typesOf, withLuck } from './harbour-setup.ts';
import { accept, patchContestant, perform, playerOf, soloGame } from './helpers.ts';
import { ASLEEP } from './people.ts';

const leave = (...chosen: ContestantId[]) => ({ type: 'leave-by-boat', with: chosen }) as const;
const GROUP = scenario('boat-group', 2);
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
    expect(perform(GROUP, leave(1, 2)).state).toMatchObject({ outcome: 'escaped', aboard: [1, 2] });
    expect(perform(GROUP, leave(2)).state).toMatchObject({ outcome: 'escaped', aboard: [2] });
  });

  it('is an escape even if nobody else is left alive', () => {
    const start = patchContestant(alone('quay', DUSK), 0, { collar: 'disarmed', items: [createItem('boat-fuel'), createItem('boat-battery')] });
    expect(perform({ ...start, harbour: { wounds: deadSoldiers(0), alarm: null } }, leave()).state.outcome).toBe('escaped');
  });

  it('kills whoever has a live collar at sea, and nobody gets away', () => {
    const { state, events } = perform(patchContestant(GROUP, 0, { collar: 'live' }), leave(1, 2));
    expect(typesOf(events)).toEqual(['left-by-boat', 'died', 'ended']);
    expect(playerOf(state).death).toMatchObject({ cause: 'detonation' });
    expect(state).toMatchObject({ outcome: 'died', aboard: [1, 2] });
  });

  it('plays back exactly from a replay', () => {
    const options = { scenario: 'boat-group' } as const;
    const state = accept(step(GROUP, leave(1, 2)));
    const replay = recordAction(startReplay({ commit: 'a', isDirty: false }, GROUP.seed, options, GROUP), leave(1, 2), state);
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
    const start = [0, 2].reduce((state, id) => patchContestant(state, id, STURDY), patchContestant(GROUP, 1, { health: 1 }));
    const { state } = perform(withLuck(underFire(start), 1), leave(1, 2));
    expect(state.contestants[1]?.death?.cause).toBe('soldiers');
    expect(state).toMatchObject({ outcome: 'escaped', aboard: [2] });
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
    const encounter = { other: 5, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null } as const;
    expect(reasonFor({ ...GROUP, encounter })).toBe('in-encounter');
  });

  it('with more people than seats', () => {
    expect(RULES.boat.seats).toBe(3);
    expect(reasonFor(GROUP, 1, 2, 3)).toBe('boat-full');
  });

  it('with a stranger', () => {
    expect(reasonFor(GROUP, 5)).toBe('cannot-come');
  });

  it('with a companion who is far, asleep, or has a live collar', () => {
    const cases = [
      ['far', { location: { place: playerOf(GROUP).location!.place, room: roomOf('boat-shed') } }],
      ['asleep', ASLEEP],
      ['live-collar', { collar: 'live' }],
    ] as const;
    for (const [whyNot, changes] of cases) {
      const state = patchContestant(GROUP, 1, changes as Partial<Contestant>);
      expect(boatView(state)?.companions).toEqual([{ id: 1, canCome: false, whyNot }, { id: 2, canCome: true }]);
      expect(reasonFor(state, 1, 2)).toBe('cannot-come');
      expect(reasonFor(state, 2)).toBeNull();
    }
  });

  it('with a list that makes no sense, or for anyone but the player', () => {
    for (const chosen of [[1, 1], [0.5], '1', undefined]) {
      expect(step(GROUP, { type: 'leave-by-boat', with: chosen as number[] })).toMatchObject({ ok: false, reason: 'invalid-action' });
    }
    expect(checkBoat(GROUP, GROUP.contestants[1] as Contestant, leave())).toBe('invalid-action');
    expect(takeTurn(GROUP, 1, leave()).ok).toBe(false);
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

/** Rooms that take no key and no torch. */
function openRooms(kind: LargeKind, { rooms }: Place): Set<number> {
  const dark: readonly unknown[] = LARGE_PLACES[kind].locks.darkRooms;
  const open = new Set([0]);
  for (const room of open) {
    for (const door of rooms[room]?.doors ?? []) if (!dark.includes(rooms[door]?.kind)) open.add(door);
  }
  return open;
}

/** What it takes to escape and can be had without a key or torch, in places that can be walked to. */
function withinReach(seed: number): string[] {
  const state = soloGame(seed);
  const { map, sites } = state;
  const ground = explore(map, playerOf(state).position, [], map.width * map.height);
  return sites.flatMap((site) => {
    if (!(site.kind in LARGE_PLACES) || !ground.includes(site.position)) return [];
    const kind = site.kind as LargeKind;
    const place = describePlace(state, placeOfSite(site));
    const open = openRooms(kind, place);
    const isOpen = (thing: number) => open.has(place.things[thing]?.room ?? -1);
    const items = hoardsIn(state, place).filter(({ item, thing }) => item.type in FOUND_IN && isOpen(thing)).map(({ item }) => `${item.type} in ${kind}`);
    const parts = [...placeTexts(seed, kind, place.things)].filter(([thing, { tells }]) => tells === 'code-part' && isOpen(thing)).map(() => `part in ${kind}`);
    return [...items, ...parts];
  });
}

// The way across the harbour at night is in `harbour.test.ts`.
it('every island has all it takes to escape, once and within reach', { timeout: 60_000 }, () => {
  const needed = [...codePlaces().map((kind) => `part in ${kind}`), ...ESCAPE_ITEMS.map((type) => `${type} in ${FOUND_IN[type]}`)].sort();
  expect(needed).toHaveLength(7);
  for (const seed of SEEDS) expect(withinReach(seed).sort(), `seed ${seed}`).toEqual(needed);
});
