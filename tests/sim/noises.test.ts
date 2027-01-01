import { describe, expect, it } from 'vitest';
import type { Contestant, DraftState, GameEvent, GameState, HospitalRoomKind, Item, ItemType, Mind, OpenDoorAction, Site } from '../../src/sim/index.ts';
import { CONFIG, createGame, step } from '../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { createItem } from '../../src/sim/items.ts';
import { createKeys } from '../../src/sim/locks.ts';
import { quadrantAt } from '../../src/sim/map.ts';
import { soundBreakIn } from '../../src/sim/noises.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { placeOfSite } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { copyState, playNpcs } from '../../src/sim/step.ts';
import { startOfDay } from '../../src/sim/clock.ts';
import { FOOD } from './helpers.ts';
import { ASLEEP, busy, HERE, HOUR, person, scene, type Changes } from './people.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
const PHARMACY = numberOf('pharmacy');
const FOODS = [FOOD, FOOD, FOOD, FOOD];
const SITE: Site = { id: 0, kind: 'hospital', position: HERE, ...stockLargePlace(1, 'hospital', 'full') };
const OPENED = { site: SITE.id, room: PHARMACY };
const tryWith = (way: OpenDoorAction['way'], tool: ItemType | null): OpenDoorAction => ({ type: 'open-door', room: PHARMACY, way, tool });

const within = (room: HospitalRoomKind, changes: Changes = {}): Changes => ({
  discovered: [0],
  location: { place: placeOfSite(SITE), room: numberOf(room), signs: 'full' },
  ...changes,
});
/** People in a full hospital, with person 1 as whoever breaks in, and the player far away unless told otherwise. */
function building(people: Changes[], player: Partial<Contestant> = { position: { x: 5, y: 5 }, ...busy({ type: 'rest' }, HOUR, 50 * HOUR) }): DraftState {
  const draft = scene(people.map((changes, i) => person(i + 1, changes)), player);
  draft.sites = [SITE];
  return draft;
}
const visiting = (kind: 'medicine' | 'ambush' | 'look-around') => ({ visit: { kind, site: SITE.id, stage: 'inside', since: 2 * HOUR, ending: null } }) as const;
const isPharmacyOpen = ({ openedDoors = [] }: GameState) => openedDoors.some(({ room }) => room === PHARMACY);
const mindOf = (state: GameState, id: number) => (state.contestants[id] as Contestant).mind as Mind;

/** Person 1 has just tried the door of the pharmacy, from the front corridor. */
function sound(draft: DraftState, action: OpenDoorAction, outcome: 'opened' | 'failed' | 'open-already' = 'failed'): GameEvent[] {
  return soundBreakIn(draft, 1, action, [{ type: 'tried-door', contestantId: 1, room: PHARMACY, way: action.way, outcome, broke: null }]);
}
const AT_DOOR = within('front-corridor');

describe('what the player hears', () => {
  const heardFrom = (room: HospitalRoomKind, action: OpenDoorAction, changes: Partial<Contestant> = {}, outcome: 'opened' | 'failed' | 'open-already' = 'failed') =>
    sound(building([AT_DOOR], { position: HERE, location: { place: placeOfSite(SITE), room: numberOf(room) }, ...changes }), action, outcome);
  const AXE = tryWith('break', 'axe');

  it('carries further the louder it is', () => {
    // The stairs are two doors from the front corridor, and the mortuary four.
    expect(heardFrom('entrance-hall', tryWith('pry', 'knife'))).toHaveLength(1);
    expect(heardFrom('stairs', tryWith('pry', 'knife'))).toEqual([]);
    expect(heardFrom('stairs', AXE)).toHaveLength(1);
    expect(heardFrom('basement-corridor', tryWith('break', null))).toHaveLength(1);
    expect(heardFrom('mortuary', tryWith('break', null))).toEqual([]);
    expect(heardFrom('mortuary', AXE)).toHaveLength(1);
  });

  it('tells where from, how near, and whether the door gave way', () => {
    expect(heardFrom('entrance-hall', AXE, {}, 'opened')).toEqual([
      { type: 'heard-break-in', contestantId: 0, through: numberOf('front-corridor'), isNear: true, way: 'break', gaveWay: true },
    ]);
    expect(heardFrom('stairs', AXE)).toMatchObject([{ through: numberOf('back-corridor'), isNear: false, gaveWay: false }]);
  });

  it('is nothing when asleep, outside, of the keys, or when the door was open already', () => {
    expect(heardFrom('entrance-hall', AXE, ASLEEP)).toEqual([]);
    expect(heardFrom('entrance-hall', AXE, { location: null })).toEqual([]);
    expect(heardFrom('entrance-hall', tryWith('unlock', 'keys'))).toEqual([]);
    expect(heardFrom('entrance-hall', AXE, {}, 'open-already')).toEqual([]);
  });

  it('is always true', () => {
    let heard = 0;
    for (const seed of range(8)) {
      let state = createGame(seed, { contestants: 2, scenario: 'pharmacy-break-in' });
      for (let turn = 0; turn < 3 && !state.encounter; turn++) {
        const result = step(state, { type: 'rest' });
        if (!result.ok) throw new Error(result.reason);
        ({ state } = result);
        const noises = result.events.filter((event) => event.type === 'heard-break-in');
        heard += noises.length;
        if (noises.length > 0) expect(noises.at(-1)?.gaveWay, `seed ${seed}`).toBe(isPharmacyOpen(state));
      }
    }
    expect(heard).toBeGreaterThan(5);
  });
});

