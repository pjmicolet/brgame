import { describe, expect, it } from 'vitest';
import {
  createGame,
  isWalkable,
  terrainAt,
  visibleScene,
  type Contestant,
  type GameState,
  type PlaceId,
  type PlaceKind,
  type Scene,
  type ThingKind,
} from '../../src/sim/index.ts';
import { describePlace } from '../../src/sim/places.ts';
import { PlaceMode } from '../../src/ui/placeMode.ts';
import { describeArrival, sceneName, thingName } from '../../src/ui/placeText.ts';
import { marksOf, paintPlace, targetAt } from '../../src/ui/placeView.ts';
import { SCREEN, toGamePixel } from '../../src/ui/screen.ts';
import { NO_VISITS, rememberScene } from '../../src/ui/visits.ts';

const BASE = createGame(3, { contestants: 1 });

function inside(place: PlaceId, room: number): GameState {
  const player = BASE.contestants[0] as Contestant;
  return { ...BASE, contestants: [{ ...player, location: { place, room } }] };
}

/** Every room of every site, and a good many outdoor places. */
const STATES: GameState[] = [];
for (const { id, kind } of BASE.sites) {
  if (kind === 'base') continue;
  const place: PlaceId = `site:${id}`;
  describePlace(BASE, place).rooms.forEach((_, room) => STATES.push(inside(place, room)));
}
const wild = new Map<PlaceKind, number>();
for (let tile = 0; tile < BASE.map.width * BASE.map.height; tile += 41) {
  const position = { x: tile % BASE.map.width, y: Math.floor(tile / BASE.map.width) };
  if (!isWalkable(terrainAt(BASE.map, position))) continue;
  const place: PlaceId = `tile:${tile}`;
  const kind = describePlace(BASE, place).kind;
  const count = wild.get(kind) ?? 0;
  if (count >= 15) continue;
  wild.set(kind, count + 1);
  STATES.push(inside(place, 0));
}
const sceneOf = (state: GameState) => visibleScene(state, state.playerId) as Scene;

const EASY_TO_SEE = 90;

describe('the view of a place', () => {
  it('shows everything there clearly enough to point at, opened or not', () => {
    const kinds = new Set<string>();
    for (const state of STATES) {
      const scene = sceneOf(state);
      kinds.add(scene.placeKind).add(scene.roomKind);
      for (const isOpened of [false, true]) {
        const things = scene.things.map((thing) => ({ ...thing, isOpened }));
        const view = paintPlace({ ...scene, things });
        expect(view.targets).toHaveLength(things.length + scene.doors.length);
        const seen = new Array<number>(view.targets.length).fill(0);
        for (const owner of view.owners) if (owner < seen.length) seen[owner] = (seen[owner] ?? 0) + 1;
        expect(Math.min(...seen), JSON.stringify(scene)).toBeGreaterThan(EASY_TO_SEE);
        marksOf(view).forEach(({ point }, i) => expect(targetAt(view, point)).toBe(i));
      }
    }
    // Ten rooms and outdoors, five kinds of building, and six kinds of outdoor place. "Workshop" is both.
    // Then the hospital, with ten rooms that nothing else has, three more large places of one kind and six rooms each, and the harbour with seven.
    expect(kinds.size).toBe(60);
  });

  it('gives no sign of which things could hide a person', () => {
    for (const state of STATES.slice(0, 60)) {
      const scene = sceneOf(state);
      const things = scene.things.map((thing) => ({ ...thing, canHide: !thing.canHide }));
      expect(paintPlace({ ...scene, things }).inks).toEqual(paintPlace(scene).inks);
    }
  });

  it('has names for everything', () => {
    for (const state of STATES) {
      const scene = sceneOf(state);
      expect(sceneName(scene)).toBeTruthy();
      expect(describeArrival(scene)).toBeTruthy();
      for (const { kind } of scene.things) expect(thingName(kind)).toBeTruthy();
    }
  });
});

