import { describe, expect, it } from 'vitest';
import {
  collarView,
  CONFIG,
  createGame,
  parseReplay,
  playReplay,
  quadrantAt,
  recordAction,
  startReplay,
  step,
  type Contestant,
  type DraftState,
  type GameEvent,
  type GameState,
  type LootState,
  type ScenarioId,
  type Site,
} from '../../src/sim/index.ts';
import { collarCode } from '../../src/sim/collar-code.ts';
import { noteLook } from '../../src/sim/contacts.ts';
import { startFight } from '../../src/sim/fight.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem } from '../../src/sim/items.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { LARGE_PLACES } from '../../src/sim/large-places.ts';
import { reflect, undergo } from '../../src/sim/lives.ts';
import { isBelievedAlive } from '../../src/sim/memories.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { isReadOut } from '../../src/sim/player-goals.ts';
import { breakDawn, kill } from '../../src/sim/run.ts';
import { inspect } from '../../src/sim/search.ts';
import { beSpokenTo } from '../../src/sim/social/impressions.ts';
import { copyState } from '../../src/sim/step.ts';
import { accept, patchContestant, playerOf, roundTrip, soloGame } from './helpers.ts';
import { ASLEEP, busy, HERE, HOUR, person, scene, STILL, typesOf, type Changes, type Npc } from './people.ts';

const DAY = 24 * HOUR;
const FAR = { x: 60, y: 60 };
const TOOL = createItem('collar-tool');
const RIGHT = collarCode(1).map(({ digit }) => digit).join('');
const WRONG = RIGHT === '0000' ? '0001' : '0000';
const { tries, minutesPerTry } = CONFIG.collar;

const open = (wearer: number, code = RIGHT) => ({ type: 'open-collar', wearer, code }) as const;

/** The player with the tool, a companion (1) and a stranger far away (2). Nobody else has a turn for hours. */
function group(companion: Changes = {}, player: Partial<Contestant> = {}, stranger: Changes = {}): DraftState {
  const others = [person(1, { ...STILL, ...companion }), person(2, { ...STILL, position: FAR, ...stranger })];
  const draft = scene(others, { items: [TOOL], ...player });
  unite(draft, [0, 1]);
  return draft;
}

function tryCodes(state: GameState, wearer: number, ...codes: string[]): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  let now = state;
  for (const code of codes) {
    const result = step(now, open(wearer, code));
    now = accept(result);
    if (result.ok) events.push(...result.events);
  }
  return { state: now, events };
}

const friendOf = (id: number): Changes => ({ ties: [{ kind: 'friend', with: id }] });
const reasonFor = (state: GameState, action: Parameters<typeof step>[1]) => {
  const result = step(state, action);
  return result.ok ? null : result.reason;
};
const dawnOf = (events: readonly GameEvent[]) => events.find((event) => event.type === 'dawn');

describe.each([0, 1])('the collar of contestant %i', (wearer) => {
  it('opens with the right code, which takes a while and uses up neither tool nor tries', () => {
    const start = group();
    const { state, events } = tryCodes(start, wearer, WRONG, RIGHT);
    expect(typesOf(events)).toEqual(['collar-warned', 'collar-opened']);
    expect(state.time - start.time).toBe(2 * minutesPerTry * 60);
    expect(state.contestants[wearer]).toMatchObject({ collar: 'disarmed', collarOpenedAt: state.time, wrongTries: 1 });
    expect(state.contestants[1 - wearer]?.collar).toBe('live');
    expect(playerOf(state).items).toEqual([TOOL]);
  });

  it('warns until the last wrong try, which kills its wearer', () => {
    const { state, events } = tryCodes(group(), wearer, ...Array.from({ length: tries }, () => WRONG));
    expect(events.filter(({ type }) => type === 'collar-warned')).toMatchObject([{ wearer, triesLeft: 2 }, { wearer, triesLeft: 1 }]);
    expect(events).toContainEqual({ type: 'collar-detonated', contestantId: 0, wearer });
    expect(state.contestants[wearer]).toMatchObject({ health: 0, death: { cause: 'tampering', time: state.time } });
    expect(state.outcome).toBe(wearer === 0 ? 'died' : null);
  });
});

