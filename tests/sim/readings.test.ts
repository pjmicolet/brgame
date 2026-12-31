import { describe, expect, it } from 'vitest';
import { CONFIG, readingsView, type GameEvent, type GameState, type LargePlaceText, type Voice } from '../../src/sim/index.ts';
import { completeAction } from '../../src/sim/actions.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { HOSPITAL_TEXTS } from '../../src/sim/hospital-texts.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { fits, placeTexts } from '../../src/sim/readings.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { copyState } from '../../src/sim/step.ts';
import { deepFreeze, patchContestant, perform, playerOf, roundTrip, soloGame } from './helpers.ts';

const RULES = CONFIG.hospital.texts;
const VOICES: readonly Voice[] = ['islander', 'staff', 'escapee'];
const SEEDS = Array.from({ length: 500 }, (_, seed) => seed);

const hospitalIn = (state: GameState) => {
  const site = state.sites.find(({ kind }) => kind === 'hospital');
  if (!site) throw new Error('No hospital');
  return { site, place: describePlace(state, placeOfSite(site)) };
};
const { things } = hospitalIn(soloGame(1)).place;
const PLACED = SEEDS.map((seed) => placeTexts(seed, 'hospital', things));
const textsOf = (placed: ReadonlyMap<number, LargePlaceText>) => [...placed.values()];
const roomsOf = (placed: ReadonlyMap<number, LargePlaceText>) => new Set([...placed.keys()].map((id) => things[id]?.room));
const isUseful = ({ tells }: LargePlaceText) => tells !== 'nothing-useful';

describe('the texts', () => {
  it('are short, in plain characters', () => {
    for (const { id, source, text } of HOSPITAL_TEXTS) {
      expect(text.length, id).toBeLessThanOrEqual(200);
      expect(source + text, id).toMatch(/^[ -~]+$/);
      expect(text, id).not.toContain('...');
    }
  });

  it('have ids of their own', () => {
    expect(new Set(HOSPITAL_TEXTS.map(({ id }) => id)).size).toBe(HOSPITAL_TEXTS.length);
  });

  it('each have something to be in, in every room they are for', () => {
    for (const text of HOSPITAL_TEXTS) {
      for (const room of text.rooms) {
        expect(things.some((thing) => HOSPITAL_ROOMS[thing.room] === room && fits(text, 'hospital', thing)), `${text.id} in ${room}`).toBe(true);
      }
    }
  });

  it('that are not useful suit enough rooms in every voice to always find a new one', () => {
    for (const voice of VOICES) {
      const rooms = HOSPITAL_TEXTS.filter((text) => text.voice === voice && !isUseful(text)).flatMap((text) => text.rooms);
      expect(new Set(rooms).size, voice).toBeGreaterThanOrEqual(RULES.fewestRooms);
    }
  });
});

describe('placing the texts', () => {
  it('puts the right number of them in enough rooms', () => {
    for (const placed of PLACED) {
      expect(placed.size).toBeGreaterThanOrEqual(RULES.total.min);
      expect(placed.size).toBeLessThanOrEqual(RULES.total.max);
      expect(roomsOf(placed).size).toBeGreaterThanOrEqual(RULES.fewestRooms);
    }
  });

  it('uses each text once, and only where it fits', () => {
    for (const placed of PLACED) {
      expect(new Set(textsOf(placed)).size).toBe(placed.size);
      for (const [id, text] of placed) {
        const thing = things[id];
        expect(thing && fits(text, 'hospital', thing), text.id).toBe(true);
      }
    }
  });

  it('has every voice in every run', () => {
    for (const placed of PLACED) expect(new Set(textsOf(placed).map(({ voice }) => voice)).size).toBe(VOICES.length);
  });

  it('has something on the collar and on another place in every run', () => {
    for (const placed of PLACED) {
      const told = textsOf(placed).map(({ tells }) => tells);
      expect(told).toContain('collar');
      expect(told).toContain('other-place');
    }
  });

  it('makes about a third of them useful', () => {
    const all = PLACED.flatMap(textsOf);
    const share = all.filter(isUseful).length / all.length;
    expect(share).toBeGreaterThan(0.27);
    expect(share).toBeLessThan(0.4);
  });

  it('uses every text in some run', () => {
    expect(new Set(PLACED.flatMap(textsOf)).size).toBe(HOSPITAL_TEXTS.length);
  });

  it('rarely repeats more than half of the texts in the next run', () => {
    const repeats = PLACED.slice(1).filter((placed, i) => {
      const before = new Set(textsOf(PLACED[i] ?? new Map()));
      return textsOf(placed).filter((text) => before.has(text)).length > placed.size / 2;
    });
    expect(repeats.length / SEEDS.length).toBeLessThan(0.05);
  });

  it('is the same for the same seed', () => {
    for (const seed of SEEDS) expect([...placeTexts(seed, 'hospital', things)]).toEqual([...(PLACED[seed] ?? [])]);
  });

  it('leaves no trace of them in the state', () => {
    const state = JSON.stringify(setUpGame(1));
    for (const { id, text } of HOSPITAL_TEXTS) {
      expect(state).not.toContain(id);
      expect(state).not.toContain(text);
    }
  });
});

