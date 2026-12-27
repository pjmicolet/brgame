import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  step,
  type Action,
  type Contestant,
  type ContestantEvent,
  type GameState,
  type RejectionReason,
} from '../../src/sim/index.ts';
import { bearing, describeRejection, describeStep } from '../../src/ui/messages.ts';
import { listItems } from '../../src/ui/text.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const HOUR = CONFIG.time.ticksPerHour;

function game(player: Partial<Contestant> = {}, changes: Partial<GameState> = {}): GameState {
  const base = createGame(1, { contestants: 1 });
  const contestant = { ...(base.contestants[base.playerId] as Contestant), ...player };
  return { ...base, contestants: [contestant], ...changes };
}

function tell(state: GameState, action: Action): string {
  const result = step(state, action);
  if (!result.ok) return describeRejection(result.reason);
  return describeStep(state, result.state, result.events, NO_VISITS);
}

const event = (what: object): ContestantEvent =>
  ({ contestantId: 0, ...what }) as unknown as ContestantEvent;
const say = (...events: ContestantEvent[]) => describeStep(game(), game(), events, NO_VISITS);

describe('messages', () => {
  it('has words for everything that can happen to the player', () => {
    const search = { type: 'inspected', thing: 1, thingKind: 'drawers', found: null, wasOpened: false, discovered: [], pickedClean: false };
    expect(say(event(search))).toBe('You pull out the drawers. You find nothing you can use.');
    expect(say(event({ ...search, thingKind: 'bush', pickedClean: true }))).toMatch(/picked clean/);
    const axe = { kind: 'weapon', type: 'axe', owner: null };
    expect(say(event({ ...search, found: axe }))).toBe('You pull out the drawers. You find an axe.');
    expect(say(event({ ...search, wasOpened: true }))).toMatch(/Someone else got to it first/);
    expect(say(event({ type: 'scanned', discovered: [] }))).toMatch(/nothing new/);
    expect(say(event({ type: 'departed' }))).toMatch(/sent out/);
    expect(say(event({ type: 'woken', cause: 'zone-announced' }))).toMatch(/danger zone/);
    expect(say(event({ type: 'died', cause: 'hunger' }))).toMatch(/starved/);
    expect(say(event({ type: 'something-new' }))).toBe('');
  });

  it('keeps what happens to others to itself', () => {
    expect(say({ ...event({ type: 'died', cause: 'hunger' }), contestantId: 7 })).toBe('');
  });

  it('explains eating, an empty bag and locked doors', () => {
    expect(tell(game(), { type: 'eat' })).toBe('You eat some bread.');
    expect(tell(game({ items: [] }), { type: 'eat' })).toBe('You have nothing to eat.');
    expect(tell(game(), { type: 'enter' })).toBe('The doors are locked.');
    expect(tell(game({ departsAt: HOUR }), { type: 'rest' })).toMatch(/still inside/);
  });

  it('warns once when collapse is getting close, and again when it is imminent', () => {
    let state = game({ fatigue: (CONFIG.sleep.exhaustedAfterHours - 9) * HOUR });
    const warnings: string[] = [];
    for (let hours = 0; hours < 9; hours++) {
      const result = step(state, { type: 'scan' });
      if (!result.ok) throw new Error(result.reason);
      const text = describeStep(state, result.state, result.events, NO_VISITS);
      if (/eyes|stand|collapse/.test(text)) warnings.push(text);
      if (/collapse/.test(text)) break;
      state = result.state;
    }
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toMatch(/need to sleep soon/);
    expect(warnings[1]).toMatch(/barely stand/);
    expect(warnings[2]).not.toMatch(/eyes|barely/);
  });

  it('explains a collapse, and warns once when starvation begins', () => {
    const tired = game({ fatigue: (CONFIG.sleep.exhaustedAfterHours - 0.5) * HOUR });
    expect(tell(tired, { type: 'scan' })).toMatch(/collapse from exhaustion\. You wake/);
    expect(tell(game({ nourishedUntil: HOUR / 2 }), { type: 'rest' })).toMatch(/You are starving/);
    expect(tell(game({ nourishedUntil: -HOUR }), { type: 'rest' })).not.toMatch(/You are starving/);
  });

  it('has its own words for every reason to refuse the player', () => {
    const reasons: RejectionReason[] = ['blocked', 'locked', 'no-food', 'inside', 'dead', 'run-over', 'in-location', 'not-in-location', 'out-of-reach'];
    expect(new Set(reasons.map(describeRejection)).size).toBe(reasons.length);
  });

  it('gives directions', () => {
    const from = { x: 10, y: 10 };
    expect(bearing(from, from)).toBe('right here');
    expect(bearing(from, { x: 10, y: 4 })).toBe('to the north');
    expect(bearing(from, { x: 13, y: 12 })).toBe('to the south-east');
    expect(bearing(from, { x: 2, y: 11 })).toBe('to the west');
  });

  it('lists what is carried, counting items of the same type', () => {
    const bread = { kind: 'food', type: 'bread', owner: 0 } as const;
    const gun = { kind: 'weapon', type: 'gun', owner: 0 } as const;
    expect(listItems([bread, gun, bread])).toEqual(['Bread x2', 'Gun']);
  });
});
