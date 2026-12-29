import { describe, expect, it, onTestFinished } from 'vitest';
import {
  actionCost,
  CONFIG,
  createGame,
  isAlive,
  isInActiveZone,
  isWalkable,
  quadrantAt,
  simulateGame,
  step,
  targetZoneCount,
  terrainAt,
  visibleScene,
  type Action,
  type Contestant,
  type GameState,
  type HospitalRoomKind,
  type PlanRoom,
  type Position,
  type Scene,
  type Site,
  type Temperament,
  type Traits,
  type Mind,
} from '../../src/sim/index.ts';
import { createCharacter } from '../../src/sim/character.ts';
import { fingerprint } from '../../src/sim/fingerprint.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { generateIsland, type Island } from '../../src/sim/island.ts';
import { createMind, decide, viewOf } from '../../src/sim/npc.ts';
import { createPasts } from '../../src/sim/pasts.ts';
import { directionOf, explore } from '../../src/sim/paths.ts';
import { describePlace, hoardsIn, placeOfSite, wayBack, type Place, type Room } from '../../src/sim/places.ts';
import { createRng, RNG_STREAM } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { drawZones, permanentZones, sparedZones } from '../../src/sim/zones.ts';
import { accept, NO_PAST, patchContestant, playerOf, soloGame, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const MINUTE = 60;
const LEAVE: Action = { type: 'leave' };
const REST: Action = { type: 'rest' };
const go = (room: number): Action => ({ type: 'go', room });
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const key = ({ x, y }: Position) => `${x},${y}`;
const areaOf = (position: Position) => key(quadrantAt(position));

const ISLANDS: readonly Island[] = range(300).map(generateIsland);
const hospitalOf = ({ sites }: { sites: readonly Site[] }) => sites.find(({ kind }) => kind === 'hospital') as Site;
const game = soloGame(42);
const placeOn = ({ map, sites }: Island, seed: number): Place =>
  describePlace({ ...game, seed, map, sites }, placeOfSite(hospitalOf({ sites })));
const PLACES = ISLANDS.map(placeOn);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
const planOf = ({ floorPlan }: Room) => floorPlan as PlanRoom;

/** They came later as well. */
const withoutRadars = (sites: readonly Site[]): Site[] =>
  sites.map((site) => ({ ...site, items: site.items.filter(({ type }) => type !== 'radar') }));

describe('the rest of the island', () => {
  it('is what it was before there was a hospital', () => {
    // From the commit before it was added, each for twenty seeds.
    const BEFORE = [
      'd6a9a47dad48e03f', 'cbaaa8d61431722b', 'dc5f4f486bb1886c', 'a9904ebdbe5e2266', '2101669127cfcbe4',
      'fb1684ffffc1ae92', 'cb12e6cd9ba35e73', '234d51c813bdec16', 'd6018b10d11bdd3c', '5fdb1be1ce3164d7',
    ];
    const describeIsland = ({ map, start, sites }: Island, seed: number) => {
      const others = withoutRadars(sites).filter(({ kind }) => kind !== 'hospital');
      const state = { ...game, seed, map, sites: others, time: 0 };
      const places = others
        .filter(({ kind }) => kind !== 'base')
        .map((site) => {
          const place = describePlace(state, placeOfSite(site));
          const rooms = place.rooms.map(({ kind, doors, secondExit }) => ({ kind, doors, secondExit }));
          expect(place.rooms.every(({ canLeave, floorPlan }) => canLeave && floorPlan === null)).toBe(true);
          return { kind: place.kind, rooms, things: place.things, hoards: hoardsIn(state, place) };
        });
      return { map, start, sites: others, places };
    };
    const now = BEFORE.map((_, i) =>
      fingerprint(ISLANDS.slice(20 * i, 20 * (i + 1)).map((island, j) => describeIsland(island, 20 * i + j))),
    );
    expect(now).toEqual(BEFORE);
  });

  it('is lived on as before, by everyone, when the hospital is taken away', { timeout: 60_000 }, () => {
    // `simulateGame` for each seed, from the commit before the hospital was added.
    const BEFORE = { 1: '300e175a46f6c151', 2: 'ae970f6fd053e986' };
    // Sleep did not heal anyone then, and nobody was out for revenge.
    const { sleep, npc, revenge } = CONFIG;
    const [healing, hurtSleepsEarlierHours] = [sleep.healing, npc.hurtSleepsEarlierHours];
    onTestFinished(() => {
      Object.assign(revenge, { isOn: true });
      Object.assign(sleep, { healing });
      Object.assign(npc, { hurtSleepsEarlierHours });
    });
    Object.assign(revenge, { isOn: false });
    Object.assign(sleep, { healing: 0 });
    Object.assign(npc, { hurtSleepsEarlierHours: 0 });
    for (const [text, before] of Object.entries(BEFORE)) {
      const seed = Number(text);
      const start = setUpGame(seed);
      const sites = withoutRadars(start.sites).filter(({ kind }) => kind !== 'hospital');
      const rng = createRng(seed, RNG_STREAM.play);
      const zones = { active: [], announced: drawZones(rng, start.map, [], 2, permanentZones(sites)) };
      const spectator = createRng(seed, RNG_STREAM.spectator);
      const contestants = start.contestants.map((one) => {
        if (one.mind) return one;
        const character = createCharacter(spectator, []);
        const [past = NO_PAST] = createPasts(spectator, [one], [character]);
        return { ...one, mind: createMind(character, past, one.departsAt) };
      });
      const { state } = playNpcs({ ...start, rng, sites, zones, contestants, outlivesPlayer: true });
      // What there was to keep track of then.
      const { inquiries, warnings, accusations, rumours, seenDead, killings, ...rest } = state;
      expect([inquiries, warnings, accusations, rumours, seenDead, killings]).toEqual([[], [], [], [], [], []]);
      const people = state.contestants.map((one) => {
        const { revenge: none, ...mind } = one.mind as Mind;
        expect(none).toBeNull();
        return { ...one, mind };
      });
      expect(fingerprint({ ...rest, contestants: people } as unknown as GameState), `seed ${seed}`).toBe(before);
    }
  });
});

describe('where the hospital is', () => {
  it('is one place on each island that can be walked to, apart from the rest', () => {
    ISLANDS.forEach(({ map, sites, start }, seed) => {
      const label = `seed ${seed}`;
      expect(sites.filter(({ kind }) => kind === 'hospital'), label).toHaveLength(1);
      const hospital = hospitalOf({ sites });
      expect(hospital, label).toMatchObject({ id: sites.length - 1, items: [] });
      expect(isWalkable(terrainAt(map, hospital.position)), label).toBe(true);
      expect(areaOf(hospital.position), label).not.toBe(areaOf(start));
      expect(explore(map, start, [], 128 * 128).includes(hospital.position), label).toBe(true);
      const gaps = sites
        .filter(({ id }) => id !== hospital.id)
        .map(({ position: { x, y } }) => Math.abs(x - hospital.position.x) + Math.abs(y - hospital.position.y));
      expect(Math.min(...gaps), label).toBeGreaterThanOrEqual(CONFIG.sites.spacing);
    });
    expect(new Set(ISLANDS.map((island) => areaOf(hospitalOf(island).position))).size).toBeGreaterThan(20);
  });

  it('never closes on days 1 to 3 and may close later, without closing less of the island', { timeout: 60_000 }, () => {
    expect(CONFIG.zones.hospitalOpenDays).toBe(3);
    const closedOn = new Map<number, number>();
    ISLANDS.slice(0, 200).forEach(({ map, sites }, seed) => {
      const home = areaOf(hospitalOf({ sites }).position);
      const rng = createRng(seed, RNG_STREAM.play);
      let active: Position[] = [];
      for (let day = 2; day <= CONFIG.run.days; day++) {
        const spared = sparedZones(sites, day);
        expect(spared.map(key)).toEqual(day <= 3 ? [home] : []);
        active = drawZones(rng, map, active, day, permanentZones(sites), spared);
        // No island in this range has to settle for fewer.
        expect(active.length, `seed ${seed}, day ${day}`).toBe(targetZoneCount(map, day));
        if (active.some((area) => key(area) === home)) closedOn.set(day, (closedOn.get(day) ?? 0) + 1);
      }
    });
    expect([...closedOn.keys()].sort()).toEqual([4, 5, 6, 7]);
    // On the last day, 56% of all areas are closed.
    expect(closedOn.get(7)).toBeGreaterThan(80);
  });

  it('stays open when the draw has to be built up area by area', () => {
    // As in zones.test.ts: islets nobody could leave, and two areas joined by a road.
    const rows = range(128).map((y) => {
      if (y === 8) return ','.repeat(32) + '~'.repeat(96);
      if (y === 40) return `${'~'.repeat(8)},${'~'.repeat(7)}`.repeat(6).padEnd(128, '~');
      return '~'.repeat(128);
    });
    const map = { width: 128, height: 128, rows };
    for (const seed of range(30)) {
      expect(drawZones(createRng(seed, 0), map, [], 7, [], [{ x: 0, y: 0 }])).toEqual([{ x: 1, y: 0 }]);
    }
  });
});

describe('the layout of the hospital', () => {
  it('has every room once, all joined by doors that work both ways', () => {
    PLACES.forEach(({ kind, rooms }, seed) => {
      expect(kind).toBe('hospital');
      expect(rooms.map((room) => room.kind)).toEqual([...HOSPITAL_ROOMS]);
      expect(rooms[0]?.kind).toBe('entrance-hall');
      const reached = new Set([0]);
      for (const room of reached) for (const door of rooms[room]?.doors ?? []) reached.add(door);
      expect(reached.size, `seed ${seed}`).toBe(rooms.length);
      rooms.forEach(({ doors }, number) => {
        for (const door of doors) expect(rooms[door]?.doors).toContain(number);
      });
    });
  });

  it('joins the rooms as designed', () => {
    const doorsOf = (kind: HospitalRoomKind) =>
      (PLACES[0] as Place).rooms[numberOf(kind)]?.doors.map((door) => HOSPITAL_ROOMS[door]).sort();
    expect(doorsOf('entrance-hall')).toEqual(['front-corridor']);
    expect(doorsOf('front-corridor')).toEqual(['back-corridor', 'entrance-hall', 'pharmacy', 'waiting-room', 'ward']);
    expect(doorsOf('back-corridor')).toEqual(['front-corridor', 'operating-theatre', 'records', 'stairs', 'x-ray-room']);
    expect(doorsOf('stairs')).toEqual(['back-corridor', 'basement-corridor']);
    expect(doorsOf('basement-corridor')).toEqual(['mortuary', 'stairs']);
  });

  it('has a floor plan where rooms never overlap and doors are where rooms meet', () => {
    PLACES.forEach(({ rooms }, seed) => {
      const problems: string[] = [];
      const isIn = ({ x, y, width, height }: PlanRoom, at: Position) =>
        at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;
      const isOnEdge = ({ x, y, width, height }: PlanRoom, at: Position) =>
        at.x === x || at.x === x + width || at.y === y || at.y === y + height;
      rooms.forEach((room, a) => {
        const plan = planOf(room);
        rooms.slice(a + 1).forEach((other) => {
          const { floor, x, y, width, height } = planOf(other);
          const isApart =
            floor !== plan.floor || x >= plan.x + plan.width || plan.x >= x + width || y >= plan.y + plan.height || plan.y >= y + height;
          if (!isApart) problems.push(`${room.kind} overlaps ${other.kind}`);
        });
        if (plan.doors.map((door) => door.room).join() !== room.doors.join()) problems.push(`${room.kind}: doors differ`);
        for (const { room: next, position, stairs } of plan.doors) {
          const there = planOf(rooms[next] as Room);
          const back = there.doors.find((door) => door.room === a);
          if (key(back?.position as Position) !== key(position)) problems.push(`${room.kind}: door moves`);
          if (!isIn(plan, position) || !isIn(there, position)) problems.push(`${room.kind}: rooms do not touch`);
          const climb = there.floor - plan.floor;
          if (stairs !== (climb === 0 ? null : climb > 0 ? 'up' : 'down')) problems.push(`${room.kind}: stairs`);
          if (climb === 0 && !(isOnEdge(plan, position) && isOnEdge(there, position))) problems.push(`${room.kind}: door not in a wall`);
          // Not in a corner, where the rooms would only meet at a point.
          const isInCorner = [plan, there].some(
            (one) => (position.x === one.x || position.x === one.x + one.width) && (position.y === one.y || position.y === one.y + one.height),
          );
          if (climb === 0 && isInCorner) problems.push(`${room.kind}: door in a corner`);
        }
        if ((plan.exit !== null) !== room.canLeave) problems.push(`${room.kind}: exit differs`);
        if (plan.exit && !(isIn(plan, plan.exit) && isOnEdge(plan, plan.exit))) problems.push(`${room.kind}: exit not in a wall`);
      });
      expect(problems, `seed ${seed}`).toEqual([]);
      expect(new Set(rooms.map((room) => planOf(room).floor))).toEqual(new Set([0, -1]));
    });
  });

  it('can be left by the entrance, and on some islands by a back door in the back corridor', () => {
    const withBackDoor = PLACES.filter(({ rooms, things }) => {
      const back = rooms[numberOf('back-corridor')] as Room;
      const exits = rooms.filter(({ canLeave }) => canLeave).map(({ kind }) => kind);
      expect(exits).toEqual(back.canLeave ? ['entrance-hall', 'back-corridor'] : ['entrance-hall']);
      expect(back.secondExit).toBe(back.canLeave ? 'back-door' : null);
      const doors = things.filter(({ kind }) => kind === 'back-door' || kind === 'window');
      expect(doors.map(({ room }) => room)).toEqual(back.canLeave ? [numberOf('back-corridor')] : []);
      return back.canLeave;
    });
    const share = (100 * withBackDoor.length) / PLACES.length;
    expect(Math.abs(share - CONFIG.hospital.backDoorPercent)).toBeLessThan(10);
  });

  it('is the same on every visit and differs between islands', () => {
    ISLANDS.slice(0, 50).forEach((island, seed) => expect(placeOn(island, seed)).toEqual(PLACES[seed]));

    const spots = (kind: HospitalRoomKind) =>
      new Set(PLACES.map(({ rooms }) => key(planOf(rooms[numberOf(kind)] as Room))));
    // One of two places, depending on whether the plan is mirrored.
    expect(spots('mortuary')).toEqual(new Set(['1,3', '5,3']));
    for (const kind of ['waiting-room', 'ward', 'pharmacy'] as const) expect(spots(kind).size).toBe(6);
    for (const kind of ['x-ray-room', 'operating-theatre', 'records', 'stairs'] as const) expect(spots(kind).size).toBe(4);
    HOSPITAL_ROOMS.forEach((_, room) => {
      const furniture = PLACES.map(({ things }) => things.filter((thing) => thing.room === room).map(({ kind }) => kind).join());
      expect(new Set(furniture).size, HOSPITAL_ROOMS[room]).toBeGreaterThan(1);
    });
  });

  it('has something in each room, each in a spot of its own, and holds nothing for now', () => {
    PLACES.forEach((place) => {
      HOSPITAL_ROOMS.forEach((kind, room) => {
        const spots = place.things.filter((thing) => thing.room === room).map(({ spot }) => Object.values(spot).join());
        expect(spots.length, kind).toBeGreaterThan(0);
        expect(new Set(spots).size, kind).toBe(spots.length);
      });
      expect(hoardsIn(game, place)).toEqual([]);
    });
  });
});

/** Alone on an island, standing at the hospital, or in one of its rooms. */
function at(seed: number, room: number | null, changes: Partial<Contestant> = {}): GameState {
  const state = soloGame(seed);
  const hospital = hospitalOf(state);
  const location = room === null ? null : { place: placeOfSite(hospital), room };
  return patchContestant(state, 0, { position: hospital.position, location, discovered: [hospital.id], ...WELL_FED, ...changes });
}
const sceneOf = (state: GameState, id = 0) => visibleScene(state, id) as Scene;
/** An island with a back door and one without. */
const [WITH, WITHOUT] = [true, false].map((isWanted) =>
  PLACES.findIndex(({ rooms }) => rooms[numberOf('back-corridor')]?.canLeave === isWanted),
) as [number, number];

describe('walking through the hospital', () => {
  it('reaches every room and gets back out by actions alone', () => {
    for (const seed of [...range(20), WITH, WITHOUT]) {
      let state = accept(step(at(seed, null), { type: 'enter' }));
      expect(sceneOf(state)).toMatchObject({ placeKind: 'hospital', room: 0, roomKind: 'entrance-hall', canLeave: true });
      const seen = new Set<string>();
      const visit = (from: number | null): void => {
        const { room, roomKind, doors } = sceneOf(state);
        seen.add(roomKind);
        for (const door of doors) {
          if (door === from) continue;
          state = accept(step(state, go(door)));
          visit(room);
          state = accept(step(state, go(room)));
        }
      };
      visit(null);
      expect(seen).toEqual(new Set(HOSPITAL_ROOMS));
      state = accept(step(state, LEAVE));
      expect(playerOf(state)).toMatchObject({ location: null, position: hospitalOf(state).position });
    }
  });

  it('allows leaving only from the entrance hall, and from the back corridor if it has a back door', () => {
    for (const [seed, exits] of [[WITH, ['entrance-hall', 'back-corridor']], [WITHOUT, ['entrance-hall']]] as const) {
      HOSPITAL_ROOMS.forEach((kind, room) => {
        const state = at(seed, room);
        const canLeave = (exits as readonly string[]).includes(kind);
        expect(sceneOf(state).canLeave, kind).toBe(canLeave);
        const result = step(state, LEAVE);
        if (canLeave) expect(playerOf(accept(result)).location).toBeNull();
        else expect(result).toEqual({ ok: false, state, reason: 'no-way-out' });
      });
    }
  });

  it('shows one room at a time, and of the others only that a door leads there', () => {
    const scene = sceneOf(at(WITH, numberOf('stairs')));
    expect(Object.keys(scene.floorPlan as PlanRoom).sort()).toEqual(['doors', 'exit', 'floor', 'height', 'width', 'x', 'y']);
    for (const door of scene.floorPlan?.doors ?? []) expect(Object.keys(door).sort()).toEqual(['position', 'room', 'stairs']);
    expect(scene.floorPlan?.doors.map(({ stairs }) => stairs).sort()).toEqual(['down', null]);
    const text = JSON.stringify(scene);
    for (const kind of HOSPITAL_ROOMS) expect(text.includes(`"${kind}"`), kind).toBe(kind === 'stairs');
  });

  it('leaves someone who sets out in time enough to get out of a closing area', () => {
    // The zones allow for the slowest person walking 31 steps after a long sleep. See `escapeSteps`.
    const dying = { ...playerOf(game), health: 1, fatigue: CONFIG.sleep.exhaustedAfterHours * HOUR };
    const steps = 31 * actionCost(dying, { type: 'move', direction: 'north' });
    const sleep = actionCost(dying, { type: 'sleep', hours: CONFIG.zones.escapeSleepHours });
    const deepest = Math.max(...PLACES.flatMap((place) => place.rooms.map((_, room) => wayBack(place, room).length)));
    expect(deepest).toBe(5);
    const wayOut = deepest * actionCost(dying, go(0)) + actionCost(dying, LEAVE);
    expect(wayOut).toBe(12 * MINUTE);
    expect(sleep + steps + wayOut).toBeLessThan(DAY);
  });
});

const ORDINARY: Traits = { loyal: 50, generous: 50, bold: 50, calm: 50, trusting: 50, honest: 50 };
const TRAITS: Record<Temperament, Traits> = {
  cautious: { ...ORDINARY, calm: 80 },
  bold: { ...ORDINARY, bold: 80 },
  restless: { ...ORDINARY, calm: 20 },
};
const mindOf = (temperament: Temperament, goal: 'truth' | 'refuse' = 'truth') => ({
  ...createMind({ traits: TRAITS[temperament], value: 'fairness', goal: { kind: goal, target: null }, feelings: [] }, NO_PAST, 0),
  lingerUntil: 0,
  hasScattered: true,
});

/** The player, out of harm's way, and an NPC in a room of the hospital. */
function withNpc(seed: number, room: number, time: number, changes: Partial<Contestant>): GameState {
  const state = at(seed, null, { collar: 'disarmed', nourishedUntil: 30 * DAY, position: soloGame(seed).contestants[0]?.position as Position });
  const place = placeOfSite(hospitalOf(state));
  const npc = { ...playerOf(state), id: 1, collar: 'live' as const, position: hospitalOf(state).position, location: { place, room } };
  return { ...state, time, zones: { active: [], announced: [] }, contestants: [playerOf(state), { ...npc, ...changes }] };
}

describe('NPCs in the hospital', () => {
  const deepest = numberOf('mortuary');
  const npcIn = (state: GameState) => state.contestants[1] as Contestant;

  it('know the way back to the entrance from any room', () => {
    PLACES.slice(0, 50).forEach((place) => {
      expect(wayBack(place, 0)).toEqual([]);
      place.rooms.forEach((_, room) => {
        const way = wayBack(place, room);
        expect(way.at(-1) ?? room).toBe(0);
        [room, ...way].reduce((from, to) => {
          expect(place.rooms[from]?.doors).toContain(to);
          return to;
        });
      });
    });
  });

  it.each(['cautious', 'bold', 'restless'] as const)('walk out by themselves from the deepest room when %s', (temperament) => {
    for (const goal of ['truth', 'refuse'] as const) {
      for (const seed of range(8)) {
        let state = withNpc(seed, deepest, 6 * HOUR, { mind: mindOf(temperament, goal) });
        for (let hour = 0; hour < 12 && npcIn(state).location !== null; hour++) state = accept(step(state, REST));
        const { location, position } = npcIn(state);
        const isOut = location === null || key(position) !== key(hospitalOf(state).position);
        expect(isOut, `seed ${seed}, ${goal}`).toBe(true);
      }
    }
  });

  it('get out in time when the area closes at the next dawn, even barely alive', { timeout: 60_000 }, () => {
    for (const temperament of ['cautious', 'bold', 'restless'] as const) {
      for (const health of [100, 5]) {
        for (const seed of range(8)) {
          const hospital = hospitalOf(ISLANDS[seed] as Island).position;
          const npc = { mind: mindOf(temperament), health, fatigue: 14 * HOUR };
          let state: GameState = {
            ...withNpc(seed, deepest, 3 * DAY, npc),
            zones: { active: [], announced: [quadrantAt(hospital)] },
          };
          while (state.time <= 4 * DAY) state = accept(step(state, REST));
          const label = `seed ${seed}, ${temperament}, health ${health}`;
          expect(isAlive(npcIn(state)), label).toBe(true);
          expect(isInActiveZone(state, hospital) && isInActiveZone(state, npcIn(state).position), label).toBe(false);
        }
      }
    }
  });

  it('allow for the way out when deciding how long they can stay', () => {
    // Someone hurt with food would rather rest until it gets urgent.
    const npc: Partial<Contestant> = {
      mind: { ...mindOf('bold'), announcement: { isMissed: false, until: 4 * DAY } },
      health: 40,
      items: [{ kind: 'food', type: 'bread', owner: null }],
      nourishedUntil: 30 * DAY,
    };
    const hurt = { ...playerOf(game), ...npc };
    const pace = actionCost(hurt, REST) / HOUR;
    const urgentAt = CONFIG.npc.temperaments.bold.leaveHours * pace * HOUR;
    const inside = 5 * actionCost(hurt, go(0));
    const choose = (room: number, left: number) => {
      const state = withNpc(3, room, 4 * DAY - left, npc);
      const closing = { ...state, zones: { active: [], announced: [quadrantAt(hospitalOf(state).position)] } };
      return decide(viewOf(closing, 1), hurt.mind ?? mindOf('bold'), createRng(1, 0)).action;
    };
    expect(choose(deepest, urgentAt + inside + MINUTE)).toEqual(REST);
    expect(choose(deepest, urgentAt + inside - MINUTE)).toEqual(go(numberOf('basement-corridor')));
    expect(choose(0, urgentAt + inside - MINUTE)).toEqual(REST);
    expect(choose(0, urgentAt - MINUTE)).toEqual(LEAVE);
  });

  it('do not go there of their own accord yet', { timeout: 60_000 }, () => {
    for (const seed of range(3)) {
      const end = simulateGame(200 + seed);
      const place = placeOfSite(hospitalOf(end));
      expect(end.outcome).not.toBeNull();
      expect(end.contestants.filter(({ mind }) => mind?.entered.includes(place))).toEqual([]);
      expect(end.traces[place]).toBeUndefined();
    }
  });
});

describe('companions at the hospital', () => {
  /** The player leads a companion, who has nothing pressing to do. */
  const together = (room: number | null, companion: Partial<Contestant>): GameState => {
    const alone = at(5, room);
    const mate = { ...playerOf(alone), id: 1, mind: mindOf('bold'), location: null, ...companion };
    return { ...alone, time: 6 * HOUR, contestants: [playerOf(alone), mate], groups: [{ members: [0, 1], leader: 0 }] };
  };
  const chosen = (state: GameState) =>
    decide(viewOf(state, 1), state.contestants[1]?.mind ?? mindOf('bold'), createRng(1, 0)).action;

  it('go in after the player, and look around only in the same room', () => {
    expect(chosen(together(numberOf('ward'), {}))).toEqual({ type: 'enter' });
    expect(chosen(together(null, {}))).toEqual(REST);
    const place = placeOfSite(hospitalOf(soloGame(5)));
    expect(chosen(together(numberOf('ward'), { location: { place, room: numberOf('ward') } })).type).toBe('inspect');
    expect(chosen(together(numberOf('ward'), { location: { place, room: 0 } }))).toEqual(go(numberOf('front-corridor')));
  });

  it('go through the room that the player is in, and then stay there', () => {
    let state = { ...together(0, {}), time: 0 };
    for (let quarter = 0; quarter < 44; quarter++) {
      state = accept(step(state, inspectAgain(state)));
      expect(state.contestants[1]?.location?.room).toBe(0);
    }
    const isSearched = ({ isOpened, canHide }: Scene['things'][number]) => isOpened || !canHide;
    expect(sceneOf(state).things.filter(isSearched).length).toBeGreaterThan(1);
  });

  it('come out again from the deepest room when the player walks away, and catch up', () => {
    const place = placeOfSite(hospitalOf(soloGame(5)));
    let state = together(null, { location: { place, room: numberOf('mortuary') } });
    const reach = explore(state.map, playerOf(state).position, [], 12);
    for (const letter of reach.routeTo(reach.size - 1)) {
      state = accept(step(state, { type: 'move', direction: directionOf(letter) ?? 'north' }));
    }
    const [player, mate] = state.contestants as [Contestant, Contestant];
    expect(mate.location).toBeNull();
    expect(Math.abs(mate.position.x - player.position.x) + Math.abs(mate.position.y - player.position.y)).toBeLessThanOrEqual(3);
  });
});

/** Look through the first thing in the room, which takes a short while. */
const inspectAgain = (state: GameState): Action => ({ type: 'inspect', thing: sceneOf(state).things[0]?.id ?? 0 });

describe('a run with the hospital', () => {
  it('starts with someone in any room, who can carry on from there', () => {
    const state = createGame(1, { scenario: 'hospital-mortuary' });
    expect(sceneOf(state)).toMatchObject({ roomKind: 'mortuary', canLeave: false });
    expect(step(state, REST).ok).toBe(true);
  });
});