describe('what others do about it', () => {
  const BOLD: Changes = { traits: { aggression: 90, determinism: 70 }, items: [...FOODS, createItem('axe')] };
  const TIMID: Changes = { traits: { aggression: 10, determinism: 30 }, items: FOODS };
  const PLAIN: Changes = { traits: {  }, items: FOODS };
  /** Person 2 has heard it from the ward. */
  const after = (changes: Changes) => {
    const draft = building([AT_DOOR, within('ward', changes)]);
    sound(draft, tryWith('break', 'axe'));
    return draft;
  };
  const chosen = (state: GameState) => decide(viewOf(state, 2), mindOf(state, 2), createRng(1, 0)).action;

  it('depends on who they are, with a reason', () => {
    for (const [changes, response] of [[BOLD, 'went-to-look'], [TIMID, 'made-off'], [PLAIN, 'kept-clear']] as const) {
      const state = after(changes);
      expect(mindOf(state, 2).noise).toMatchObject({ response, room: numberOf('front-corridor') });
      expect(state.history).toMatchObject([{ who: 2, type: response }]);
      expect(state.history[0]?.reasons.length).toBeGreaterThan(0);
    }
  });

  it('depends on their condition', () => {
    const bold = { ...BOLD, traits: { aggression: 60 } };
    expect(mindOf(after(bold), 2).noise?.response).toBe('went-to-look');
    expect(mindOf(after({ ...bold, health: 20 }), 2).noise?.response).not.toBe('went-to-look');
  });

  it('is to go there, to stay where they are, or to go out', () => {
    expect(chosen(after({ ...BOLD, mind: visiting('look-around') }))).toEqual({ type: 'go', room: numberOf('front-corridor') });
    expect(chosen(after(PLAIN))).toEqual({ type: 'rest' });
    const leaving = after({ ...TIMID, mind: visiting('look-around') });
    expect(chosen(leaving)).toEqual({ type: 'go', room: numberOf('front-corridor') });
    expect(decide(viewOf(leaving, 2), mindOf(leaving, 2), createRng(1, 0)).mind.visit?.ending).toMatchObject({ situation: 'heard-break-in' });
  });

  it('is decided once, however often it is heard', () => {
    const state = after(PLAIN);
    sound(state, tryWith('break', 'axe'));
    expect(state.history).toHaveLength(1);
  });

  it('is forgotten after a while', () => {
    const state = after(PLAIN);
    state.time += CONFIG.locks.heard.hours * HOUR;
    expect(decide(viewOf(state, 2), mindOf(state, 2), createRng(1, 0)).mind.noise).toBeUndefined();
  });

  describe('once they have been to look', () => {
    const TEN_MINUTES = HOUR / 6;
    const SPELLS = 9;
    const AWAY = { position: { x: 5, y: 5 }, location: null, ...busy({ type: 'rest' }, HOUR, 50 * HOUR) };
    const change = (draft: DraftState, id: number, changes: Partial<Contestant>) => {
      draft.contestants[id] = { ...(draft.contestants[id] as Contestant), ...changes };
    };
    /** The rooms that person 2 comes through from the ward, in spells of ten minutes. Some start with a try at a door. */
    function roomsSeen(tries: Record<number, HospitalRoomKind>): (HospitalRoomKind | undefined)[] {
      let draft = building([AWAY, within('ward', { ...BOLD, mind: visiting('look-around') })]);
      return range(SPELLS).flatMap((spell) => {
        const room = tries[spell];
        if (room) {
          change(draft, 1, { position: HERE, location: { place: placeOfSite(SITE), room: numberOf(room) } });
          sound(draft, tryWith('break', 'axe'));
          change(draft, 1, AWAY);
        }
        change(draft, 0, busy({ type: 'rest' }, draft.time, draft.time + TEN_MINUTES));
        const { state, events } = playNpcs(draft);
        draft = copyState(state);
        return events.flatMap((event) => (event.type === 'changed-room' && event.contestantId === 2 ? [HOSPITAL_ROOMS[event.room]] : []));
      });
    }

    const timesIn = (rooms: readonly unknown[], kind: HospitalRoomKind) => rooms.filter((room) => room === kind).length;

    it('they get on with their visit rather than walk back and forth', () => {
      const rooms = roomsSeen({ 0: 'basement-corridor' });
      expect(timesIn(rooms, 'mortuary')).toBe(1);
      expect(rooms.at(-1)).toBe('ward');
    });

    it('more noise from the same room does not bring them back', () => {
      const once = roomsSeen({ 0: 'basement-corridor' });
      const every = Object.fromEntries(range(SPELLS).map((spell) => [spell, 'basement-corridor' as const]));
      expect(roomsSeen(every)).toEqual(once);
    });

    it('noise from another room may, once for each', () => {
      const rooms = roomsSeen({ 0: 'front-corridor', 2: 'basement-corridor', 4: 'front-corridor', 6: 'basement-corridor' });
      expect(timesIn(rooms, 'mortuary')).toBe(1);
    });
  });

  it('is nothing for those asleep, out of earshot or travelling with whoever does it', () => {
    expect(mindOf(after({ ...PLAIN, ...ASLEEP }), 2).noise).toBeUndefined();
    expect(mindOf(after({ ...PLAIN, location: null }), 2).noise).toBeUndefined();
    const together = building([AT_DOOR, within('ward', PLAIN)]);
    together.groups = [{ members: [1, 2], leader: 1 }];
    sound(together, tryWith('break', 'axe'));
    expect(mindOf(together, 2).noise).toBeUndefined();
  });
});