describe('a try', () => {
  it('counts for that collar only', () => {
    const { state } = tryCodes(group(), 0, WRONG);
    expect(collarView(state).collars.map(({ triesLeft }) => triesLeft)).toEqual([tries - 1, tries]);
  });

  it('comes to nothing if the companion is gone by then', () => {
    const walksOff = { activity: { action: { type: 'move', direction: 'east' }, startedAt: HOUR, endsAt: 2 * HOUR + minutesPerTry * 60 - 1 } } as const;
    const start = group({ ...walksOff, position: { x: HERE.x + CONFIG.npc.nearPlayerSteps, y: HERE.y } });
    const { state, events } = tryCodes(start, 1, WRONG);
    expect(typesOf(events)).toContain('collar-unreached');
    expect(state.contestants[1]?.wrongTries).toBeUndefined();
  });

  it('is rejected without the tool', () => {
    expect(reasonFor(group({}, { items: [] }), open(0))).toBe('no-collar-tool');
  });

  it('is rejected on a collar that is open', () => {
    expect(reasonFor(tryCodes(group(), 0, RIGHT).state, open(0))).toBe('collar-open');
    expect(reasonFor(tryCodes(group(), 1, RIGHT).state, open(1))).toBe('collar-open');
  });

  it('is rejected on someone who is asleep, too far away or dead, or is no companion', () => {
    const near = CONFIG.npc.nearPlayerSteps;
    expect(reasonFor(group({ position: { x: HERE.x + near, y: HERE.y } }), open(1))).toBeNull();
    expect(reasonFor(group({ position: { x: HERE.x + near + 1, y: HERE.y } }), open(1))).toBe('out-of-reach');
    expect(reasonFor(group(ASLEEP), open(1))).toBe('out-of-reach');
    expect(reasonFor(group({ health: 0 }), open(1))).toBe('out-of-reach');
    expect(reasonFor(group({}, {}, { position: HERE }), open(2))).toBe('out-of-reach');
    expect(reasonFor(group(), open(99))).toBe('out-of-reach');
  });

  it('is rejected in an encounter', () => {
    const encounter = { other: 2, stage: 'face-off', isWatched: true, cameToTalk: false, asked: [], fight: null } as const;
    const state = { ...group({}, {}, { position: HERE }), encounter };
    expect(reasonFor(state, open(0))).toBe('in-encounter');
    expect(collarView(state).collars.some(({ canTry }) => canTry)).toBe(false);
  });

  it.each(['', '123', '12345', '12a4', ' 1234', '1234\n', 1234, null, [1, 2, 3, 4]])('is rejected with %j for a code', (code) => {
    expect(reasonFor(group(), { ...open(0), code: code as string })).toBe('invalid-action');
  });

  it('is rejected with something else than a contestant', () => {
    expect(reasonFor(group(), open(0.5))).toBe('invalid-action');
  });
});

describe('a death by guessing', () => {
  it('is no murder', () => {
    const { state } = tryCodes(group(), 1, WRONG, WRONG, WRONG);
    expect(state.contestants[1]?.death?.by).toBeUndefined();
    expect(state.killings).toEqual([]);
  });

  it('is seen by the companions who are there', () => {
    const draft = group({}, {}, { position: HERE });
    unite(draft, [0, 1, 2]);
    const { state: after } = tryCodes(draft, 1, WRONG, WRONG, WRONG);
    expect((after.contestants[2] as Npc).mind.experiences).toContainEqual(expect.objectContaining({ kind: 'death', who: 1, how: 'saw' }));
  });
});

