import { describe, expect, it } from 'vitest';
import { CONFIG, clockAt, createGame, parseReplay, playReplay, recordAction, startReplay, step, type GameState, type SmallScene } from '../../src/sim/index.ts';
import { startOfDay } from '../../src/sim/clock.ts';
import { SIZE } from '../../src/sim/grid.ts';
import { isWalkable, quadrantAt, terrainAt } from '../../src/sim/map.ts';
import { breakDawn, endIfDecided, kill } from '../../src/sim/run.ts';
import { onMap } from '../../src/sim/small-scene-land.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState } from '../../src/sim/step.ts';
import { accept, playerOf } from './helpers.ts';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const ALONE: SmallScene = { people: [] };
const MARA: SmallScene = { people: [{ name: 'Mara' }] };
const start = (scene: SmallScene, seed = 1): GameState => createGame(seed, { scene });
const person = (state: GameState, id = 1) => {
  const { mind, ...rest } = state.contestants[id] ?? {};
  if (!mind) throw new Error(`No mind: ${id}`);
  return { ...rest, mind };
};

describe('a scene with only people', () => {
  it('is a field with one building, in a sea of the usual size', () => {
    const { map, sites } = start(MARA);
    const tiles = map.rows.join('');
    expect([map.width, map.rows.length]).toEqual([SIZE, SIZE]);
    expect([...tiles].filter((tile) => tile === ',')).toHaveLength(CONFIG.smallScene.fieldTiles ** 2);
    expect(new Set(tiles)).toEqual(new Set(['~', ',']));
    expect(sites.map(({ kind }) => kind)).toEqual(['lot']);
  });

  it('starts at dawn of day 1 with no zones, and everyone somewhere on the land', () => {
    for (const seed of SEEDS) {
      const state = start(MARA, seed);
      expect(state.zones).toEqual({ active: [], announced: [] });
      expect(clockAt(state.time)).toMatchObject({ day: 1, hour: CONFIG.time.dawnHour });
      for (const { position } of state.contestants) expect(isWalkable(terrainAt(state.map, position))).toBe(true);
    }
  });

  it('is the same again with the same seed', () => {
    expect(start(MARA, 3)).toEqual(start(MARA, 3));
    expect(start(MARA, 3)).not.toEqual(start(MARA, 4));
  });
});

describe('people in a scene', () => {
  it('are as the scene says', () => {
    const scene: SmallScene = {
      people: [
        {
          name: 'Mara Lind', sex: 'female', base: 'protector', traits: { empathy: 60 }, modifiers: ['nurse', 'guard', 'shaken'],
          goal: 'find', strength: 50, target: 'Viktor', items: ['bread'], at: [2, 1], feels: { player: { trust: 20 } },
        },
        { name: 'Viktor', at: [30, 30] },
      ],
    };
    for (const seed of SEEDS) {
      const { name, sex, items, mind } = person(start(scene, seed));
      expect({ name, sex, items: items?.map(({ type }) => type) }).toEqual({ name: { given: 'Mara', family: 'Lind' }, sex: 'female', items: ['bread'] });
      expect(mind).toMatchObject({ base: 'protector', goal: goalOf('find', 2) });
      expect(mind.traits.empathy).toBe(60);
      expect(mind.modifiers.map(({ kind }) => kind).sort()).toEqual(['guard', 'nurse', 'shaken']);
      expect(mind.feelings).toContainEqual({ toward: 0, affection: 0, trust: 20, fear: 0 });
    }
  });

  it('have no modifiers and no ties that the scene does not name', () => {
    for (const seed of SEEDS) {
      const { ties, mind } = person(start(MARA, seed));
      expect([ties, mind.modifiers]).toEqual([[], []]);
    }
  });

  it('can be killers, with a weapon unless the scene says what they have', () => {
    const killer = (items?: ['bread']) => person(start({ people: [{ name: 'Mara', base: 'killer', traits: { empathy: 3 }, ...(items && { items }) }] }));
    expect(killer().items).not.toEqual([]);
    expect(killer().mind.traits.empathy).toBe(3);
    expect(killer(['bread']).items?.map(({ type }) => type)).toEqual(['bread']);
  });

  it('may notice each other at once if they start side by side', () => {
    const near: SmallScene = { player: { at: [5, 5] }, people: [{ name: 'Mara', at: [6, 5] }] };
    const far: SmallScene = { player: { at: [5, 5] }, people: [{ name: 'Mara', at: [7, 5] }] };
    const met = (scene: SmallScene) => SEEDS.filter((seed) => start(scene, seed).contacts.some(({ noticedBy }) => noticedBy.length > 0));
    expect(met(near).length).toBeGreaterThan(0);
    expect(met(far).length).toBeLessThan(met(near).length);
  });
});