describe('pointing', () => {
  const isExit = (kind: ThingKind) => kind === 'window' || kind === 'back-door';

  it('reaches everything by jumping, forwards and backwards, and offers the right action', () => {
    for (const state of STATES) {
      const scene = sceneOf(state);
      const expected = [
        ...scene.things.map(({ id, kind }) => (isExit(kind) ? { type: 'leave' } : { type: 'inspect', thing: id })),
        ...scene.doors.map((room) => ({ type: 'go', room })),
        ...(scene.canLeave ? [{ type: 'leave' }] : []),
      ];
      for (const by of [1, -1] as const) {
        const mode = new PlaceMode();
        mode.update(state);
        const actions = expected.map(() => {
          mode.jump(by);
          return mode.choice(NO_VISITS)?.action;
        });
        const sorted = (list: readonly unknown[]) => list.map((item) => JSON.stringify(item)).sort();
        expect(sorted(actions)).toEqual(sorted(expected));
      }
    }
  });

  it('says where a doorway is, and names it only once the player has been through it', () => {
    const state = STATES.find((candidate) => sceneOf(candidate).doors.length > 0) as GameState;
    const { place, room } = (state.contestants[0] as Contestant).location as { place: PlaceId; room: number };
    const next = inside(place, sceneOf(state).doors[0] as number);
    const mode = new PlaceMode();
    mode.update(state);
    const doorLabel = (visits = NO_VISITS) => {
      for (let i = 0; i < 20; i++) {
        mode.jump(1);
        const choice = mode.choice(visits);
        if (choice?.action.type === 'go' && choice.action.room === sceneOf(next).room) return choice.label;
      }
      return null;
    };
    expect(sceneOf(state).room).toBe(room);
    expect(doorLabel()).toMatch(/^((Left|Middle|Right|First|Second|Third|Fourth|Fifth) door|Door)$/);
    expect(doorLabel(rememberScene(NO_VISITS, sceneOf(next), []))).toBe(sceneName(sceneOf(next)));
  });

  it('moves with the keys, faster when held, and stays in the window', () => {
    const mode = new PlaceMode();
    mode.update(STATES[0] as GameState);
    const start = mode.pointer;
    mode.steer(['east'], 16);
    expect(mode.pointer.x - start.x).toBe(2);
    const before = mode.pointer.x;
    for (let i = 0; i < 30; i++) mode.steer(['east', 'south'], 16);
    expect(mode.pointer.x - before).toBeGreaterThan(50);
    for (let i = 0; i < 200; i++) mode.steer(['east', 'south'], 16);
    expect(mode.pointer).toEqual({ x: 239, y: 119 });
  });
});

describe('the mouse', () => {
  it('shares the pointer with the keys: whichever moved last has it', () => {
    const [first, second] = STATES as [GameState, GameState];
    const mode = new PlaceMode();
    mode.update(first);
    mode.followMouse({ x: 30, y: 40 });
    expect(mode.pointer).toEqual({ x: 30, y: 40 });
    mode.update(second);
    expect(mode.pointer).toEqual({ x: 30, y: 40 });

    mode.steer(['east'], 16);
    mode.followMouse({ x: 30, y: 40 });
    expect(mode.pointer).toEqual({ x: 32, y: 40 });
    mode.update(first);
    expect(mode.pointer).toEqual({ x: 120, y: 72 });
  });

  it('finds the right pixel at any whole-number scale, with the canvas anywhere', () => {
    for (const scale of [1, 2, 3, 5]) {
      for (const ratio of [1, 1.5, 2]) {
        const size = scale / ratio;
        const canvas = {
          left: 37 / ratio,
          top: 11 / ratio,
          width: SCREEN.width * size,
          height: SCREEN.height * size,
        };
        for (const [x, y] of [[0, 0], [100, 57], [255, 223]] as const) {
          const page = { x: canvas.left + (x + 0.5) * size, y: canvas.top + (y + 0.5) * size };
          expect(toGamePixel(canvas, page)).toEqual({ x, y });
        }
      }
    }
  });
});
