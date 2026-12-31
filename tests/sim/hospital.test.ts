import { describe, expect, it, onTestFinished } from 'vitest';
import {
  actionCost,
  CONFIG,
  createGame,
  isAlive,
  isInActiveZone,
  isWalkable,
  quadrantAt,
  step,
  targetZoneCount,
  terrainAt,
  visibleScene,
  type Action,
  type Contestant,
  type GameState,
  type HospitalRoomKind,
  type ItemType,
  type Position,
  type Scene,
  type Site,
  type SiteKind,
  type Temperament,
  type Traits,
  type Mind,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { createCharacter } from '../../src/sim/character.ts';
import { fingerprint } from '../../src/sim/fingerprint.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { generateIsland, type Island } from '../../src/sim/island.ts';
import { isLarge, largeKinds } from '../../src/sim/large-places.ts';
import { createMind, decide, viewOf } from '../../src/sim/npc.ts';
import { createPasts } from '../../src/sim/pasts.ts';
import { directionOf, explore } from '../../src/sim/paths.ts';
import { describePlace, hoardsIn, placeOfSite, wayBack, type Place, type Room } from '../../src/sim/places.ts';
import { createRng, RNG_STREAM } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { drawZones, permanentZones, sparedZones } from '../../src/sim/zones.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { accept, NO_PAST, patchContestant, perform, playerOf, soloGame, unlocked, WELL_FED } from './helpers.ts';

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
  describePlace(unlocked({ ...game, seed, map, sites }), placeOfSite(hospitalOf({ sites })));
const PLACES = ISLANDS.map(placeOn);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);

/** What came later as well. */
const LATER_ITEMS: readonly ItemType[] = ['radar', 'bandages', 'ammunition'];
const withoutLaterItems = (sites: readonly Site[]): Site[] =>
  sites.map((site) => ({ ...site, items: site.items.filter(({ type }) => !LATER_ITEMS.includes(type)) }));

/** Back then the only gun was one that hit often, and never critically. */
function useFormerGun(): void {
  const { items, fighting } = CONFIG;
  const { bag, cache } = items;
  const { weapons, shots, guns, gunMostDamagePercent } = fighting;
  onTestFinished(() => {
    Object.assign(items, { bag, cache });
    Object.assign(fighting, { weapons, shots, guns, gunMostDamagePercent });
  });
  const formerly = (table: readonly { type: string; weight: number }[]) =>
    table.filter(({ type }) => type !== 'automatic').map((one) => (one.type === 'pistol' ? { ...one, weight: 2 } : one));
  Object.assign(items, { bag: formerly(bag), cache: formerly(cache) });
  Object.assign(fighting, {
    weapons: { ...weapons, pistol: { hit: 72, damage: 44 } },
    shots: { ...shots, pistol: 5 },
    guns: { ...guns, pistol: { criticalPercent: 0, burst: 1 } },
    gunMostDamagePercent: fighting.mostDamagePercent,
  });
}

/** With that gun under its former name. */
const formerFingerprint = <T>(value: T): string =>
  fingerprint(JSON.parse(JSON.stringify(value).replaceAll('"pistol"', '"gun"')));