describe('an open collar', () => {
  const TO_THE_END = busy({ type: 'rest' }, HOUR, 8 * DAY);

  it('is safe in a danger zone', () => {
    const zones = { active: [quadrantAt(HERE)], announced: [] };
    expect(accept(step({ ...tryCodes(group(), 0, RIGHT).state, zones }, { type: 'scan' })).outcome).toBeNull();
    expect(accept(step({ ...group(), zones }, { type: 'scan' })).outcome).toBe('died');
  });

  it('does not go off at the end of the last day', () => {
    const { state } = tryCodes({ ...group(TO_THE_END, {}, TO_THE_END), time: 7 * DAY - HOUR }, 0, RIGHT);
    const end = accept(step(state, { type: 'sleep', hours: 2 }));
    expect(end.contestants.map(({ death }) => death?.cause)).toEqual([undefined, 'detonation', 'detonation']);
    expect(end.outcome).toBe('sole-survivor');
  });

  it('leaves time up if someone else is still alive then', () => {
    const start = { ...group(TO_THE_END, {}, { ...TO_THE_END, health: 0 }), time: 7 * DAY - HOUR };
    const end = accept(step(tryCodes(start, 0, RIGHT).state, { type: 'sleep', hours: 2 }));
    expect(end.contestants[1]?.death).toBeNull();
    expect(end.outcome).toBe('time-up');
  });

  it.each([0, 1])('of contestant %i still lets the last one alive win', (wearer) => {
    const { state } = tryCodes(group(), wearer, RIGHT);
    const start = patchContestant(patchContestant(state, 2, { health: 0 }), 1, { nourishedUntil: state.time, health: 1 });
    const end = accept(step(start, { type: 'sleep', hours: 9 }));
    expect(end.contestants[1]?.death?.cause).toBe('hunger');
    expect(end.outcome).toBe('sole-survivor');
  });
});

describe('the announcement at dawn', () => {
  /** The next dawn after the collar was opened, and after what happened besides. */
  function dawnAfter(state: GameState, day: number, happen: (draft: DraftState) => void = () => {}) {
    const draft = { ...roundTrip(state), time: (day - 1) * DAY } as DraftState;
    happen(draft);
    return { draft, dawn: dawnOf(breakDawn(draft)) };
  }
  const opened = tryCodes(group(), 0, RIGHT).state;
  const killAt = (draft: DraftState, id: number, time: number) => {
    const now = draft.time;
    draft.time = time;
    kill(draft, id, 'hunger');
    draft.time = now;
  };

  it('reads out whose collar was opened, and counts them as gone', () => {
    expect(dawnAfter(opened, 2).dawn).toMatchObject({ dead: [0], remaining: 2 });
  });

  it('reads the name out once, also if they really die later', () => {
    const companion = tryCodes(group(), 1, RIGHT).state;
    const { draft } = dawnAfter(companion, 2);
    expect(dawnAfter(draft, 3).dawn).toMatchObject({ dead: [], remaining: 2 });
    const died = dawnAfter(draft, 3, (state) => killAt(state, 1, DAY + HOUR));
    expect(died.dawn).toMatchObject({ dead: [], remaining: 2 });
    expect(isReadOut(died.draft.contestants[1] as Contestant, 2 * DAY)).toBe(false);
  });

  it('reads the name out once if they die on the same day', () => {
    const companion = tryCodes(group(), 1, RIGHT).state;
    expect(dawnAfter(companion, 2, (state) => killAt(state, 1, 5 * HOUR)).dawn).toMatchObject({ dead: [1], remaining: 2 });
  });

  it('counts a collar opened right at dawn for the next one', () => {
    const start = patchContestant(opened, 0, { collarOpenedAt: DAY });
    expect(dawnAfter(start, 2).dawn).toMatchObject({ dead: [] });
    expect(dawnAfter(start, 3).dawn).toMatchObject({ dead: [0] });
  });
});

