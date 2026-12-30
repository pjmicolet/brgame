import { describe, expect, it } from 'vitest';
import { createGame, gravesInSight, step, type Action, type Contestant, type GameState, type Grave, type ItemType, type Position } from '../../src/sim/index.ts';
import { describeGrave, readGrave, rememberGraves, NO_GRAVES } from '../../src/ui/graves.ts';
import { rememberAction, rememberStart } from '../../src/ui/memory.ts';

const BASE = createGame(1, { contestants: 24, scenario: 'graves' });
const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;
const here = playerOf(BASE).position;
const away = (from: Position, to: Position) => Math.abs(from.x - to.x) + Math.abs(from.y - to.y);

const one = (given: string, cause: Grave['dead'][number]['cause'], weapon: ItemType | null = null, id = 1) =>
  ({ id, name: { given, family: 'Rask' }, time: 0, cause, weapon });
const stone = (...dead: Grave['dead']): Grave => ({ position: { x: 0, y: 0 }, dead });

/** The same state with the player somewhere else. */
const movedTo = (state: GameState, position: Position): GameState => ({
  ...state,
  contestants: state.contestants.map((each) => (each.id === state.playerId ? { ...each, position } : each)),
});
const shared = gravesInSight(BASE).find(({ dead }) => dead.length === 2) as Grave;

describe('what a stone says', () => {
  it('names one, how they died and when', () => {
    expect(describeGrave(stone(one('Odile', 'killed', 'knife')))).toMatch(/^Here lies Odile Rask\. Stabbed, day \d, \d\d:\d\d\.$/);
  });

  it.each([
    ['hunger', null, 'Starved'],
    ['kill-zone', null, 'Caught in a danger zone'],
    ['killed', null, 'Killed with bare hands'],
    ['killed', 'pistol', 'Shot'],
    ['killed', 'automatic', 'Shot'],
    ['killed', 'crossbow', 'Shot'],
    ['killed', 'axe', 'Cut down'],
    ['killed', 'bat', 'Beaten to death'],
  ] as const)('puts %s with %s in plain words', (cause, weapon, words) => {
    expect(describeGrave(stone(one('Odile', cause, weapon)))).toContain(`. ${words}, day `);
  });

  it('names everyone under a shared stone', () => {
    const text = describeGrave(stone(one('Odile', 'hunger'), one('Tom', 'kill-zone', null, 2)));
    expect(text).toMatch(/^Here lie two\. Odile Rask: starved, day .* Tom Rask: caught in a danger zone, day /);
  });
});

describe('remembering graves', () => {
  it('starts with those in sight, and not the one further off', () => {
    const { graves } = rememberStart(BASE);
    expect(graves).toEqual(gravesInSight(BASE));
    expect(graves.map(({ position }) => away(position, here)).sort()).toEqual([3, 5]);
  });

  it('keeps a grave that is out of sight, and learns of more dead only once back', () => {
    const [first, second] = shared.dead as [Grave['dead'][number], Grave['dead'][number]];
    const known = [{ ...shared, dead: [first] }];
    const elsewhere = movedTo(BASE, { x: here.x + 40, y: here.y });
    expect(rememberGraves(known, elsewhere)).toContainEqual(known[0]);
    expect(rememberGraves(known, BASE).find(({ position }) => position === shared.position || away(position, shared.position) === 0)?.dead).toEqual([first, second]);
  });

  it('hands back the same list if nothing is new', () => {
    const graves = rememberGraves(NO_GRAVES, BASE);
    expect(rememberGraves(graves, BASE)).toBe(graves);
  });

  it('comes out the same when the steps are played again', () => {
    const actions: Action[] = [{ type: 'rest' }, { type: 'rest' }];
    const play = () => {
      let state = BASE;
      let memory = rememberStart(state);
      for (const action of actions) {
        const result = step(state, action);
        if (!result.ok) throw new Error(result.reason);
        memory = rememberAction(memory, state, action, result);
        state = result.state;
      }
      return memory.graves;
    };
    expect(play()).toEqual(play());
    expect(play().length).toBeGreaterThanOrEqual(2);
  });
});

describe('reading a stone', () => {
  const beside = movedTo(BASE, { x: shared.position.x + 1, y: shared.position.y });
  const on = movedTo(BASE, shared.position);

  it('happens on stepping onto it, and not while standing there', () => {
    expect(readGrave(beside, on, false).text).toBe(describeGrave(shared));
    expect(readGrave(on, on, false).text).toBe('');
    expect(readGrave(on, beside, false).text).toBe('');
  });

  it('waits for an encounter to end', () => {
    const met = createGame(1, { contestants: 24, scenario: 'attacked-guarded' });
    const { position } = playerOf(met);
    const other = met.contestants.findIndex((each, id) => id !== met.playerId && id !== met.encounter?.other && !each.death);
    const contestants = met.contestants.map((each, id): Contestant => (id === other ? { ...each, position, death: { cause: 'hunger', time: 0 } } : each));
    const busy = { ...met, contestants };
    const free = { ...busy, encounter: null };
    const before = movedTo(free, { x: position.x + 1, y: position.y });
    expect(readGrave(before, busy, false)).toEqual({ text: '', isUnread: true });
    expect(readGrave(busy, free, true).text).toMatch(/^Here lies /);
  });
});
