import { describe, expect, it } from 'vitest';
import { createGame, step, visibleScene, type Action, type GameState, type Position } from '../../src/sim/index.ts';
import { paintGround } from '../../src/ui/ground.ts';
import { createPalette } from '../../src/ui/palette.ts';
import { Party, partyView, type PartyMember } from '../../src/ui/party.ts';
import { pictureOfMember, placesBeside, placesInside } from '../../src/ui/partyArt.ts';
import { NOTHING } from '../../src/ui/placeView.ts';
import { SCREEN, TILE, VIEW_HEIGHT, WINDOW } from '../../src/ui/screen.ts';
import { SLEEP_MARK } from '../../src/ui/sprites.ts';
import { FOOTING, LENS } from '../../src/ui/mapCamera.ts';
import { peopleOnMap } from '../../src/ui/partyWalk.ts';
import { drawWorld, type Walker } from '../../src/ui/worldView.ts';

const asleep = (): GameState => createGame(1, { contestants: 12, scenario: 'companions-asleep' });

function act(state: GameState, action: Action): GameState {
  const result = step(state, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const members = (): PartyMember[] => partyView(asleep());
const awake = (): PartyMember[] => members().map((one) => ({ ...one, isAsleep: false }));

describe('who is drawn with the player', () => {
  it('draws companions who sleep beside the player lying, with a mark over them', () => {
    const party = members();
    expect(party.map(({ isAsleep, isBeside }) => [isAsleep, isBeside])).toEqual([[true, true], [true, true]]);
    const { body, mark } = pictureOfMember(party[0] as PartyMember, 'south', 0, 'west');
    expect(body.width).toBeGreaterThan(body.height);
    expect(mark?.sprite).toBe(SLEEP_MARK);
  });

  it('draws them standing once they are woken', () => {
    const party = partyView(act(asleep(), { type: 'wake-companions' }));
    expect(party.map(({ isAsleep }) => isAsleep)).toEqual([false, false]);
    const { body, mark } = pictureOfMember(party[0] as PartyMember, 'north', 0, 'west');
    expect(body.height).toBeGreaterThan(body.width);
    expect(mark).toBeNull();
  });

  it('does not draw those left behind beside the player, and shows the change once', () => {
    const party = new Party();
    const before = asleep();
    party.of(before);
    expect(party.hasChanged()).toBe(true);
    expect(party.hasChanged()).toBe(false);
    let state = act(before, { type: 'leave-asleep' });
    state = act(state, { type: 'move', direction: 'south' });
    const after = party.of(state);
    expect(after.map(({ isBeside }) => isBeside)).toEqual([false, false]);
    expect(after[0]?.position).toEqual(before.contestants[before.playerId]?.position);
    expect(party.hasChanged()).toBe(true);
  });

  it('puts them to either side of the player on the map, never over them', () => {
    for (const party of [members(), awake(), [...members(), ...awake()]]) {
      const places = placesBeside(party);
      for (const { member, x } of places) {
        const half = pictureOfMember(member, 'south', 0, 'west').body.width / 2;
        expect(Math.abs(x) - half).toBeGreaterThan(8);
      }
      expect(new Set(places.map(({ x, y }) => `${x},${y}`)).size).toBe(party.length);
    }
  });

  it('keeps them clear of the things in a room', () => {
    const owners = new Uint8Array(WINDOW.width * WINDOW.height).fill(NOTHING);
    // Something to click at the foot of the room, on the left.
    for (let y = 60; y < WINDOW.height; y++) owners.fill(0, y * WINDOW.width, y * WINDOW.width + 60);
    for (const { left, picture } of placesInside(members(), owners)) {
      expect(left >= 60 || left + picture.width * 2 <= 0).toBe(true);
    }
    const [one, other] = placesInside(members(), null);
    expect(one?.left).toBeLessThan(WINDOW.width / 2);
    expect(other?.left).toBeGreaterThan(WINDOW.width / 2);
  });
});

type Place = GameState['contestants'][number]['location'];

/** The player and the two companions moved about, awake unless the scenario's sleep is kept. */
function standing(spots: readonly Position[], locations: readonly Place[] = [], isAwake = true): GameState {
  const state = isAwake ? act(asleep(), { type: 'wake-companions' }) : asleep();
  const { position } = state.contestants[state.playerId]!;
  const ids = [state.playerId, ...partyView(state).map(({ id }) => id)];
  const contestants = state.contestants.map((one) => {
    const i = ids.indexOf(one.id);
    if (i < 0) return one;
    const by = spots[i] ?? { x: 0, y: 0 };
    return { ...one, position: { x: position.x + by.x, y: position.y + by.y }, location: locations[i] ?? null };
  });
  return { ...state, contestants };
}

describe('walls between the player and a companion', () => {
  /** A room of a house with another behind it. */
  function house(): { here: Place; next: Place } {
    const state = asleep();
    for (const { id } of state.sites) {
      const location = { place: `site:${id}`, room: 0 };
      const patched = { ...state, contestants: state.contestants.map((one) => ({ ...one, location })) };
      const scene = visibleScene(patched, state.playerId);
      const door = scene?.roomKind !== 'outdoors' ? scene?.doors[0] : undefined;
      if (door !== undefined) return { here: location, next: { ...location, room: door } };
    }
    throw new Error('No house');
  }
  const together: Position[] = [];
  const drawn = (locations: Place[]) => partyView(standing(together, locations)).length;

  it('does not draw someone in a house when the player is outside, nor the other way round', () => {
    const { here } = house();
    expect(drawn([null, here, here])).toBe(0);
    expect(drawn([here, null, null])).toBe(0);
  });

  it('draws those in the same room, and not those in the next', () => {
    const { here, next } = house();
    expect(drawn([here, here, next])).toBe(1);
  });

  it('counts someone searching open ground as out of doors', () => {
    const state = standing(together);
    const { x, y } = state.contestants[state.playerId]!.position;
    expect(drawn([{ place: `tile:${y * state.map.width + x}`, room: 0 }, null, null])).toBe(2);
  });
});

const SOUTH = { x: 0, y: 1 };
const NORTH = { x: 0, y: -1 };
const HERE = { x: 0, y: 0 };

function walker(state: GameState, over: Partial<Walker> = {}): Walker {
  const { x, y } = state.contestants[state.playerId]!.position;
  const at = { x: x * TILE + FOOTING.x, y: y * TILE + FOOTING.y };
  return { ...at, facing: 'north', isInside: false, frame: 0, standing: null, progress: 1, ...over };
}

describe('companions walking', () => {
  function walk(from: readonly Position[], to: readonly Position[], isAwake = true): { party: Party; state: GameState } {
    const party = new Party();
    party.of(standing(from, [], isAwake));
    const state = standing(to, [], isAwake);
    party.of(state);
    return { party, state };
  }
  const at = ({ party, state }: ReturnType<typeof walk>, progress: number, frame: 0 | 1 = 0) =>
    peopleOnMap(party.now, party.before, walker(state, { progress, frame }))[0]!;

  it('faces the way they go, and strides from one tile to the next with the player', () => {
    // The player walks north from the middle, and they follow.
    const step = walk([HERE, SOUTH, SOUTH], [NORTH, HERE, HERE]);
    const [start, middle, end] = [0, 0.5, 1].map((progress) => at(step, progress, progress < 1 ? 1 : 0));
    expect(middle!.facing).toBe('north');
    expect(middle!.frame).toBe(1);
    expect(end!.frame).toBe(0);
    expect(start!.foot.y - end!.foot.y).toBeCloseTo(TILE, 0);
    expect(middle!.foot.y).toBeCloseTo((start!.foot.y + end!.foot.y) / 2);
  });

  it('stands still once they stop, still facing that way', () => {
    const step = walk([HERE, { x: 3, y: 0 }], [HERE, { x: 2, y: 0 }]);
    step.party.of(structuredClone(step.state));
    const still = at(step, 0.5, 1);
    expect([still.facing, still.frame]).toEqual(['west', 0]);
    expect(still.foot).toEqual(at(step, 0).foot);
  });

  it('does not slide someone who got further, or turn someone asleep', () => {
    const far = walk([HERE, { x: 4, y: 0 }], [HERE, { x: 2, y: 0 }]);
    expect(at(far, 0).foot).toEqual(at(far, 1).foot);
    expect(at(far, 0.5, 1).frame).toBe(0);
    const sleeper = walk([HERE, { x: 3, y: 0 }], [HERE, { x: 2, y: 0 }], false);
    expect(sleeper.party.now.members[0]).toMatchObject({ heading: null, hasStepped: false });
  });

  it('keeps two on one tile behind the player apart, one to each side', () => {
    const { party, state } = walk([HERE, SOUTH, SOUTH], [HERE, SOUTH, SOUTH]);
    const player = walker(state);
    const [one, other] = peopleOnMap(party.now, party.before, player);
    expect(one!.foot.x).toBeLessThan(player.x);
    expect(other!.foot.x).toBeGreaterThan(player.x);
  });

  it('never covers the player with a follower to the south of them', () => {
    const { party, state } = walk([HERE, SOUTH, SOUTH], [HERE, SOUTH, SOUTH]);
    const world = { ground: paintGround(state.map), scenery: [], closed: [] };
    const draw = (withParty?: Party) => {
      const pixels = new Uint32Array(SCREEN.width * VIEW_HEIGHT);
      drawWorld(pixels, world, walker(state), createPalette(0, 0), withParty);
      // The figure of the player, above their feet.
      const feet = 134;
      return Array.from({ length: 22 }, (_, row) => {
        const start = (feet - 22 + row) * SCREEN.width + LENS.centreX - 8;
        return Array.from(pixels.subarray(start, start + 16));
      });
    };
    expect(draw(party)).toEqual(draw());
  });
});
