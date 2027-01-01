import { describe, expect, it } from 'vitest';
import { createGame, step, type Action, type GameState } from '../../src/sim/index.ts';
import { Party, partyView, type PartyMember } from '../../src/ui/party.ts';
import { pictureOfMember, placesBeside, placesInside } from '../../src/ui/partyArt.ts';
import { NOTHING } from '../../src/ui/placeView.ts';
import { WINDOW } from '../../src/ui/screen.ts';
import { SLEEP_MARK } from '../../src/ui/sprites.ts';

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
