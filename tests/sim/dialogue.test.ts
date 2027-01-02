import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/index.ts';
import { linesThatApply } from '../../src/sim/conversation.ts';
import { checkText, checkTree, LIMITS } from '../../src/sim/dialogue/check.ts';
import { COMPANION } from '../../src/sim/dialogue/companion.ts';
import { GOAL_TEXTS } from '../../src/sim/dialogue/goals.ts';
import { THREATENING_WORDS } from '../../src/sim/dialogue/demands.ts';
import { THREAT_ANSWERS } from '../../src/sim/dialogue/threats.ts';
import { CLEAR_HINTS, HAPPENINGS, INTRODUCTIONS, NO_HINT, PRESENTATIONS, unwillingFor, VAGUE_HINTS, WILL_NOT_TALK } from '../../src/sim/dialogue/remarks.ts';
import { ACCUSATIONS, AGAIN, HUNTER } from '../../src/sim/dialogue/hunter.ts';
import { HUNTER_AGAIN } from '../../src/sim/dialogue/hunter-again.ts';
import { ADMISSIONS, CALLS_OUT, TAKES_ASIDE, WARNINGS } from '../../src/sim/dialogue/warnings.ts';
import { STRANGER } from '../../src/sim/dialogue/stranger.ts';
import type { Facts, Manner, Node, Says, Tree, VariedSays } from '../../src/sim/dialogue/types.ts';
import { applies, bestFit } from '../../src/sim/facts.ts';
import { createRng, nextInt } from '../../src/sim/rng.ts';

const TREES = { stranger: STRANGER, companion: COMPANION, hunter: HUNTER, 'hunter-again': HUNTER_AGAIN };

/** Every value that a condition can ask for. */
const VALUES: { readonly [K in keyof Facts]: readonly Facts[K][] } = {
  empathy: ['low', 'middle', 'high'],
  aggression: ['low', 'middle', 'high'],
  determinism: ['low', 'middle', 'high'],
  temptation: ['low', 'middle', 'high'],
  honesty: ['low', 'middle', 'high'],
  manner: ['frightened', 'friendly', 'hard', 'grieving', 'plain'],
  value: ['family', 'fairness', 'own-life'],
  refusesToKill: [true, false],
  goal: ['survive', 'leave', 'find', 'kill', 'recover', 'company', 'stop-killing', 'none'],
  goalWhy: ['home', 'answers', 'itself', 'none'],
  outlook: ['steady', 'seek-company', 'give-up', 'take-risks'],
  likes: ['low', 'middle', 'high'],
  trusts: ['low', 'middle', 'high'],
  fears: ['low', 'middle', 'high'],
  health: ['unhurt', 'hurt', 'badly-hurt', 'barely-standing'],
  hungry: [true, false],
  killed: [true, false],
  company: [true, false],
  seeking: [true, false],
  guarding: [true, false],
  lost: [true, false],
  day: [1, 2, 3, 4, 5, 6, 7],
  night: [true, false],
  met: [true, false],
  last: ['none', 'joins', 'not-yet', 'refuses', 'leaves', 'attacks', 'peace', 'gives-up', 'parted', 'stays', 'parts'],
  watched: [true, false],
  cameToTalk: [true, false],
  said: [''],
  name: ['unknown', 'told', 'refused'],
  news: ['none', 'refused', 'killer', 'attacker', 'person', 'hunter', 'searched-building', 'hidden-place', 'nothing'],
  sought: ['unknown', 'seen', 'heard', 'with-you', 'killed'],
  soughtDead: [true, false],
  soughtLast: ['known', 'unknown'],
  helping: ['none', 'open', 'dropped', 'over'],
  missing: ['none', 'looking', 'dead', 'found'],
  mournsLiving: [true, false],
  word: ['nothing', 'seen', 'heard', 'killed-someone', 'met', 'glad', 'unwilling', 'with-you', 'dead', 'killed'],
  reaction: ['none', 'well', 'badly'],
  waiting: [true, false],
  wanted: ['no', 'maybe', 'known'],
  found: ['none', 'wrong-person', 'glad', 'unwilling'],
  reunited: ['no', 'glad', 'unwilling'],
  searching: [true, false],
  insisting: [true, false],
  warned: [true, false],
  insisted: ['no', 'warned', 'again', 'gave-in'],
  obstacle: ['none', 'no-room', 'their-companion', 'your-companion'],
  score: ['none', 'you', 'other'],
  wrong: ['none', 'stole-food', 'hurt', 'killed-companion', 'killed-kin'],
  harm: ['none', 'some', 'grave'],
  blame: ['unknown', 'you', 'them', 'victim'],
  wasTold: [true, false],
  answered: ['admitted', 'denied', 'nothing'],
  starved: [true, false],
  accused: [true, false],
  hunting: [true, false],
  asking: [true, false],
  prey: ['unknown', 'seen', 'heard', 'with-you', 'killed'],
  warning: [true, false],
  hunterNamed: [true, false],
  hunterHurt: [true, false],
  hunterArmed: [true, false],
  hearsay: [true, false],
  warner: ['none', 'silent', 'told', 'kept-quiet', 'knew-nothing', 'other-told', 'other-did-not'],
  youArmed: [true, false],
  youFood: [true, false],
  youAlone: [true, false],
  youHurt: [true, false],
  youKilled: ['nobody', 'attackers', 'others'],
  content: [true, false],
  leaving: [true, false],
  plotting: [true, false],
  hinted: [true, false],
  cagey: [true, false],
  relented: [true, false],
  leftAsleep: [true, false],
  wary: [true, false],
  about: ['none', 'food', 'unequal', 'days', 'slow', 'threats', 'someone', 'other'],
};
const rng = createRng(1, 50);
/** Someone at random. As in the game, only someone who seeks a person has a goal to match. */
function anyone(changes: Partial<Facts> = {}): Facts {
  const facts = Object.fromEntries(
    Object.entries(VALUES).map(([key, values]) => [key, values[nextInt(rng, values.length)]]),
  ) as unknown as Facts;
  const seeking = facts.goal === 'find' && facts.seeking;
  const guarding = facts.goal === 'find' && !seeking && facts.guarding;
  return { ...facts, seeking, guarding, sought: seeking ? facts.sought : 'unknown', ...changes };
}
const PEOPLE = Array.from({ length: 3000 }, () => anyone());

