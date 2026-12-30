import { describe, expect, it } from 'vitest';
import {
  createGame,
  type Contestant,
  type ContestantEvent,
  type GameState,
  type Item,
  type ItemType,
} from '../../src/sim/index.ts';
import { writeStep, type EncounterMenu } from '../../src/ui/encounterMenu.ts';
import { describeStep } from '../../src/ui/messages.ts';
import { writeEnding } from '../../src/ui/story.ts';
import { wasClubbed } from '../../src/ui/shots.ts';
import { wrapText } from '../../src/ui/glyphs.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const made = createGame(3, { contestants: 2 });
const base: GameState = { ...made, contestants: made.contestants.map((one) => ({ ...one, isKiller: false })) as unknown as GameState['contestants'] };
const you = base.playerId;
const otherId = base.contestants.find(({ id }) => id !== you)?.id as number;

/** A fight in which the other one holds `weapon` with this many shots left after the step. */
function armed(weapon: ItemType, shots: number, player: Partial<Contestant> = {}): GameState {
  const item = { kind: 'weapon', type: weapon, shots, owner: null } as Item;
  return {
    ...base,
    contestants: base.contestants.map((one) => (one.id === otherId ? { ...one, items: [item] } : { ...one, ...player })),
    encounter: { other: otherId, stage: 'fight', isWatched: false, cameToTalk: false, asked: [], fight: null },
  };
}

const event = (what: object): ContestantEvent => ({ contestantId: you, otherId, ...what }) as unknown as ContestantEvent;
const blow = (weapon: ItemType, changes: object = {}) =>
  event({ type: 'struck', by: 'them', weapon, result: 'heavy', damage: 60, isEmpty: false, ...changes });
const missed = { result: 'missed', damage: 0 };

function pagesOf(state: GameState, ...events: ContestantEvent[]) {
  const { screens } = writeStep(state, { type: 'attack' }, state, events, NO_VISITS);
  return (screens[0] as EncounterMenu).pages;
}
const textOf = (state: GameState, ...events: ContestantEvent[]): string =>
  pagesOf(state, ...events).flatMap(({ lines }) => lines.map(({ text }) => text)).join(' ');

/** Every wording of it: the other one's id and the round decide which. */
const wordings = (weapon: ItemType, changes: object, shots = 3): string[] =>
  [0, 1, 2, 3, 4, 5].map((round) => {
    const state = armed(weapon, shots);
    const fight = { between: [otherId, you], turns: round * 2, inHand: [weapon, null], hasPleaded: [false, false], isSurprise: false, offer: null };
    return textOf({ ...state, encounter: { ...state.encounter, fight } } as unknown as GameState, blow(weapon, changes));
  });