describe('the rest of the island', () => {
  it('is what it was before there were large places', () => {
    useFormerGun();
    const islands = range(200).map(generateIsland);
    // Each for twenty seeds, from the commit before a cache became a single crate, and so without what caches look like.
    const BEFORE = [
      '8763387edbfaa9de', '0e5a219cb2bfb0a1', '26697e1d24428e2a', '609179b5059e3ff1', '79b81d50caec0efa',
      'f75da6bdcc2c58c7', '4953af8ef9a7e4ef', '1b32cdf6ffc76253', '9ba14e8d309ef1fe', 'c1595351cc3575f7',
    ];
    const describeIsland = ({ map, start, sites }: Island, seed: number) => {
      const others = withoutLaterItems(sites).filter(({ kind }) => !isLarge(kind));
      const state = { ...game, seed, map, sites: others, time: 0 };
      const places = others
        .filter(({ kind }) => kind !== 'base' && kind !== 'cache')
        .map((site) => {
          const place = describePlace(state, placeOfSite(site));
          const rooms = place.rooms.map(({ kind, doors, secondExit }) => ({ kind, doors, secondExit }));
          expect(place.rooms.every(({ canLeave }) => canLeave) && place.building === undefined).toBe(true);
          return { kind: place.kind, rooms, things: place.things, hoards: hoardsIn(state, place) };
        });
      return { map, start, sites: others, places };
    };
    const now = BEFORE.map((_, i) =>
      formerFingerprint(islands.slice(20 * i, 20 * (i + 1)).map((island, j) => describeIsland(island, 20 * i + j))),
    );
    expect(now).toEqual(BEFORE);
  });

  it('is lived on as before, by everyone, when the large places are taken away', { timeout: 60_000 }, () => {
    useFormerGun();
    // `simulateGame` for each seed, from the commit before a cache became a single crate, but with nobody readier to attack as the days run out. Caches are food sources here, which have not changed since.
    const BEFORE = { 1: 'f10897acf5d94bc3', 2: '90a0b9087a114aef' };
    // Food lasted less long and sleep did not heal anyone then, there were no killers, anyone could tell an empty gun, nobody was out for revenge or killed a sleeping companion, nothing hardened anyone, a hidden site underfoot could be missed, being unaware made no difference beyond the free first blow, and failing to run did not make it easier.
    const { sleep, hunger, npc, revenge, killers, threats, fighting, encounters, betrayal, scan, experiences: { kinds } } = CONFIG;
    const hardening = Object.values(kinds).map((effect) => ({ effect, before: effect.hardening }));
    const { hoursPerFood } = hunger;
    const [critical, flee, startled] = [fighting.critical, fighting.flee, encounters.alarm.startled];
    const [healing, hurtSleepsEarlierHours] = [sleep.healing, npc.hurtSleepsEarlierHours];
    onTestFinished(() => {
      for (const { effect, before } of hardening) Object.assign(effect, { hardening: before });
      Object.assign(revenge, { isOn: true });
      Object.assign(killers, { isOn: true });
      Object.assign(betrayal, { isOn: true });
      Object.assign(threats, { hidesEmptyGuns: true });
      Object.assign(scan, { alwaysFindsOwnTile: true });
      Object.assign(fighting, { critical, flee });
      Object.assign(encounters.alarm, { startled });
      Object.assign(sleep, { healing });
      Object.assign(hunger, { hoursPerFood });
      Object.assign(npc, { hurtSleepsEarlierHours });
    });
    for (const { effect } of hardening) Object.assign(effect, { hardening: 0 });
    Object.assign(revenge, { isOn: false });
    Object.assign(killers, { isOn: false });
    Object.assign(betrayal, { isOn: false });
    Object.assign(threats, { hidesEmptyGuns: false });
    Object.assign(scan, { alwaysFindsOwnTile: false });
    Object.assign(fighting, {
      critical: { damagePercent: 100, mostDamagePercent: fighting.mostDamagePercent },
      flee: { ...flee, percent: 40, least: 20, perFailedTry: 0 },
    });
    Object.assign(encounters.alarm, { startled: -1000 });
    Object.assign(sleep, { healing: 0 });
    Object.assign(hunger, { hoursPerFood: 10 });
    Object.assign(npc, { hurtSleepsEarlierHours: 0 });
    for (const [text, before] of Object.entries(BEFORE)) {
      const seed = Number(text);
      const start = setUpGame(seed);
      const sites = withoutLaterItems(start.sites)
        .filter(({ kind }) => !isLarge(kind))
        .map((site): Site => (site.kind === 'cache' ? { ...site, kind: 'food' } : site));
      const rng = createRng(seed, RNG_STREAM.play);
      const zones = { active: [], announced: drawZones(rng, start.map, [], 2, permanentZones(sites)) };
      const spectator = createRng(seed, RNG_STREAM.spectator);
      const contestants = start.contestants.map((one) => {
        if (one.mind) return one;
        const character = createCharacter(spectator, []);
        const [past = NO_PAST] = createPasts(spectator, [one], [character]);
        return { ...one, mind: createMind(character, past, one.departsAt) };
      });
      const { state } = playNpcs({ ...start, rng, sites, zones, contestants, traces: {}, outlivesPlayer: true });
      // What there was to keep track of then.
      const { inquiries, warnings, accusations, rumours, seenDead, killings, heading: _, ...rest } = state;
      expect([inquiries, warnings, accusations, rumours, seenDead, killings]).toEqual([[], [], [], [], [], []]);
      const people = state.contestants.map((one) => {
        const { revenge: none, visit, visitedAt, missed, experiences, ...mind } = one.mind as Mind;
        expect([none, visit, visitedAt, missed]).toEqual([null, null, {}, []]);
        expect(experiences.every((experience) => experience.hardening === 0)).toBe(true);
        return { ...one, mind: { ...mind, memories: memoriesOf({ experiences }) } };
      });
      // Who took what was not kept track of.
      const traces = Object.fromEntries(
        Object.entries(rest.traces).map(([place, trace]) => [place, { ...trace, taken: trace.taken.map(({ item }) => item) }]),
      );
      expect(formerFingerprint({ ...rest, traces, contestants: people }), `seed ${seed}`).toBe(before);
    }
  });
});