describe('those who knew them', () => {
  /** They take in the names of the next dawn, after what happened since it. */
  const heard = (state: GameState, id: number, happen: (draft: DraftState) => void = () => {}): DraftState => {
    const draft = { ...roundTrip(state), time: DAY } as DraftState;
    breakDawn(draft);
    happen(draft);
    reflect(draft, id);
    return draft;
  };
  const believes = (state: GameState, id: number, other: number) => isBelievedAlive((state.contestants[id] as Npc).mind, other);

  it('take them for dead once the name is read out, until they notice them alive', () => {
    const draft = heard(tryCodes(group({}, {}, friendOf(1)), 1, RIGHT).state, 2);
    expect(believes(draft, 2, 1)).toBe(false);
    expect(draft.history).toContainEqual(expect.objectContaining({ who: 2, type: 'heard-death', with: [1] }));
    noteLook(draft, { between: [1, 2], aware: [1], hasLooked: true }, HERE);
    expect(believes(draft, 2, 1)).toBe(false);
    noteLook(draft, { between: [1, 2], aware: [2], hasLooked: true }, HERE);
    expect(believes(draft, 2, 1)).toBe(true);
  });

  it('do not mourn if they saw it opened', () => {
    const start = group({}, {}, { ...friendOf(1), position: HERE });
    start.meetings = [{ between: [1, 2], aware: [2], hasLooked: true }];
    expect(believes(heard(tryCodes(start, 1, RIGHT).state, 2), 2, 1)).toBe(true);
  });

  it('do not mourn if they travel together, even if they were not there', () => {
    const start = group({ ...friendOf(0), position: FAR });
    expect(believes(heard(tryCodes(start, 0, RIGHT).state, 1), 1, 0)).toBe(true);
  });

  describe('and are near at dawn', () => {
    /** Friends of 1, whose collar is opened out of their sight. */
    const opened = () => copyState(tryCodes(group({}, {}, friendOf(1)), 1, RIGHT).state);
    const meetWith = (draft: DraftState, aware: number[]) => void (draft.meetings = [{ between: [1, 2], aware, hasLooked: true }]);
    const part = (draft: DraftState) => void (draft.meetings = []);

    it('know better if they are aware of them, also if they part before taking it in', () => {
      const draft = opened();
      meetWith(draft, [2]);
      expect(believes(heard(draft, 2), 2, 1)).toBe(true);
      expect(believes(heard(draft, 2, part), 2, 1)).toBe(true);
    });

    it('mourn if they are not aware of them', () => {
      const draft = opened();
      meetWith(draft, [1]);
      expect(believes(heard(draft, 2), 2, 1)).toBe(false);
    });

    it('know better as companions, also if they part before taking it in', () => {
      const draft = opened();
      unite(draft, [1, 2]);
      const leave = (one: DraftState) => void (one.groups = []);
      expect(believes(heard(draft, 2, leave), 2, 1)).toBe(true);
    });

    it('know better if they notice them between dawn and taking it in', () => {
      const notice = (draft: DraftState) => noteLook(draft, { between: [1, 2], aware: [2], hasLooked: true }, HERE);
      expect(believes(heard(opened(), 2, notice), 2, 1)).toBe(true);
    });

    it('mourn if they only noticed them before the name was read out', () => {
      const draft = opened();
      noteLook(draft, { between: [1, 2], aware: [2], hasLooked: true }, HERE);
      part(draft);
      expect(believes(heard(draft, 2), 2, 1)).toBe(false);
    });
  });

  describe('no longer take them for dead', () => {
    const mourning = (wearer: number): DraftState => {
      const draft = copyState(tryCodes(group({}, {}, { position: HERE }), wearer, RIGHT).state);
      undergo(draft, 2, 'death', wearer);
      return draft;
    };

    it('when the player speaks to them first', () => {
      const draft = mourning(0);
      draft.meetings = [{ between: [0, 2], aware: [0], hasLooked: true }];
      draft.encounter = { other: 2, stage: 'spotted', isWatched: false, cameToTalk: false, asked: [], fight: null };
      expect(believes(accept(step(draft, { type: 'talk' })), 2, 0)).toBe(true);
    });

    it('when the wearer speaks to them', () => {
      const draft = mourning(1);
      beSpokenTo(draft, 2, 1);
      expect(believes(draft, 2, 1)).toBe(true);
    });

    it('when they join the same group', () => {
      const draft = mourning(1);
      unite(draft, [0, 1, 2]);
      expect(believes(draft, 2, 1)).toBe(true);
    });

    it('when the wearer attacks them', () => {
      const draft = mourning(1);
      startFight(draft, 1, 2, true);
      expect(believes(draft, 2, 1)).toBe(true);
    });
  });

  it('hear nothing about themselves', () => {
    const start = group({ mind: { goal: { kind: 'protect', target: 1 } } });
    expect(believes(heard(tryCodes(start, 1, RIGHT).state, 1), 1, 1)).toBe(true);
  });

  it('take in a real death again after they knew better', () => {
    const draft = group();
    undergo(draft, 2, 'death', 1);
    undergo(draft, 2, 'knows-alive', 1);
    undergo(draft, 2, 'death', 1);
    expect(believes(draft, 2, 1)).toBe(false);
  });
});