describe('shots at the player', () => {
  it('read as shots, with the gun, the damage and what is left', () => {
    for (const text of wordings('pistol', {})) {
      expect(text).toMatch(/(shoots you with|shot from .*s pistol|fires the pistol)/);
      expect(text).toMatch(/: 60 health lost\. You have \d+ health left\./);
      expect(text).not.toMatch(/blow|hits you hard/);
    }
    for (const text of wordings('automatic', { hits: 2 })) {
      expect(text).toMatch(/(BRRAK|burst).*automatic.*60 health lost\. 2 bullets hit\./);
    }
    for (const text of wordings('crossbow', {})) {
      expect(text).toMatch(/bolt.*crossbow|crossbow.*bolt/);
      expect(text).not.toMatch(/BANG|fires|blow/);
    }
    expect(new Set(wordings('pistol', {})).size).toBe(3);
    expect(textOf(armed('pistol', 3), blow('pistol', { isCritical: true }))).toMatch(/A critical hit!/);
  });

  it('read as shots when they miss, and not the same way every time', () => {
    for (const text of wordings('pistol', missed)) expect(text).toMatch(/pistol.*(misses|wide|Missed)/);
    for (const text of wordings('automatic', { ...missed, hits: 0 })) expect(text).toMatch(/(BRRAK|Bullets).*(Every bullet misses|None hits)/);
    for (const text of wordings('crossbow', missed)) expect(text).toMatch(/bolt/);
    expect(new Set(wordings('pistol', missed)).size).toBe(3);
    expect(new Set(wordings('knife', missed)).size).toBe(2);
    expect(textOf(armed('pistol', 0), blow('pistol', { ...missed, isEmpty: true }))).toMatch(/last shot\.$/);
  });

  it('are not what an empty gun used as a club is', () => {
    expect(textOf(armed('pistol', 0), blow('pistol'))).toMatch(/hits you hard with the empty pistol: 60 health lost\.$/);
    expect(textOf(armed('crossbow', 0), blow('crossbow', missed))).toMatch(/with the empty crossbow/);
    expect(pagesOf(armed('pistol', 0), blow('pistol'))[0]?.headline).toBeFalsy();
  });

  it('are told from a club by the last shot, if both came in one step', () => {
    const text = textOf(armed('pistol', 0), blow('pistol'), blow('pistol', { isEmpty: true }), blow('pistol'));
    expect(text.match(/empty pistol/g)).toHaveLength(1);
    expect(text.match(/last shot/g)).toHaveLength(1);
  });

  it('are at the top of the screen', () => {
    expect(pagesOf(armed('pistol', 3), blow('pistol'))[0]?.headline).toBe('You are shot!');
    expect(pagesOf(armed('pistol', 3), blow('pistol', missed))[0]?.headline).toBe('Gunshot!');
    expect(pagesOf(armed('crossbow', 3), blow('crossbow'))[0]?.headline).toBe('A bolt hits you!');
  });

  it('are announced as such when nobody saw them coming', () => {
    const start = event({ type: 'fight-started', by: 'them', isSurprise: true });
    const pages = pagesOf(armed('pistol', 3), start, blow('pistol', { isCritical: true }));
    const [first, second] = pages.map(({ lines }) => lines.map(({ text }) => text).join(' '));
    expect(first).toMatch(/opens fire on you before you see it coming!/);
    expect(second).toMatch(/^BANG! /);
    expect(pages[1]).toMatchObject({ headline: 'You are shot!', isCritical: true });
    expect(textOf(armed('crossbow', 3), start, blow('crossbow'))).toMatch(/shoots at you before/);
    expect(textOf(armed('pistol', 0), start, blow('pistol'))).toMatch(/attacks you before/);
  });

  it('fit the lines of a page', () => {
    for (const weapon of ['pistol', 'automatic', 'crossbow'] as const) {
      const long = wordings(weapon, { isCritical: true, isEmpty: true, ...(weapon === 'automatic' && { hits: 3 }) }, 0);
      for (const text of long) expect(wrapText(text, TEXT_WIDTH).length).toBeLessThanOrEqual(4);
    }
  });
});

describe('being shot dead', () => {
  const dead = (weapon: ItemType, shots: number) =>
    armed(weapon, shots, { health: 0, death: { cause: 'killed', time: 0, by: otherId, weapon } });
  const died = (weapon: ItemType) => event({ type: 'died', cause: 'killed', by: otherId, weapon });
  const message = (weapon: ItemType, shots: number) => {
    const state = dead(weapon, shots);
    return describeStep(state, state, [blow(weapon), died(weapon)], NO_VISITS);
  };
  const ending = (weapon: ItemType, shots: number) => {
    const state = { ...dead(weapon, shots), outcome: 'died' } as GameState;
    return writeEnding(state, wasClubbed(state, [blow(weapon), died(weapon)]))?.text;
  };

  it('is said on dying and at the end', () => {
    expect(message('pistol', 2)).toBe('You have been shot dead.');
    expect(message('crossbow', 2)).toBe('A bolt has killed you. You are dead.');
    expect(message('knife', 2)).toBe('You are dead.');
    expect(ending('pistol', 2)).toMatch(/ shot you with a pistol\./);
    expect(ending('crossbow', 2)).toMatch(/ shot you with a crossbow\./);
    expect(ending('knife', 0)).toMatch(/ killed you with a knife\./);
  });

  it('is not said of an empty gun used as a club', () => {
    expect(message('pistol', 0)).toBe('You are dead.');
    expect(ending('pistol', 0)).toMatch(/ killed you with a pistol\./);
  });
});
