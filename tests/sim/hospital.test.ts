import { describe, expect, it, onTestFinished } from 'vitest';
import {
  actionCost,
  CONFIG,
  createGame,
  isAlive,
  isInActiveZone,
  quadrantAt,
  step,
  visibleScene,
  type Action,
  type Contestant,
  type GameState,
  type HospitalRoomKind,
  type Position,
  type Scene,
  type Site,
  type Temperament,
  type Traits,
  type Mind,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { createCharacters, type Character } from '../../src/sim/character.ts';
import { ORDINARY } from './people.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { isLarge } from '../../src/sim/large-places.ts';
import { createMind, decide, viewOf } from '../../src/sim/npc.ts';
import { createPasts } from '../../src/sim/pasts.ts';
import { directionOf, explore } from '../../src/sim/paths.ts';
import { describePlace, placeOfSite, wayBack, type Place, type Room } from '../../src/sim/places.ts';
import { createRng, RNG_STREAM } from '../../src/sim/rng.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { drawZones } from '../../src/sim/zones.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { formerFingerprint, useFormerGun, withoutLaterItems } from './former-rules.ts';
import { aloneOn } from './games.ts';
import { accept, NO_PAST, patchContestant, perform, playerOf, soloGame, unlocked, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const MINUTE = 60;
const LEAVE: Action = { type: 'leave' };
const REST: Action = { type: 'rest' };
const go = (room: number): Action => ({ type: 'go', room });
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const key = ({ x, y }: Position) => `${x},${y}`;
const hospitalOf = ({ sites }: { sites: readonly Site[] }) => sites.find(({ kind }) => kind === 'hospital') as Site;
// The rooms depend on the seed alone, so one island will do.
const layoutOn = (seed: number): Place => describePlace(unlocked({ ...aloneOn(0), seed }), placeOfSite(hospitalOf(aloneOn(0))));
const PLACES = range(300).map(layoutOn);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
describe('the rest of the island', () => {
  it('is lived on as before, by everyone, when the large places are taken away', { timeout: 60_000 }, () => {
    useFormerGun();
    // `simulateGame` for each seed, from the commit before a cache became a single crate, but with people made from nine bases who decide by their four traits, with nobody readier to attack as the days run out, with danger zones that close in, and with seven goals of different strength. Caches are food sources here, which have not changed since.
    const BEFORE = { 1: '88fe191c3d253e2c', 2: '69f55b55beb08736' };
    // Food lasted less long and sleep did not heal anyone then, there were no killers, anyone could tell an empty gun, nobody was out for revenge or killed a sleeping companion, nothing changed who anyone was, a hidden site underfoot could be missed, being unaware made no difference beyond the free first blow, and failing to run did not make it easier.
    const { sleep, hunger, npc, revenge, killers, threats, fighting, encounters, betrayal, experiences: { kinds } } = CONFIG;
    const categories = Object.values(kinds).map((effect) => ({ effect, category: effect.category }));
    const { hoursPerFood } = hunger;
    const [critical, flee, startled] = [fighting.critical, fighting.flee, encounters.alarm.startled];
    const [healing, hurtSleepsEarlierHours] = [sleep.healing, npc.hurtSleepsEarlierHours];
    onTestFinished(() => {
      for (const { effect, category } of categories) Object.assign(effect, { category });
      Object.assign(revenge, { isOn: true });
      Object.assign(killers, { isOn: true });
      Object.assign(betrayal, { isOn: true });
      Object.assign(threats, { hidesEmptyGuns: true });
      Object.assign(fighting, { critical, flee });
      Object.assign(encounters.alarm, { startled });
      Object.assign(sleep, { healing });
      Object.assign(hunger, { hoursPerFood });
      Object.assign(npc, { hurtSleepsEarlierHours });
    });
    for (const { effect } of categories) Object.assign(effect, { category: null });
    Object.assign(revenge, { isOn: false });
    Object.assign(killers, { isOn: false });
    Object.assign(betrayal, { isOn: false });
    Object.assign(threats, { hidesEmptyGuns: false });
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
      const zones = { active: [], announced: drawZones({ ...start, sites }, [], 2) };
      const spectator = createRng(seed, RNG_STREAM.spectator);
      const contestants = start.contestants.map((one) => {
        if (one.mind) return one;
        const character = createCharacters(spectator, [one])[0] as Character;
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
        expect(experiences.every((experience) => experience.impact === 0)).toBe(true);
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

  it('is the same on every visit, and for every seed but for the back door', () => {
    for (const seed of range(50)) expect(layoutOn(seed)).toEqual(PLACES[seed]);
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
  const state = unlocked(aloneOn(seed));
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
    const dying = { ...playerOf(aloneOn(0)), health: 1, fatigue: CONFIG.sleep.exhaustedAfterHours * HOUR };
    const steps = 31 * actionCost(dying, { type: 'move', direction: 'north' });
    const sleep = actionCost(dying, { type: 'sleep', hours: CONFIG.zones.escapeSleepHours });
    const deepest = Math.max(...PLACES.flatMap((place) => place.rooms.map((_, room) => wayBack(place, room).length)));
    expect(deepest).toBe(5);
    const wayOut = deepest * actionCost(dying, go(0)) + actionCost(dying, LEAVE);
    expect(wayOut).toBe(12 * MINUTE);
    expect(sleep + steps + wayOut).toBeLessThan(DAY);
  });
});

const TRAITS: Record<Temperament, Traits> = {
  cautious: { ...ORDINARY, determinism: 90 },
  bold: { ...ORDINARY, aggression: 80 },
  restless: { ...ORDINARY, determinism: 10 },
};
const mindOf = (temperament: Temperament, goal: 'leave' | 'stop-killing' = 'leave') => ({
  ...createMind({ base: 'ordinary', modifiers: [], traits: TRAITS[temperament], value: 'fairness', goal: goalOf(goal, null, goal === 'leave' ? 'answers' : 'itself'), feelings: [] }, NO_PAST, 0),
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
    for (const goal of ['leave', 'stop-killing'] as const) {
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
          const hospital = hospitalOf(aloneOn(seed)).position;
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
    const hurt = { ...playerOf(aloneOn(0)), ...npc };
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
  /** An island where nothing near the hospital draws a companion away. */
  const SEED = 6;
  /** The player leads a companion, who has nothing pressing to do. */
  const together = (room: number | null, companion: Partial<Contestant>): GameState => {
    const alone = at(SEED, room);
    const mate = { ...playerOf(alone), id: 1, mind: mindOf('bold'), location: null, ...companion };
    return { ...alone, time: 6 * HOUR, contestants: [playerOf(alone), mate], groups: [{ members: [0, 1], leader: 0 }] };
  };
  const chosen = (state: GameState) =>
    decide(viewOf(state, 1), state.contestants[1]?.mind ?? mindOf('bold'), createRng(1, 0)).action;

  it('go in after the player, and look around only in the same room', () => {
    expect(chosen(together(numberOf('ward'), {}))).toEqual({ type: 'enter' });
    expect(chosen(together(null, {}))).toEqual(REST);
    const place = placeOfSite(hospitalOf(soloGame(SEED)));
    expect(chosen(together(numberOf('ward'), { location: { place, room: numberOf('ward') } })).type).toBe('inspect');
    expect(chosen(together(numberOf('ward'), { location: { place, room: 0 } }))).toEqual(go(numberOf('front-corridor')));
  });

  it('go through the room that the player is in, and then stay there', () => {
    const room = numberOf('pharmacy');
    const location = { place: placeOfSite(hospitalOf(soloGame(SEED))), room };
    let state: GameState = { ...together(room, { location }), time: 0 };
    for (let hour = 0; hour < 8; hour++) {
      ({ state } = perform(state, REST));
      expect(state.contestants[1]?.location?.room).toBe(room);
    }
    const isSearched = ({ isOpened, canHide }: Scene['things'][number]) => isOpened || !canHide;
    expect(sceneOf(state).things.filter(isSearched).length).toBeGreaterThan(1);
  });

  it('come out again from the deepest room when the player walks away, and catch up', () => {
    const place = placeOfSite(hospitalOf(soloGame(SEED)));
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

describe('a run with the hospital', () => {
  it('starts with someone in any room, who can carry on from there', () => {
    const state = createGame(1, { scenario: 'hospital-mortuary' });
    expect(sceneOf(state)).toMatchObject({ roomKind: 'mortuary', canLeave: false });
    expect(step(state, REST).ok).toBe(true);
  });
});