describe('the tool', () => {
  const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);
  const { locks } = LARGE_PLACES['power-station'];

  /** Nothing strips it before the run, but others can empty it later. */
  const stocked = (seed: number, loot: LootState) =>
    loot === 'stripped' ? { loot, items: [] } : stockLargePlace(seed, 'power-station', loot);

  it('is in one open, lit room of the power station in every run, whatever others took', () => {
    const shut: readonly unknown[] = [...locks.rooms, ...locks.darkRooms];
    for (const seed of SEEDS) {
      const game = soloGame(seed);
      for (const loot of ['full', 'partly-emptied', 'stripped'] as const) {
        const state = { ...game, sites: game.sites.map((site): Site => (site.kind === 'power-station' ? { ...site, ...stocked(seed, loot) } : site)) };
        const tools = state.sites.flatMap((site) => {
          const place = describePlace(state, placeOfSite(site));
          const hoards = hoardsIn(state, place);
          return hoards
            .filter(({ item }) => item.type === 'collar-tool')
            .map(({ thing, isWellHidden }) => ({
              kind: site.kind,
              isWellHidden,
              isShut: shut.includes(place.rooms[place.things[thing]?.room as number]?.kind),
              sharedWith: hoards.filter((one) => one.thing === thing).length - 1,
            }));
        });
        expect(tools, `seed ${seed}, ${loot}`).toEqual([{ kind: 'power-station', isWellHidden: false, isShut: false, sharedWith: 0 }]);
      }
    }
  });

  it('is left alone by others, and found by the player after them', () => {
    const draft = { ...createGame(1, { contestants: 2 }), traces: {} } as DraftState;
    const place = describePlace(draft, placeOfSite(draft.sites.find(({ kind }) => kind === 'power-station') as Site));
    const thing = hoardsIn(draft, place).find(({ item }) => item.type === 'collar-tool')?.thing as number;
    expect(inspect(draft, draft.contestants[1] as Contestant, place.id, thing).found).toEqual([]);
    expect(inspect(draft, playerOf(draft), place.id, thing).found).toEqual([TOOL]);
  });
});

describe('what the player is shown', () => {
  it('has the digits they have read, and never one they have not', () => {
    const game = (scenario: ScenarioId) => collarView(createGame(1, { scenario }));
    const code = collarCode(1);
    expect(game('collar-whole-code').digits).toEqual(code.map(({ digit }) => digit));
    expect(game('collar-one-missing').digits).toEqual(code.map(({ place, digit }) => (place === 'lighthouse' ? null : digit)));
    expect(collarView(group()).digits).toEqual([null, null, null, null]);
  });

  it('says whose collar can be opened now', () => {
    const { state } = tryCodes(group(), 1, RIGHT);
    expect(collarView(state)).toMatchObject({
      hasTool: true,
      collars: [{ wearer: 0, isOpen: false, canTry: true }, { wearer: 1, isOpen: true, canTry: false }],
    });
    expect(collarView(group({}, { items: [] }))).toMatchObject({ hasTool: false, collars: [{ canTry: false }, { canTry: false }] });
  });
});

it('plays back exactly from a replay', () => {
  const options = { scenario: 'collar-one-missing' } as const;
  const start = createGame(1, options);
  let replay = startReplay({ commit: 'a', isDirty: false }, 1, options, start);
  let state = start;
  for (const action of [open(0, WRONG), open(0)]) {
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
  }
  const parsed = parseReplay(JSON.stringify(replay));
  if (!parsed.ok) throw new Error(parsed.error);
  const played = playReplay(parsed.replay);
  expect(played.divergence).toBeNull();
  expect(played.state).toStrictEqual(state);
  expect(playerOf(played.state)).toMatchObject({ collar: 'disarmed', wrongTries: 1 });
});