describe('where the hospital is', () => {
  it('is one place on each island that can be walked to, apart from the rest', () => {
    ISLANDS.forEach(({ map, sites, start }, seed) => {
      const label = `seed ${seed}`;
      expect(sites.filter(({ kind }) => kind === 'hospital'), label).toHaveLength(1);
      const hospital = hospitalOf({ sites });
      expect(sites.slice(hospital.id).map(({ kind }) => kind), label).toEqual(largeKinds());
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

  it('never closes on days 1 to 5, nor do the other large places, and may close later, without closing less of the island', { timeout: 60_000 }, () => {
    expect(CONFIG.zones.largePlaceOpenDays).toBe(5);
    const closings: { kind: SiteKind; day: number }[] = [];
    ISLANDS.slice(0, 200).forEach(({ map, sites }, seed) => {
      const large = sites.filter(({ kind }) => isLarge(kind));
      const rng = createRng(seed, RNG_STREAM.play);
      let active: Position[] = [];
      for (let day = 2; day <= CONFIG.run.days; day++) {
        const spared = sparedZones(sites, day);
        expect(spared.map(key)).toEqual(day <= 5 ? large.map(({ position }) => areaOf(position)) : []);
        active = drawZones(rng, map, active, day, permanentZones(sites), spared);
        // No island in this range has to settle for fewer.
        expect(active.length, `seed ${seed}, day ${day}`).toBe(targetZoneCount(map, day));
        const closed = new Set(active.map(key));
        closings.push(...large.filter(({ position }) => closed.has(areaOf(position))).map(({ kind }) => ({ kind, day })));
      }
    });
    expect(new Set(closings.map(({ day }) => day))).toEqual(new Set([6, 7]));
    // On the last day, 56% of all areas are closed.
    for (const large of largeKinds()) expect(closings.filter(({ kind, day }) => kind === large && day === 7).length, large).toBeGreaterThan(80);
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

  it('can be left by the entrance, and on some islands by a back door in the back corridor', () => {
    const withBackDoor = PLACES.filter(({ rooms }) => {
      const back = rooms[numberOf('back-corridor')] as Room;
      const exits = rooms.filter(({ canLeave }) => canLeave).map(({ kind }) => kind);
      expect(exits).toEqual(back.canLeave ? ['entrance-hall', 'back-corridor'] : ['entrance-hall']);
      expect(back.secondExit).toBe(back.canLeave ? 'back-door' : null);
      return back.canLeave;
    });
    const share = (100 * withBackDoor.length) / PLACES.length;
    expect(Math.abs(share - CONFIG.hospital.backDoorPercent)).toBeLessThan(10);
  });

  it('is the same on every visit and every island, but for the back door', () => {
    ISLANDS.slice(0, 50).forEach((island, seed) => expect(placeOn(island, seed)).toEqual(PLACES[seed]));
    expect(new Set(PLACES.map(({ building }) => building)).size).toBe(2);
    expect(new Set(PLACES.map(({ things }) => JSON.stringify(things))).size).toBe(1);
  });

  it('has a spot of its own for each thing to search', () => {
    const [place] = PLACES as [Place];
    HOSPITAL_ROOMS.forEach((kind, room) => {
      const things = place.things.filter((thing) => thing.room === room);
      expect(things.length > 0, kind).toBe(kind !== 'back-corridor' && kind !== 'basement-corridor');
      expect(new Set(things.map(({ spot }) => Object.values(spot).join())).size, kind).toBe(things.length);
    });
  });
});

/** Alone on an island, standing at the hospital, or in one of its rooms. */
function at(seed: number, room: number | null, changes: Partial<Contestant> = {}): GameState {
  const state = unlocked(soloGame(seed));
  const hospital = hospitalOf(state);
  const location = room === null ? null : playerInRoom(state, describePlace(state, placeOfSite(hospital)), room);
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
          state = perform(state, go(door)).state;
          visit(room);
          state = perform(state, go(room)).state;
        }
      };
      visit(null);
      expect(seen).toEqual(new Set(HOSPITAL_ROOMS));
      state = perform(state, LEAVE).state;
      expect(playerOf(state)).toMatchObject({ location: null, position: hospitalOf(state).position });
    }
  });

  it('allows leaving only from the entrance hall, and from the back corridor if it has a back door', () => {
    for (const [seed, exits] of [[WITH, ['entrance-hall', 'back-corridor']], [WITHOUT, ['entrance-hall']]] as const) {
      HOSPITAL_ROOMS.forEach((kind, room) => {
        const state = at(seed, room);
        const canLeave = (exits as readonly string[]).includes(kind);
        expect(sceneOf(state).canLeave, kind).toBe(canLeave);
        // The room-level actions are for NPCs.
        expect(step(state, LEAVE)).toEqual({ ok: false, state, reason: 'no-way-out' });
        expect(playerOf(perform(state, LEAVE).state).location).toBeNull();
      });
    }
  });

  it('shows one room at a time, and of the others only that a door leads there', () => {
    const text = JSON.stringify(sceneOf(at(WITH, numberOf('stairs'))));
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
    const room = numberOf('pharmacy');
    const location = { place: placeOfSite(hospitalOf(soloGame(5))), room };
    let state: GameState = { ...together(room, { location }), time: 0 };
    for (let quarter = 0; quarter < 44; quarter++) {
      ({ state } = perform(state, inspectAgain(state)));
      expect(state.contestants[1]?.location?.room).toBe(room);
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
