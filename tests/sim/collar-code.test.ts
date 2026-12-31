import { describe, expect, it } from 'vitest';
import {
  createGame,
  parseReplay,
  playReplay,
  readingsView,
  recordAction,
  startReplay,
  trailView,
  walkView,
  type GameState,
  type LargeKind,
  type LargePlaceText,
  type ScenarioId,
  type Site,
} from '../../src/sim/index.ts';
import { codePlaces, collarCode } from '../../src/sim/collar-code.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { LARGE_PLACES, largeKinds } from '../../src/sim/large-places.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { placeTexts } from '../../src/sim/readings.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { patchContestant, perform, roundTrip, soloGame } from './helpers.ts';

const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);
const POSITIONS = ['first', 'second', 'third', 'fourth'];
const isPart = ({ tells }: LargePlaceText) => tells === 'code-part';
const siteOf = ({ sites }: GameState, kind: LargeKind) => sites.find((site) => site.kind === kind) as Site;

const partScenario = (kind: LargeKind) => `code-${kind}` as ScenarioId;

/** The player in front of the part in this place, and after reading it. */
function readPart(seed: number, kind: LargeKind): { before: GameState; after: GameState; thing: number } {
  const before = createGame(seed, { contestants: 1, scenario: partScenario(kind) });
  const thing = walkView(before)?.facedThing as number;
  return { before, after: perform(before, { type: 'inspect', thing }).state, thing };
}

/** A state in which these texts have been read. */
const having = (state: GameState, texts: readonly LargePlaceText[]): GameState => ({
  ...state,
  readings: texts.map(({ id, rooms: [room = 'ward'] }) => ({ text: id, room })),
});

describe('the code', () => {
  it('is the same for the same seed, and differs between seeds', () => {
    expect(SEEDS.map(collarCode)).toEqual(SEEDS.map(collarCode));
    expect(new Set(SEEDS.map((seed) => JSON.stringify(collarCode(seed)))).size).toBeGreaterThan(SEEDS.length * 0.95);
  });

  it('has one digit in each large place, at a position that differs between runs', () => {
    for (const code of SEEDS.map(collarCode)) {
      expect(new Set(code.map(({ place }) => place))).toEqual(new Set(codePlaces()));
      expect(code.map(({ position }) => position)).toEqual([1, 2, 3, 4]);
    }
    const all = SEEDS.flatMap(collarCode);
    expect(new Set(all.map(({ digit }) => digit)).size).toBe(10);
    expect(new Set(all.map(({ place, position }) => `${place} ${position}`)).size).toBe(16);
  });
});

describe.each(codePlaces())('the part in the %s', (kind) => {
  const { locks, loot, texts } = LARGE_PLACES[kind];
  const closed = [...locks.rooms, ...locks.darkRooms];

  it('has a few texts to draw from, by those who would know, which leave room for the digit and position', () => {
    const parts = texts.all.filter(isPart);
    expect(parts.length).toBeGreaterThanOrEqual(2);
    for (const { id, voice, text } of parts) {
      expect(['staff', 'escapee'], id).toContain(voice);
      expect(text.match(/<digit>|<position>/g)?.sort(), id).toEqual(['<digit>', '<position>']);
    }
  });

  it.each(loot.states.map(({ type }) => type))('is there once and can be walked to without opening a door, when the place is %s', (state) => {
    for (const seed of SEEDS.slice(0, 60)) {
      const game = soloGame(seed);
      const site = { ...siteOf(game, kind), ...stockLargePlace(seed, kind, state) };
      const stocked = { ...game, sites: game.sites.map((one) => (one.id === site.id ? site : one)) };
      const place = describePlace(stocked, placeOfSite(site));
      const parts = [...placeTexts(seed, kind, place.things)].filter(([, text]) => isPart(text));
      expect(parts).toHaveLength(1);
      const [[thing]] = parts as [[number, LargePlaceText]];
      expect(closed).not.toContain(place.rooms[place.things[thing]?.room ?? -1]?.kind);
      const atEntrance = patchContestant(stocked, 0, { position: site.position, location: playerInRoom(stocked, place, 0) });
      expect(walkFor(atEntrance, { type: 'inspect', thing }).at(-1)).toEqual({ type: 'inspect', thing });
    }
  });

  it('is read with the right digit and position', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const part = collarCode(seed).find(({ place }) => place === kind);
      const { after } = readPart(seed, kind);
      const [reading] = readingsView(after);
      expect(reading?.text).toContain(String(part?.digit));
      expect(POSITIONS.filter((word) => reading?.text.includes(word))).toEqual([POSITIONS[(part?.position ?? 0) - 1]]);
      expect(reading?.text).not.toMatch(/[<>]/);
      expect(trailView(after).parts).toEqual([part]);
    }
  });

  it('is not counted twice when it is read again', () => {
    const { after, thing } = readPart(1, kind);
    expect(trailView(perform(after, { type: 'inspect', thing }).state)).toEqual(trailView(after));
  });

  it('plays back exactly from a replay', () => {
    const options = { contestants: 1, scenario: partScenario(kind) };
    const { before, after, thing } = readPart(3, kind);
    const start = startReplay({ commit: 'a', isDirty: false }, 3, options, before);
    const parsed = parseReplay(JSON.stringify(recordAction(start, { type: 'inspect', thing }, after)));
    if (!parsed.ok) throw new Error(parsed.error);
    const { divergence, state } = playReplay(parsed.replay);
    expect(divergence).toBeNull();
    expect(state).toStrictEqual(after);
    expect(trailView(state).parts).toHaveLength(1);
  });
});

describe('what the player has learned', () => {
  const game = soloGame(1);

  it('starts with nothing but the places that keep a part', () => {
    expect(trailView(game)).toEqual({ parts: [], missing: codePlaces(), leads: [] });
  });

  it('never has a part that was not read', () => {
    const others = largeKinds().flatMap((kind) => LARGE_PLACES[kind].texts.all.filter((text) => !isPart(text)));
    expect(trailView(having(game, others))).toMatchObject({ parts: [], missing: codePlaces() });
  });

  it('has every part once all are read, and survives saving', () => {
    const start = createGame(1, { contestants: 1, scenario: 'code-all-but-one' });
    expect(trailView(start).missing).toEqual(['lighthouse']);
    const { state } = perform(start, { type: 'inspect', thing: walkView(start)?.facedThing as number });
    const { parts, missing } = trailView(roundTrip(state));
    expect(missing).toEqual([]);
    expect(parts.toSorted((a, b) => a.position - b.position)).toEqual(collarCode(1));
  });

  it('has each lead once, and none from texts that point nowhere', () => {
    const { all } = LARGE_PLACES['power-station'].texts;
    expect(trailView(having(game, all)).leads).toEqual(['lighthouse', 'mine']);
    expect(trailView(having(game, all.filter(({ tells }) => tells !== 'other-place'))).leads).toEqual([]);
  });
});

it('every lead is to another large place on the island that the text names, and never to the hospital', () => {
  const NAMES: Partial<Record<LargeKind, RegExp>> = { mine: /\bmine/i, 'power-station': /power station/i, lighthouse: /lighthouse/i, harbour: /harbour/i };
  for (const kind of largeKinds()) {
    for (const text of LARGE_PLACES[kind].texts.all) {
      if (text.tells !== 'other-place') continue;
      for (const lead of text.leadsTo) {
        expect(lead).not.toBe(kind);
        expect(text.text, text.id).toMatch(NAMES[lead] ?? /never/);
        for (const seed of SEEDS.slice(0, 10)) expect(siteOf(soloGame(seed), lead)).toBeDefined();
      }
    }
  }
});