describe('those who come for medicine', () => {
  const HURT = { health: 40 };
  const seeker = (seed: number, ...tools: Item[]) => {
    const draft = building([within('front-corridor', { ...HURT, items: [...FOODS, ...tools], mind: visiting('medicine') })]);
    return playNpcs({ ...draft, rng: createRng(seed, 71) });
  };
  const triesIn = (events: readonly GameEvent[]) => events.filter((event) => event.type === 'tried-door');
  const RUNS = 40;

  it('open the pharmacy with keys at once', () => {
    const { state, events } = seeker(1, createKeys(placeOfSite(SITE)));
    expect(triesIn(events)).toMatchObject([{ way: 'unlock', outcome: 'opened' }]);
    expect(state.openedDoors).toEqual([OPENED]);
  });

  it('use the best they carry', () => {
    expect(triesIn(seeker(1, createItem('knife'), createItem('axe')).events)[0]).toMatchObject({ way: 'break' });
    expect(triesIn(seeker(1, createItem('knife')).events)[0]).toMatchObject({ way: 'pry' });
  });

  it('get in or give up, and are out of the hospital in the end', () => {
    const endings = new Set<string>();
    for (const seed of range(RUNS)) {
      const { state, events } = seeker(seed);
      const tries = triesIn(events);
      expect(tries.length).toBeGreaterThan(0);
      const left = state.history.find(({ type }) => type === 'left-large-place');
      expect(left, `seed ${seed}`).toBeDefined();
      expect(state.contestants[1]?.location, `seed ${seed}`).toBeNull();
      const isOpen = isPharmacyOpen(state);
      if (!isOpen) expect(tries.length % CONFIG.locks.npcTries, `seed ${seed}`).toBe(0);
      const [reason] = left?.reasons ?? [];
      if (reason?.type === 'situation') endings.add(reason.situation);
    }
    expect(endings).toContain('door-held');
    expect(endings).toContain('found-enough');
  });

  it('walk out in time when the area closes, locked door or not', () => {
    for (const seed of range(RUNS)) {
      const draft = building([within('front-corridor', { ...HURT, items: FOODS, mind: visiting('medicine') })]);
      draft.time = startOfDay(2) - 3 * HOUR;
      draft.zones = { active: [], announced: [quadrantAt(HERE)] };
      draft.contestants[0] = { ...(draft.contestants[0] as Contestant), ...busy({ type: 'rest' }, HOUR, startOfDay(2) + HOUR) };
      draft.contestants[1] = { ...(draft.contestants[1] as Contestant), nourishedUntil: draft.time + 12 * HOUR };
      const { state } = playNpcs({ ...draft, rng: createRng(seed, 72) });
      expect(state.contestants[1]?.death, `seed ${seed}`).toBeNull();
    }
  });

  it('leave the door alone if they are only looking around', () => {
    const draft = building([within('front-corridor', { items: FOODS, traits: { aggression: 85, determinism: 65 }, mind: visiting('look-around') })]);
    expect(triesIn(playNpcs(draft).events)).toEqual([]);
  });

  it('are waited for outside the locked pharmacy by those out to kill', () => {
    const draft = building([within('front-corridor', { items: [...FOODS, createItem('knife')], mind: visiting('ambush') })]);
    expect(decide(viewOf(draft, 1), mindOf(draft, 1), createRng(1, 0)).action).toEqual({ type: 'rest' });
  });
});