const SEED = 3;

/** The player alone in the hospital, with the ids of the things that hold a text. */
function atHospital(): { state: GameState; withText: number[]; place: string } {
  const state = soloGame(SEED);
  const { site, place } = hospitalIn(state);
  const withText = [...placeTexts(SEED, 'hospital', place.things).keys()];
  return { state: patchContestant(state, state.playerId, { position: site.position, departsAt: 0 }), withText, place: place.id };
}

type Inspected = Extract<GameEvent, { type: 'inspected' }>;
const isInspected = (event: GameEvent): event is Inspected => event.type === 'inspected';

/** Have the player go to a thing and search it. */
function search(start: GameState, place: string, thing: number): { state: GameState; event: Inspected } {
  const room = describePlace(start, place).things[thing]?.room ?? -1;
  const inside = playerOf(start).location ? start : perform(start, { type: 'enter' }).state;
  const there = playerOf(inside).location?.room === room ? inside : perform(inside, { type: 'go', room }).state;
  const { state, events } = perform(there, { type: 'inspect', thing });
  const event = events.find(isInspected);
  if (!event) throw new Error('Nothing was searched');
  return { state, event };
}

const first = <T>(list: readonly T[]): T => list[0] as T;

describe('reading', () => {
  it('comes with searching the thing, and is kept with its room', () => {
    const { state, withText, place } = atHospital();
    // Not the first, which has a part of the code filled in: see collar-code.test.ts.
    const thing = withText[1] as number;
    const after = search(state, place, thing);
    const text = placeTexts(SEED, 'hospital', things).get(thing);
    const room = HOSPITAL_ROOMS[things[thing]?.room ?? -1];
    expect(after.event.reading).toEqual({ id: text?.id, voice: text?.voice, source: text?.source, text: text?.text, placeKind: 'hospital', room });
    expect(readingsView(after.state)).toEqual([after.event.reading]);
  });

  it('works again on the same thing, without adding it twice', () => {
    const { state, withText, place } = atHospital();
    const once = search(state, place, first(withText));
    const twice = search(once.state, place, first(withText));
    expect(twice.event.wasOpened).toBe(true);
    expect(twice.event.reading).toEqual(once.event.reading);
    expect(readingsView(twice.state)).toEqual(readingsView(once.state));
  });

  it('is still there for the player after an NPC has searched the thing, who does not read', () => {
    const { state, withText, place } = atHospital();
    const thing = first(withText);
    const draft = copyState(state);
    const npc = { ...playerOf(state), id: 1, location: { place, room: things[thing]?.room ?? -1 } };
    draft.contestants.push(npc);
    const searched = completeAction(draft, npc, { action: { type: 'inspect', thing }, startedAt: 0, endsAt: 600 });
    expect(searched.map(({ type }) => type)).toEqual(['inspected']);
    expect(searched[0]).not.toHaveProperty('reading');
    expect(draft).not.toHaveProperty('readings');

    const { event } = search({ ...state, traces: draft.traces }, place, thing);
    expect(event.wasOpened).toBe(true);
    expect(event.reading).toBeDefined();
  });

  it('is listed in the order read, and shows nothing that was not', () => {
    const { state: start, withText, place } = atHospital();
    let state = start;
    const read = withText.slice(0, 3).toReversed().map((thing) => {
      const after = search(state, place, thing);
      state = after.state;
      return after.event.reading;
    });
    expect(readingsView(state)).toEqual(read);
  });

  it('changes nothing when there is nothing to read', () => {
    const { state, withText, place } = atHospital();
    const thing = things.findIndex((_, id) => !withText.includes(id));
    const after = search(state, place, thing);
    expect(after.event).not.toHaveProperty('reading');
    expect(after.state).not.toHaveProperty('readings');
    expect(readingsView(after.state)).toEqual([]);
  });

  it('survives saving', () => {
    const { state, withText, place } = atHospital();
    const after = deepFreeze(search(state, place, first(withText)).state);
    expect(readingsView(roundTrip(after))).toEqual(readingsView(after));
  });
});
