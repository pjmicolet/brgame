import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  previewSleep,
  step,
  type Action,
  type Contestant,
  type ContestantEvent,
  type GameState,
  type RejectionReason,
} from '../../src/sim/index.ts';
import { bearing, describeRejection, describeStep } from '../../src/ui/messages.ts';
import { describeSighting } from '../../src/ui/sighting.ts';
import { listItems } from '../../src/ui/text.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';
import { describeCutShort, describeSleepAhead } from '../../src/ui/sleepText.ts';
import { textWidth } from '../../src/ui/glyphs.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { describeWaste, wasteOf } from '../../src/ui/waste.ts';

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

/** A step there or back again: it takes a few minutes, and tires. */
const walk = (state: GameState): Action =>
  (['north', 'south', 'east', 'west'] as const)
    .map((direction) => ({ type: 'move', direction }) as const)
    .find((action) => step(state, action).ok) as Action;

const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' } as const;

const event = (what: object): ContestantEvent =>
  ({ contestantId: 0, ...what }) as unknown as ContestantEvent;
const say = (...events: ContestantEvent[]) => describeStep(game(), game(), events, NO_VISITS);

describe('messages', () => {
  it('tells how many collars went off as the run ended', () => {
    const end = (outcome: 'sole-survivor' | 'time-up', dead: number, before = 0) => {
      const base = game({}, { time: 100 * HOUR, outcome });
      const player = base.contestants[base.playerId] as Contestant;
      const death = { cause: 'detonation' as const, time: base.time - before };
      const others = Array.from({ length: dead }, (_, i) => ({ ...player, id: i + 1, health: 0, death }));
      const after = { ...base, contestants: [player, ...others] };
      return describeStep(base, after, [{ type: 'ended', outcome }], NO_VISITS);
    };
    expect(end('sole-survivor', 13)).toBe(
      'Time is up. Screams and explosions all around you, then silence. 13 people died at once. You are the only one left.',
    );
    expect(end('time-up', 13)).toContain('13 people died at once.');
    expect(end('time-up', 13)).not.toMatch(/only one/);
    expect(end('time-up', 1)).toContain('1 person died');
    expect(end('sole-survivor', 0)).toBe('You are the last one left alive.');
    expect(end('sole-survivor', 3, 1)).toBe('You are the last one left alive.');
    expect(end('time-up', 0)).toBe('The last day is over, and you are alive.');
  });

  it('tells a row of fruitless searches as one, and then what stopped it', () => {
    const look = (changes: object = {}) =>
      event({ type: 'inspected', thing: 1, thingKind: 'bush', found: [], wasOpened: false, discovered: [], pickedClean: false, ...changes });
    const many = 'You search 3 spots and find nothing you can use.';
    expect(say(look(), look(), look())).toBe(many);
    const berries = say(look({ found: [{ kind: 'food', type: 'bread', owner: null }] }));
    expect(say(look(), look(), look(), look({ found: [{ kind: 'food', type: 'bread', owner: null }] }))).toBe(`${many} ${berries}`);
    const clean = say(look({ pickedClean: true }));
    expect(say(look(), look(), look(), look({ pickedClean: true }))).toBe(`${many} ${clean}`);
    expect(say(look(), look(), look(), event({ type: 'heard-shots', direction: 'north', isNear: false }))).toBe(
      `${many} You hear shots far off, to the north.`,
    );
    expect(say(look(), look({ found: [{ kind: 'food', type: 'bread', owner: null }] }))).toBe(`${say(look())} ${berries}`);
  });

  it('has words for everything that can happen to the player', () => {
    const search = { type: 'inspected', thing: 1, thingKind: 'drawers', found: [], wasOpened: false, discovered: [], pickedClean: false };
    expect(say(event(search))).toBe('You pull out the drawers. You find nothing you can use.');
    expect(say(event({ ...search, thingKind: 'bush', pickedClean: true }))).toMatch(/picked clean/);
    const axe = { kind: 'weapon', type: 'axe', owner: null };
    expect(say(event({ ...search, found: [axe] }))).toBe('You pull out the drawers. You find an axe.');
    const hoard = [
      { kind: 'weapon', type: 'pistol', owner: null },
      { kind: 'weapon', type: 'crossbow', owner: null, shots: 4 },
      { kind: 'ammunition', type: 'ammunition', owner: null, rounds: 5 },
    ];
    expect(say(event({ ...search, thingKind: 'crate', found: hoard }))).toBe(
      'You force the lid off the crate. You find a pistol, a crossbow with 4 shots and 5 rounds of ammunition.',
    );
    expect(say(event({ ...search, wasOpened: true }))).toMatch(/Someone else got to it first/);
    expect(say(event({ type: 'scanned', discovered: [] }))).toMatch(/nothing new/);
    const hospital = game().sites.find(({ kind }) => kind === 'hospital')?.id;
    expect(say(event({ type: 'learned-of-place', site: hospital, how: 'saw' }))).toMatch(/^You see the hospital .* on your map now\.$/);
    expect(say(event({ type: 'learned-of-place', site: hospital, how: 'radar' }))).toMatch(/^The radar shows the hospital /);
    const harbour = game().sites.find(({ kind }) => kind === 'harbour')?.id;
    expect(say(event({ type: 'saw-soldiers-hold', site: harbour }))).toMatch(/^Soldiers with rifles hold the harbour to the [a-z-]+\.$/);
    expect(say(event({ type: 'departed' }))).toMatch(/sent out/);
    expect(say(event({ type: 'woken', cause: 'zone-announced', healed: 0, blockedBy: 'full-health', endsStarving: false }))).toMatch(/danger zone/);
    expect(say(event({ type: 'died', cause: 'hunger' }))).toMatch(/starved/);
    expect(say(event({ type: 'something-new' }))).toBe('');
  });

  it('keeps what happens to others to itself', () => {
    expect(say({ ...event({ type: 'died', cause: 'hunger' }), contestantId: 7 })).toBe('');
  });

  it('explains eating, an empty bag and locked doors', () => {
    expect(tell(game({ nourishedUntil: HOUR }), { type: 'eat' })).toBe('You eat some bread.');
    expect(tell(game({ items: [] }), { type: 'eat' })).toBe('You have nothing to eat.');
    expect(tell(game(), { type: 'enter' })).toBe('The doors are locked.');
    expect(tell(game({ departsAt: HOUR }), { type: 'rest' })).toMatch(/still inside/);
  });

  it('warns once when collapse is getting close, and again when it is imminent', () => {
    let state = game({ fatigue: (CONFIG.sleep.exhaustedAfterHours - 9) * HOUR });
    const warnings: string[] = [];
    let back: Action | null = null;
    for (let steps = 0; steps < 9 * 8; steps++) {
      const action: Action = back ?? walk(state);
      if (action.type === 'move') back = back ? null : { type: 'move', direction: OPPOSITE[action.direction] };
      const result = step(state, action);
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
    const move = walk(game());
    const tired = game({ fatigue: (CONFIG.sleep.exhaustedAfterHours - 0.1) * HOUR });
    expect(tell(tired, move)).toMatch(/collapse from exhaustion\. You wake/);
    expect(tell(game({ nourishedUntil: HOUR / 20 }), move)).toMatch(/You are starving/);
    expect(tell(game({ nourishedUntil: -HOUR }), move)).not.toMatch(/You are starving/);
  });

  it('says what a rest, a meal or a sleep did, or why it did nothing', () => {
    const rest = { type: 'rest' } as const;
    expect(tell(game({ health: 50, maxHealth: 100 }), rest)).toBe('You rest and get 5 health back. You have 55 of 100.');
    expect(tell(game({ health: 98, maxHealth: 100 }), rest)).toBe('You rest and get 2 health back. You are at full health.');
    expect(tell(game(), rest)).toBe('You rest, but you were at full health already.');
    const starving = { health: 50, maxHealth: 100, nourishedUntil: HOUR / 2 };
    expect(tell(game(starving), rest)).toMatch(/^You rest, but you are starving and recover nothing\. Eat something soon\.$/);
    expect(tell(game({ ...starving, items: [] }), rest)).toMatch(/recover nothing\. Find something to eat\.$/);
    expect(tell(game(), { type: 'eat' })).toMatch(/but you were not hungry/);
    expect(tell(game({ nourishedUntil: HOUR }), { type: 'eat' })).not.toMatch(/not hungry/);
    expect(tell(game({ fatigue: 0 }), { type: 'sleep', hours: 1 })).toMatch(/not tired to begin with/);
    expect(tell(game({ fatigue: 9 * HOUR }), { type: 'sleep', hours: 1 })).not.toMatch(/not tired/);
  });

  it('says what a sleep did for their health, without contradicting the health bar', () => {
    const sleep = (hours: number) => ({ type: 'sleep', hours }) as const;
    const hurt = { health: 50, maxHealth: 100, fatigue: 9 * HOUR };
    expect(tell(game({ ...hurt, health: 90 }), sleep(1))).toMatch(/^You wake\. It is \d+:\d+\. You get 5 health back\. You have 95 of 100\.$/);
    expect(tell(game({ ...hurt, health: 80 }), sleep(8))).toMatch(/You get 20 health back\. You are at full health\.$/);
    expect(tell(game({ fatigue: 9 * HOUR }), sleep(1))).toMatch(/You were at full health already\.$/);
    expect(tell(game({ fatigue: 9 * HOUR, nourishedUntil: 2 * HOUR }), sleep(8))).toMatch(/hunger costs you \d/);
    for (const nourishedUntil of [-HOUR, HOUR / 100, 2 * HOUR, 5 * HOUR]) {
      const before = game({ ...hurt, nourishedUntil });
      const result = step(before, sleep(8));
      if (!result.ok) throw new Error(result.reason);
      const { health } = result.state.contestants[0] as Contestant;
      const text = describeStep(before, result.state, result.events, NO_VISITS);
      const back = Number(/get (\d+) health back/.exec(text)?.[1] ?? 0);
      const cost = Number(/hunger costs you (\d+)/i.exec(text)?.[1] ?? 0);
      expect(cost, text).toBeGreaterThan(0);
      expect(50 + back - cost, text).toBe(health);
      if (back > 0) expect(text).toContain(`You have ${health} of 100.`);
      expect(text.match(/You are starving/g), text).toHaveLength(1);
      expect(back > 0).toBe(nourishedUntil > HOUR);
    }
    const dead = tell(game({ ...hurt, health: 2, nourishedUntil: 0 }), sleep(8));
    expect(dead).toMatch(/starved/);
    expect(dead).not.toMatch(/You wake/);
  });

  it('says the same when the announcement wakes them, or someone cuts their sleep short', () => {
    const [before, after] = [game({ health: 50, maxHealth: 100 }), game({ health: 58, maxHealth: 100 })];
    const effect = { healed: 10, blockedBy: null, endsStarving: true };
    expect(describeStep(before, after, [event({ type: 'woken', cause: 'zone-announced', ...effect })], NO_VISITS)).toMatch(/next dawn\. You get 10 health back, but hunger costs you 2\. You have 58 of 100\./);
    const cut = { contestantId: 0, type: 'interrupted', action: 'sleep' } as const;
    const blow = event({ type: 'struck', by: 'them', weapon: null, result: 'solid', damage: 15 });
    const struck = game({ health: 43, maxHealth: 100 });
    expect(describeCutShort({ ...cut, healed: 10 }, before, struck, [blow])).toBe('You got 8 health back.');
    expect(describeCutShort({ ...cut, healed: 8 }, before, struck, [blow])).toBe('You got 8 health back.');
    expect(describeCutShort({ ...cut, healed: 0, blockedBy: 'starving' }, before, before, [])).toBe('Too hungry to heal.');
    expect(describeCutShort({ ...cut, healed: 0, blockedBy: 'starving' }, after, before, [])).toBe('Hunger cost you 8 health.');
    expect(describeCutShort({ ...cut, healed: 8 }, after, after, [])).toBe('Hunger undid the healing.');
    expect(describeCutShort({ ...cut, healed: 0, blockedBy: 'full-health' }, game(), game(), [])).toBe('You were at full health.');
    expect(describeCutShort({ ...cut, healed: 0, blockedBy: 'too-short' }, before, before, [])).toBe('Too short to heal you.');
    expect(describeCutShort({ ...cut, action: 'scan', healed: 0 }, before, before, [])).toBe('');
  });

  it('says what to expect of a sleep, and warns of hunger', () => {
    const ahead = (changes: Partial<Contestant>, hours = 8) => describeSleepAhead(previewSleep(game(changes).contestants[0] as Contestant, 0, hours));
    const hurt = { health: 50, maxHealth: 100 };
    const tones = (changes: Partial<Contestant>) => ahead(changes).map(({ tone }) => tone);
    expect(ahead({ ...hurt, nourishedUntil: 24 * HOUR })).toEqual([{ text: 'It could give you 40 health back', tone: 'plain' }]);
    expect(ahead({})).toEqual([{ text: 'You are at full health already', tone: 'plain' }]);
    expect(tones({ ...hurt, nourishedUntil: 4 * HOUR })).toEqual(['plain', 'warning', 'warning']);
    expect(tones({ nourishedUntil: 4 * HOUR })).toEqual(['plain', 'warning', 'warning']);
    expect(tones({ ...hurt, nourishedUntil: 0 })).toEqual(['warning', 'warning']);
    expect(ahead({ ...hurt, health: 2, nourishedUntil: HOUR })[0]?.text).toBe('You would starve to death');
    expect(tones({ ...hurt, health: 2, nourishedUntil: HOUR })).toEqual(['alarm', 'alarm']);
    for (const nourishedUntil of [0, HOUR]) {
      const state = game({ health: 2, maxHealth: 100, nourishedUntil });
      const lines = describeWaste('starving-asleep', state.contestants[0] as Contestant, state);
      expect(lines.join(' ')).toMatch(/will not heal you.* costs you health\. You have 2 of 100/);
      expect(lines.join(' ')).not.toMatch(/kill|death|die/);
      const deadly = describeWaste('starve-to-death', state.contestants[0] as Contestant, state);
      expect(deadly.join(' ')).toMatch(/^You would starve to death before you wake\. You have 2 of 100/);
      for (const text of deadly) expect(textWidth(text)).toBeLessThanOrEqual(TEXT_WIDTH - 24);
      expect(lines[0]).toBe(nourishedUntil > 0 ? 'You will be starving in your sleep.' : 'You are starving.');
      for (const text of [...lines, ...ahead({ ...hurt, nourishedUntil }).map((one) => one.text)]) expect(textWidth(text)).toBeLessThanOrEqual(TEXT_WIDTH - 24);
    }
  });

  it('asks before an action that would do nothing, and only then', () => {
    const waste = (changes: Partial<Contestant>, action: Action) => {
      const state = game(changes);
      return wasteOf(state, state.contestants[state.playerId] as Contestant, action);
    };
    const hurt = { health: 50, maxHealth: 100 };
    expect(waste({}, { type: 'rest' })).toBe('full-health');
    expect(waste({ ...hurt, nourishedUntil: 0 }, { type: 'rest' })).toBe('starving');
    expect(waste(hurt, { type: 'rest' })).toBeNull();
    expect(waste({}, { type: 'eat' })).toBe('full');
    expect(waste({ items: [] }, { type: 'eat' })).toBeNull();
    expect(waste({ nourishedUntil: 12 * HOUR }, { type: 'eat' })).toBeNull();
    expect(waste({ fatigue: 0 }, { type: 'sleep', hours: 8 })).toBe('not-tired');
    expect(waste({ ...hurt, fatigue: 0 }, { type: 'sleep', hours: 8 })).toBeNull();
    // Hunger sets in halfway: a warning where the hours are chosen is enough.
    expect(waste({ ...hurt, nourishedUntil: 4 * HOUR }, { type: 'sleep', hours: 8 })).toBeNull();
    for (const fatigue of [0, 9 * HOUR]) {
      expect(waste({ ...hurt, fatigue, nourishedUntil: 0 }, { type: 'sleep', hours: 1 })).toBe('starving-asleep');
      // Not starving yet, but dead before they would wake.
      expect(waste({ ...hurt, fatigue, health: 2, nourishedUntil: HOUR }, { type: 'sleep', hours: 8 })).toBe('starve-to-death');
    }
    expect(waste({ fatigue: HOUR }, { type: 'sleep', hours: 8 })).toBeNull();
    expect(waste({}, { type: 'scan' })).toBeNull();
  });

  it('tells where someone was seen, and nothing else about them', () => {
    const base = createGame(3, { contestants: 2 });
    const see = (dx: number, dy: number, isTheirMove = false) => {
      const me = base.contestants[base.playerId] as Contestant;
      const position = { x: me.position.x + dx, y: me.position.y + dy };
      const contestants = base.contestants.map((one) => (one.id === base.playerId ? one : { ...one, position }));
      const otherId = contestants.find(({ id }) => id !== base.playerId)?.id as number;
      const at = isTheirMove ? { x: me.position.x, y: me.position.y - 1 } : me.position;
      const contact = { type: 'contact', contestantId: base.playerId, otherId, position: at } as const;
      return describeSighting({ ...base, contestants }, contact).join(' ');
    };
    expect(see(0, -1)).toBe('You see someone to the north. They are not far off.');
    expect(see(1, 1)).toMatch(/^You see someone to the south-east\./);
    expect(see(0, 0)).toBe('You see someone. They are very close.');
    expect(see(9, 0)).toBe('You saw someone close by. You have lost sight of them.');
    expect(see(9, 0, true)).toBe('You saw someone to the north. You have lost sight of them.');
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
    const pistol = { kind: 'weapon', type: 'pistol', owner: 0 } as const;
    expect(listItems([bread, pistol, bread])).toEqual(['Bread x2', 'Pistol']);
  });
});

describe('walking over something hidden', () => {
  const at = (x: number) => ({ x, y: 1 });
  const moved = (to: number, onHiddenCache?: true) => say(event({ type: 'moved', from: at(1), to: at(to), ...(onHiddenCache && { onHiddenCache }) }));

  it('suggests a search, also while crossing into another area', () => {
    expect(moved(2)).toBe('');
    expect(moved(2, true)).toBe('The branches here have been moved.');
    expect(moved(game().map.width - 1, true)).toMatch(/^You cross into .+\. The branches here have been moved\.$/);
  });
});