describe('the stage of a scene', () => {
  const stagedAt = (scene: Partial<SmallScene>) => {
    const { time, aliveElsewhere } = start({ ...MARA, ...scene });
    return { day: clockAt(time).day, aliveElsewhere };
  };
  const { stages } = CONFIG.smallScene;
  const IN_SCENE = 2;

  it.each(['start', 'middle', 'end'] as const)('sets the day and how many are alive elsewhere: %s', (stage) => {
    const { day, alive } = stages[stage];
    expect(stagedAt({ stage })).toEqual({ day, aliveElsewhere: alive - IN_SCENE });
  });

  it('is the start without a stage or a day', () => {
    expect(stagedAt({})).toEqual(stagedAt({ stage: 'start' }));
  });

  it('leaves the day to the scene if it names one', () => {
    expect(stagedAt({ stage: 'end', day: 2 })).toEqual({ day: 2, aliveElsewhere: stages.end.alive - IN_SCENE });
  });

  it.each([
    [stages.middle.fromDay - 1, 'start'],
    [stages.middle.fromDay, 'middle'],
    [stages.end.fromDay - 1, 'middle'],
    [stages.end.fromDay, 'end'],
  ] as const)('follows from the day: %i is the %s', (day, stage) => {
    expect(stagedAt({ day })).toEqual({ day, aliveElsewhere: stages[stage].alive - IN_SCENE });
  });

  it('has nobody elsewhere if the scene has as many people or more', () => {
    const crowd = (others: number) => ({ stage: 'end', people: Array.from({ length: others }, (_, i) => ({ name: `Person${i}` })) }) as const;
    expect(stagedAt(crowd(stages.end.alive - 2)).aliveElsewhere).toBe(1);
    expect(stagedAt(crowd(stages.end.alive - 1)).aliveElsewhere).toBe(0);
    expect(stagedAt(crowd(stages.end.alive)).aliveElsewhere).toBe(0);
  });

  it('does not change who has won', () => {
    const draft = copyState(start({ ...MARA, stage: 'start' }));
    expect(endIfDecided(draft, kill(draft, 1, 'hunger'))).toEqual([{ type: 'ended', outcome: 'sole-survivor' }]);
  });

  it('is not there in an ordinary run', () => {
    const state = createGame(1);
    expect(state).not.toHaveProperty('aliveElsewhere');
    expect(state).not.toHaveProperty('hasNoNewZones');
  });
});

describe('dawn in a scene', () => {
  const zonesAfterDawn = (scene: Partial<SmallScene>) => {
    const draft = copyState(start({ ...ALONE, player: { at: [0, 0] }, ...scene }));
    draft.time = startOfDay(5);
    breakDawn(draft);
    return draft.zones;
  };

  it('announces no zones unless the scene names some', () => {
    expect(zonesAfterDawn({})).toEqual({ active: [], announced: [] });
    expect(zonesAfterDawn({ zones: { active: [], announced: [] } })).toEqual({ active: [], announced: [] });
    expect(zonesAfterDawn({ zones: { announced: [[39, 39]] } }).announced.length).toBeGreaterThan(1);
  });
});

describe('the rest of a scene', () => {
  it('starts at its hour, and the hours before dawn end the day', () => {
    expect(clockAt(start({ ...ALONE, day: 2, hour: 10 }).time)).toMatchObject({ day: 2, hour: 10 });
    expect(clockAt(start({ ...ALONE, day: 2, hour: 3 }).time)).toMatchObject({ day: 2, hour: 3 });
    expect(start({ ...ALONE, hour: 3 }).time).toBeGreaterThan(start({ ...ALONE, hour: 23 }).time);
  });

  it('has loose items in the site at that place, or in a crate that the player knows of', () => {
    const scene: SmallScene = {
      ...ALONE,
      land: [',,,,'],
      things: [{ item: 'pistol', at: [3, 0] }, { site: 'lot', at: [0, 0], items: ['bread'] }, { item: 'knife', at: [0, 0] }],
    };
    const state = start(scene);
    expect(state.sites.map(({ kind, items }) => [kind, items.map(({ type }) => type)])).toEqual([['lot', ['bread', 'knife']], ['cache', ['pistol']]]);
    expect(state.sites.map(({ position }) => position)).toEqual([onMap(scene, [0, 0]), onMap(scene, [3, 0])]);
    expect(playerOf(state).discovered).toEqual([1]);
  });

  it('closes the areas that it names', () => {
    const scene: SmallScene = { ...ALONE, player: { at: [0, 0] }, zones: { active: [[39, 39], [38, 39]], announced: [[20, 0]] } };
    const { active, announced } = start(scene).zones;
    const closed = quadrantAt(onMap(scene, [39, 39]));
    expect(active).toEqual([closed]);
    expect(announced).toEqual([closed, quadrantAt(onMap(scene, [20, 0]))]);
  });

  it('can have a large place', () => {
    const [hospital] = start({ ...ALONE, things: [{ site: 'hospital', at: [5, 5] }] }).sites.filter(({ kind }) => kind === 'hospital');
    expect(hospital?.loot).toBeDefined();
  });
});

describe('a recording of a scene', () => {
  const scene: SmallScene = { stage: 'end', people: [{ name: 'Mara', at: [6, 5] }, { name: 'Viktor', base: 'hothead' }], player: { at: [30, 30] } };
  const record = () => {
    let state = start(scene);
    let replay = startReplay({ commit: 'abc1234', isDirty: false }, 1, { scene }, state);
    for (let i = 0; i < 6 && !state.encounter; i++) {
      state = accept(step(state, { type: 'rest' }));
      replay = recordAction(replay, { type: 'rest' }, state);
    }
    return { state, replay };
  };

  it('ends the same', () => {
    const { state, replay } = record();
    const read = parseReplay(JSON.stringify(replay));
    if (!read.ok) throw new Error(read.error);
    expect(playReplay(read.replay)).toMatchObject({ state, divergence: null });
  });

  it('is refused if the scene is wrong, or goes with a scenario', () => {
    const { replay } = record();
    const withOptions = (options: object) => parseReplay(JSON.stringify({ ...replay, options }));
    expect(withOptions({ scene: { people: [{ name: 'Mara', base: 'nobody' }] } })).toMatchObject({ ok: false, error: expect.stringContaining('people[0].base') });
    expect(withOptions({ scene, scenario: 'ambushed' })).toMatchObject({ ok: false });
    expect(() => createGame(1, { scene, scenario: 'ambushed' })).toThrow('A scene has its own people');
  });
});
