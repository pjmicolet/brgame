import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  simulateGame,
  type Contestant,
  type DeathCause,
  type GameState,
  type Outcome,
} from '../../src/sim/index.ts';
import { PAGE_LINES, writeAnnouncement, type Dawn } from '../../src/ui/announcement.ts';
import { hasGlyph, textWidth } from '../../src/ui/glyphs.ts';
import { describeSurvival, writeEnding, writeOpening } from '../../src/ui/story.ts';
import { wrapText } from '../../src/ui/glyphs.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';

const WIDTH = 224;
const game = createGame(3);
const dawnOf = (changes: Partial<Dawn> = {}): Dawn => ({
  type: 'dawn',
  day: 3,
  active: [],
  announced: [{ x: 1, y: 2 }, { x: 7, y: 0 }],
  dead: [4, 9, 12],
  remaining: 40,
  ...changes,
});
const read = (dawn: Dawn, state: GameState = game) =>
  writeAnnouncement(state, dawn, WIDTH)
    .flat()
    .flatMap(({ text, beside }) => (beside ? [text, beside] : [text]))
    .join(' ');
const fullName = (id: number) => {
  const { given, family } = (game.contestants[id] as Contestant).name;
  return `${given} ${family}`;
};

const ended = (outcome: Outcome, cause: DeathCause | null = null): GameState => {
  const time = 50 * CONFIG.time.ticksPerHour;
  const death = cause && { cause, time };
  return {
    ...game,
    time,
    outcome,
    contestants: game.contestants.map((c) =>
      c.id === game.playerId ? { ...c, death, health: death ? 0 : c.health } : c,
    ),
  };
};

describe('the dawn announcement', () => {
  it('gives the day, the dead, how many remain and the coming danger zones', () => {
    const text = read(dawnOf());
    expect(text).toContain('day 3 of 7');
    expect(text).toContain('Deaths recorded on day 2');
    for (const id of [4, 9, 12]) expect(text).toContain(fullName(id));
    expect(text).toContain('Remaining at the end of day 2: 40.');
    expect(text).toContain('B3 H1');
    expect(read(dawnOf({ dead: [] }))).toContain('No deaths were recorded on day 2.');
    expect(read(dawnOf({ day: 7, announced: [] }))).toContain('This is the last day.');
  });

  it('never says how or by whom anyone died', () => {
    const killedBy = (cause: DeathCause): GameState => ({
      ...game,
      contestants: game.contestants.map((c) => ({ ...c, death: { cause, time: 1 }, health: 0 })),
    });
    expect(read(dawnOf(), killedBy('hunger'))).toBe(read(dawnOf(), killedBy('kill-zone')));
  });

  it('fits however many there are to name', () => {
    const land = Array.from({ length: 64 }, (_, i) => ({ x: i % 8, y: i >> 3 }));
    for (let count = 0; count < 50; count++) {
      const dead = Array.from({ length: count }, (_, i) => i + 1).filter((id) => id < 50);
      const pages = writeAnnouncement(game, dawnOf({ dead, announced: land }), WIDTH);
      for (const page of pages) {
        expect(page.length).toBeLessThanOrEqual(PAGE_LINES);
        expect(page[0]?.text).not.toBe('');
        for (const { text } of page) expect(textWidth(text)).toBeLessThanOrEqual(WIDTH);
      }
      const names = pages.flat().flatMap((l) => (l.tone === 'name' ? [l.text, l.beside] : []));
      expect(names.filter(Boolean)).toHaveLength(dead.length);
    }
  });

  it('can write every name', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (const { name } of createGame(seed).contestants) {
        for (const letter of `${name.given} ${name.family}`) {
          expect(letter === ' ' || hasGlyph(letter), letter).toBe(true);
        }
      }
    }
  });
});