const nodesOf = (tree: Tree) => Object.entries(tree.nodes);
const spoken = (says: readonly Says[], facts: Facts) => bestFit(says, facts)?.text as string;

describe('the dialogue as written', () => {
  it.each(Object.entries(TREES))('has no mistakes: %s', (_, tree) => {
    expect(checkTree(tree)).toEqual([]);
  });

  it('has something to say outside of conversations as well', () => {
    const all: (readonly VariedSays[])[] = [...Object.values(CLEAR_HINTS), ...Object.values(VAGUE_HINTS), [{ text: NO_HINT }], ...Object.values(HAPPENINGS), ...Object.values(WILL_NOT_TALK), ...Object.values(ACCUSATIONS), AGAIN, WARNINGS, ADMISSIONS, TAKES_ASIDE, CALLS_OUT, ...Object.values(THREAT_ANSWERS)];
    expect(Object.values(GOAL_TEXTS).flatMap((text) => checkText(text.replace(/\{\w+\}/g, ''), undefined, LIMITS.says))).toEqual([]);
    for (const says of all) {
      expect(says.some((one) => one.if === undefined)).toBe(true);
      expect(says.flatMap(({ text, or = [], if: when }) => [text, ...or].flatMap((one) => checkText(one, when, LIMITS.says)))).toEqual([]);
    }
  });

  it('has threats that hesitate only where they should', () => {
    for (const { straight, hesitant } of Object.values(THREATENING_WORDS)) {
      expect([...straight, ...hesitant].flatMap((text) => checkText(text, undefined, LIMITS.says))).toEqual([]);
      expect(straight.filter((text) => text.includes('...'))).toEqual([]);
      expect(hesitant.filter((text) => !text.includes('...'))).toEqual([]);
    }
  });

  it('has names that fit in with what people say as they join', () => {
    const { says: joining } = STRANGER.nodes.joins as Node;
    const lengthOf = ({ text }: Says) => text.replace(/\{\w*\}/g, '').length;
    const longest = (says: readonly Says[]) => Math.max(...says.map(lengthOf));
    for (const says of [INTRODUCTIONS, PRESENTATIONS]) {
      expect(says.at(-1)?.if).toBeUndefined();
      // By then they have joined, so the player is told.
      expect(says.flatMap(({ text, if: when }) => checkText(text, { ...when, name: 'told' }, LIMITS.says))).toEqual([]);
      for (const { text } of says) expect(text).toMatch(/\{name\}/i);
    }
    expect(longest(joining) + longest(INTRODUCTIONS) + 1).toBeLessThanOrEqual(LIMITS.says);
  });

  it('has words for everyone who will not talk, for each reason and in their manner', () => {
    const manners: Manner[] = ['frightened', 'friendly', 'hard', 'grieving', 'plain'];
    const base = anyone({ day: 2, met: false, youArmed: false });
    // A killer is as cold whatever their manner.
    const { killer: _, ...others } = WILL_NOT_TALK;
    for (const [why, says] of Object.entries(others)) {
      const texts = new Set(manners.map((manner) => spoken(says, { ...base, manner })));
      expect(texts.size, why).toBeGreaterThanOrEqual(why === 'other' ? 3 : 5);
    }
    const all = Object.values(WILL_NOT_TALK).flat().map(({ text }) => text);
    expect(new Set(all).size).toBe(all.length);

    const about = { of: 0, time: 0 };
    expect(unwillingFor([{ type: 'trait', trait: 'empathy', isHigh: false }, { type: 'goal', goal: 'survive', target: null, why: 'itself' }])).toBe('uncaring');
    expect(unwillingFor([{ type: 'trait', trait: 'aggression', isHigh: true }, { type: 'goal', goal: 'survive', target: null, why: 'itself' }])).toBe('aggressive');
    expect(unwillingFor([{ type: 'feeling', feeling: 'trust', isHigh: false, toward: 0 }])).toBe('distrust');
    expect(unwillingFor([{ type: 'goal', goal: 'survive', target: null, why: 'itself' }])).toBe('survival');
    expect(unwillingFor([{ type: 'feeling', feeling: 'fear', isHigh: true, toward: 0 }])).toBe('fear');
    expect(unwillingFor([{ type: 'memory', memory: 'stole-food', ...about }])).toBe('wronged');
    expect(unwillingFor([{ type: 'memory', memory: 'parted', ...about }])).toBe('history');
    // The first that there are words for.
    expect(unwillingFor([{ type: 'outlook', outlook: 'give-up' }, { type: 'situation', situation: 'days-running-out', about: null }])).toBe('days');
    expect(unwillingFor([])).toBe('other');
  });

  it.each(Object.entries(TREES))('only asks for things that exist, and always leaves a choice: %s', (_, tree) => {
    const lineIds = nodesOf(tree).flatMap(([, node]) => ('lines' in node ? node.lines.map(({ id }) => id) : []));
    for (const [name, node] of nodesOf(tree)) {
      for (const { if: when = {} } of [...node.says, ...('lines' in node ? node.lines : [])]) {
        for (const [key, wanted] of Object.entries(when)) {
          if (key === 'day') continue;
          const values: readonly unknown[] = key === 'said' ? lineIds : VALUES[key as keyof Facts];
          for (const value of [wanted].flat()) expect(values, `${name}: ${key}`).toContain(value);
        }
      }
      if (!('lines' in node)) continue;
      for (const one of PEOPLE) {
        // By then they have been asked for their name.
        const facts = name === 'name' && one.name === 'unknown' ? { ...one, name: 'told' as const } : one;
        const lines = linesThatApply(node.lines, facts).slice(0, CONFIG.encounters.conversation.mostLines);
        expect(lines.length, `${name}: ${JSON.stringify(facts)}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('lets the player ask at any time, and always shows it', () => {
    for (const facts of PEOPLE) {
      for (const name of ['opening', 'know', 'decide']) {
        const { lines } = STRANGER.nodes[name] as Extract<Node, { lines: unknown }>;
        const shown = linesThatApply(lines, facts).slice(0, CONFIG.encounters.conversation.mostLines);
        expect(shown.some(({ to }) => typeof to !== 'string'), name).toBe(true);
      }
    }
  });

  it('says whom they seek whenever the player gets to answer about that person', () => {
    const { says } = STRANGER.nodes.goal as Node;
    for (const facts of PEOPLE.filter(({ seeking }) => seeking)) expect(spoken(says, facts)).toMatch(/\{sought\}/i);
  });

  it('sounds different for each kind of person, at every turn', () => {
    const manners: Manner[] = ['frightened', 'friendly', 'hard', 'grieving'];
    const base = anyone({ day: 1, night: false, met: false, hungry: false, company: false, seeking: false, helping: 'none', missing: 'none', mournsLiving: false, found: 'none', wanted: 'no', reunited: 'no', warned: false, insisted: 'no', said: '', health: 'unhurt', goal: 'leave', goalWhy: 'answers', obstacle: 'none', warning: false, hunting: false, asking: false, accused: false, score: 'none' });
    for (const name of ['opening', 'know', 'question', 'not-yet', 'refuses', 'joins', 'leaves', 'attacks', 'parted']) {
      const { says } = STRANGER.nodes[name] as Node;
      const texts = manners.map((manner) => spoken(says, { ...base, manner }));
      expect(new Set(texts).size, name).toBe(manners.length);
    }
  });
});

describe('choosing what to say', () => {
  const facts = anyone({ manner: 'hard', day: 3, met: true });

  it('needs every condition to hold, and any value of a list will do', () => {
    expect(applies(undefined, facts)).toBe(true);
    expect(applies({ manner: 'hard', met: true }, facts)).toBe(true);
    expect(applies({ manner: 'hard', met: false }, facts)).toBe(false);
    expect(applies({ manner: ['plain', 'hard'] }, facts)).toBe(true);
    const days = [{ from: 3 }, { to: 3 }, { from: 3, to: 3 }, 3, { from: 4 }, { to: 2 }, 2];
    expect(days.map((day) => applies({ day }, facts))).toEqual([true, true, true, true, false, false, false]);
  });

  it('takes the one with the most conditions, then the first', () => {
    const says: Says[] = [{ text: 'any' }, { if: { met: true }, text: 'one' }, { if: { manner: 'hard' }, text: 'also one' }];
    expect(bestFit(says, facts)?.text).toBe('one');
    expect(bestFit([...says, { if: { met: true, day: 3 }, text: 'two' }], facts)?.text).toBe('two');
    expect(bestFit<Says>([{ if: { met: false }, text: 'none' }], facts)).toBeNull();
  });
});

describe('the check for mistakes', () => {
  const end = { end: 'parted', says: [{ text: 'Bye.' }] } as const;
  const tree = (nodes: Tree['nodes'], more: Partial<Tree> = {}): Tree => ({ start: 'a', nodes: { end, ...nodes }, ...more });
  const line = { id: 'x', text: 'Hm.', to: 'end' } as const;
  const says = [{ text: 'Yes?' }];
  const loop = { a: { says, lines: [{ ...line, to: 'b' }] }, b: { says, lines: [{ ...line, id: 'y', to: 'a' }] } };
  const long = Object.fromEntries(
    ['a', 'b', 'c', 'd', 'e', 'f'].map((name, i, all) => [name, { says, lines: [{ ...line, id: name, to: all[i + 1] ?? 'end' }] }]),
  );

  it.each<[string, Tree, string]>([
    ['a missing target', tree({ a: { says, lines: [{ ...line, to: 'nowhere' }] } }), 'no node "nowhere"'],
    ['a missing start', tree({}, { start: 'b' }), 'no node "b"'],
    ['a dead end', tree({ a: { says, lines: [] } }), 'dead end'],
    ['a line that only sometimes applies', tree({ a: { says, lines: [{ ...line, if: { met: true } }] } }), 'dead end'],
    ['nothing that always applies', tree({ a: { says: [{ text: 'Hi.', if: { met: true } }], lines: [line] } }), 'always applies'],
    ['the same id twice', tree({ a: { says, lines: [line, line] } }), 'used twice'],
    ['a gap that may stay empty', tree({ a: { says: [{ text: '{Name}?' }], lines: [line] } }), '{Name} needs'],
    ['an unknown gap', tree({ a: { says: [{ text: '{nmae}?' }], lines: [line] } }), 'no gap'],
    ['a text that is too long', tree({ a: { says, lines: [{ ...line, text: 'a'.repeat(61) }] } }), 'longer than 60'],
    ['letters that cannot be drawn', tree({ a: { says: [{ text: 'Wait\u2026' }], lines: [line] } }), 'not in the font'],
    ['going round in circles', tree(loop), 'circles'],
    ['a path that is too long', tree(long), 'more than 5'],
    ['a node that nothing leads to', tree({ a: { says, lines: [line] }, b: end }), 'nothing leads here'],
    ['the wrong ending for an answer', tree({ a: { says, lines: [line, { ...line, id: 'y', to: { joins: 'end', 'not-yet': 'end', refuses: 'end' } }] } }), "end: 'joins'"],
  ])('finds %s', (_, broken, problem) => {
    expect(checkTree(broken).join('\n')).toContain(problem);
  });
});