describe('the opening', () => {
  it('gives the rules, and says nothing of a way out', () => {
    const text = writeOpening(game).map((page) => page.text).join(' ');
    expect(text).toMatch(/49 others/);
    expect(text).toMatch(/7 days/);
    expect(text).toMatch(/danger zones/);
    expect(text).not.toMatch(/escape|boat|disarm/i);
    expect(writeOpening(createGame(1, { contestants: 1 }))[0]?.text).not.toMatch(/other/);
  });
});

describe('the end', () => {
  it('has its own words for every way it can come', () => {
    const endings = [
      ended('died', 'kill-zone'),
      ended('died', 'hunger'),
      ended('died', 'detonation'),
      ended('sole-survivor'),
      ended('time-up'),
    ].map((state) => writeEnding(state));
    expect(new Set(endings.map((ending) => ending?.text)).size).toBe(5);
    expect(endings[0]).toMatchObject({ title: 'You are dead', survived: '2 days and 2 hours' });
    expect(endings[3]?.title).toBe('The last one alive');
    expect(endings.at(-1)?.text).not.toMatch(/escape|collar/i);
    expect(writeEnding(game)).toBeNull();
  });

  describe('as the collars go off', () => {
    /** So many others died of their collars, this long before the end. */
    const afterCollars = (outcome: Outcome, dead: number, before = 0): GameState => {
      const state = ended(outcome);
      const death = { cause: 'detonation' as const, time: state.time - before };
      return {
        ...state,
        contestants: state.contestants.map((c) =>
          c.id !== state.playerId && c.id <= dead ? { ...c, death, health: 0 } : c,
        ),
      };
    };
    const textOf = (state: GameState) => writeEnding(state)?.text ?? '';

    it('tells how many died at once, and reads out no name', () => {
      const text = textOf(afterCollars('sole-survivor', 13));
      expect(text).toContain('13 people');
      expect(text).toContain('Nobody else is left');
      expect(text).not.toMatch(/loudspeakers/i);
      expect(textOf(afterCollars('sole-survivor', 1))).toContain('1 person.');
    });

    it('does not call the player the only one while others live', () => {
      const text = textOf(afterCollars('time-up', 13));
      expect(text).toContain('13 people');
      expect(text).not.toMatch(/nobody|only/i);
    });

    it('does not count a collar that went off before', () => {
      for (const outcome of ['sole-survivor', 'time-up'] as const) {
        expect(textOf(afterCollars(outcome, 3, 1))).toBe(textOf(ended(outcome)));
      }
    });

    it('fits in three lines', () => {
      for (const outcome of ['sole-survivor', 'time-up'] as const) {
        expect(wrapText(textOf(afterCollars(outcome, 48)), TEXT_WIDTH).length).toBeLessThanOrEqual(3);
      }
    });
  });

  it('names those who came along in the boat', () => {
    const alone = { ...ended('escaped'), aboard: [] };
    const together = { ...alone, groups: [{ members: [0, 7, 8], leader: 0 }], acquaintances: [7, 8].map((id) => ({ id, isNamed: true })), aboard: [7] };
    const [came, stayed] = [7, 8].map((id) => game.contestants[id]?.name.given as string);
    expect(writeEnding(alone)).toMatchObject({ title: 'You got away', text: expect.stringContaining('alone') });
    expect(writeEnding(together)?.text).toContain(came);
    expect(writeEnding(together)?.text).not.toContain(stayed);
  });

  it('tells a death at sea from the last day running out', () => {
    expect(writeEnding({ ...ended('died', 'detonation'), aboard: [] })?.text).toMatch(/out at sea/i);
    expect(writeEnding(ended('died', 'detonation'))?.text).not.toMatch(/sea/i);
  });

  it('counts the time from the first dawn', () => {
    const hour = CONFIG.time.ticksPerHour;
    expect(describeSurvival(hour - 1)).toBe('less than an hour');
    expect(describeSurvival(25 * hour)).toBe('1 day and 1 hour');
    expect(describeSurvival(7 * 24 * hour)).toBe('7 days');
    expect(writeEnding(simulateGame(5))).not.toBeNull();
  });
});
