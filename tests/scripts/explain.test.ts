import { describe, expect, it } from 'vitest';
import { describePeople, describePerson } from '../../scripts/describe-person.ts';
import { explain, findPerson } from '../../scripts/explain.ts';
import { explainText } from '../../scripts/explain-text.ts';
import { timeLabel } from '../../scripts/replay-report.ts';
import { playRun, talkingPolicy, type PlayedStep } from '../../scripts/player.ts';
import { createGame, type Contestant, type Experience, type Feeling, type GameState, type Mind } from '../../src/sim/index.ts';
import { fromPast } from '../../src/sim/character.ts';
import { feelingToward } from '../../src/sim/feelings.ts';
import { companionsOf } from '../../src/sim/groups.ts';
import { fromHardening } from '../../src/sim/hardening.ts';
import { weighHope } from '../../src/sim/lives.ts';
import { firstSeed } from '../firstSeed.ts';
import { lived, patchContestant } from '../sim/helpers.ts';

type Person = Contestant & { mind: Mind };

const HOUR = 3600;
const peopleIn = (state: GameState) => state.contestants.filter((one): one is Person => one.mind !== null);
const isKilled = ({ death }: Contestant) => death?.cause === 'killed';
const outlivedBy = (companions: readonly Contestant[], { contestants }: GameState) =>
  companions.length > 0 && companions.every(({ id }) => !contestants[id]?.death);
/** Each death of someone whose companions all outlive the step it happened in, with that step. */
const lossesIn = (steps: readonly PlayedStep[]) =>
  steps.flatMap(({ before, after }) =>
    peopleIn(after)
      .filter(({ id, death }) => death && !before.contestants[id]?.death && outlivedBy(companionsOf(before, id), after))
      .map((me) => ({ me, before, after })),
  );
const steps = firstSeed('a run in which someone with companions is killed', (seed) => {
  const run = [...playRun(seed, { policy: talkingPolicy })];
  return lossesIn(run).some(({ me }) => isKilled(me)) ? run : null;
}, 10);
const MIDDLE = steps[Math.floor(steps.length / 2)]?.after as GameState;
const END = steps.at(-1)?.after as GameState;

const nowFor = (state: GameState, { death }: Person) => death?.time ?? state.time;
const sum = (points: readonly number[]) => points.reduce((total, one) => total + one, 0);

describe.each([['the middle', MIDDLE], ['the end', END]])('everyone in %s of a run', (_, state) => {
  const explained = peopleIn(state).map((me) => explain(state, me));

  it('has parts of hardening that add up', () => {
    for (const { me, history, hardening } of explained) {
      expect(sum(history.map(({ hardeningNow }) => hardeningNow))).toBeCloseTo(fromHardening(me.mind, nowFor(state, me)).points);
      expect(sum(history.map((entry) => entry.hardening))).toBeCloseTo(hardening.later);
    }
  });

  it('has parts of hope that add up', () => {
    for (const { me, companions, history, hope } of explained) {
      const memories = history.map(({ recollection }) => (recollection.type === 'carries' ? recollection.hope : 0));
      const total = weighHope(me, companions.length === 0, nowFor(state, me)).score;
      expect(hope.total).toBe(total);
      expect(sum([...memories, ...hope.others.map(({ points }) => points)])).toBeCloseTo(total);
    }
  });

  it.each(['affection', 'trust', 'fear'] as const)('has parts of %s that add up', (part: keyof Feeling) => {
    for (const { me, history, feelings } of explained) {
      for (const { toward, first, limit } of feelings) {
        const memories = history.map(({ who, recollection }) =>
          who === toward && recollection.type === 'carries' ? recollection.feeling[part] : 0,
        );
        expect(sum([first[part], ...memories, limit[part]])).toBeCloseTo(feelingToward(me.mind, toward, nowFor(state, me))[part]);
      }
    }
  });

  it('always has the player first among the feelings', () => {
    for (const { feelings } of explained) expect(feelings[0]?.toward).toBe(state.playerId);
  });
});

describe('what became of an experience', () => {
  const start = createGame(1, { contestants: 4 });
  const [me] = peopleIn(start) as [Person];
  const explainWith = (experiences: readonly Experience[]) => {
    const state = patchContestant({ ...start, time: 100 * HOUR }, me.id, { mind: { ...me.mind, experiences } });
    return explain(state, state.contestants[me.id] as Person);
  };
  const fates = (experiences: readonly Experience[]) => explainWith(experiences).history.map(({ recollection }) => recollection);

  it('is in the last one of the same kind about the same person', () => {
    expect(fates([lived('argued', HOUR, 2), lived('argued', HOUR, 3), lived('argued', 2 * HOUR, 2)])).toMatchObject([
      { type: 'merged', into: 2 },
      { type: 'carries', count: 1 },
      { type: 'carries', count: 2 },
    ]);
  });

  it('is nothing once forgotten, also if the same happens again later', () => {
    const empty = lived('saw-empty', HOUR, 2);
    expect(fates([empty, lived('fired-after-all', 2 * HOUR, 2), lived('saw-empty', 3 * HOUR, 2)])).toMatchObject([
      { type: 'forgotten' },
      { type: 'unfelt' },
      { type: 'carries', count: 1 },
    ]);
  });
});

describe('the text', () => {
  const [dead] = peopleIn(END)
    .filter(isKilled)
    .sort((a, b) => b.mind.experiences.length - a.mind.experiences.length) as [Person];

  it('says what violence someone saw', () => {
    const seen = (['watched-attack', 'watched-killing', 'found-body', 'found-companion-killed'] as const).map((kind) => ({ ...lived(kind, HOUR, 2), to: 3 }));
    const start = createGame(1, { contestants: 4 });
    const [me] = peopleIn(start) as [Person];
    const state = patchContestant({ ...start, time: 2 * HOUR }, me.id, { mind: { ...me.mind, experiences: seen } });
    const text = explainText(state, explain(state, state.contestants[me.id] as Person)).join('\n');
    expect(text).toMatch(/watched .+ attack .+\n.*watched .+ kill .+\n.*found the body of .+\n.*found the body of their companion /);
  });

  it('says who is dead, and has a line for each experience', () => {
    const lines = explainText(END, explain(END, dead));
    expect(lines[0]).toContain('dead: killed by ');
    expect(lines.filter((line) => /^ +\d+ day \d/.test(line))).toHaveLength(dead.mind.experiences.length);
  });

  it('has the companions of the dead as they were just before', () => {
    const { me, before, after } = lossesIn(steps).find(({ me }) => isKilled(me)) as ReturnType<typeof lossesIn>[number];
    expect(explain(after, me).companions).toEqual(companionsOf(before, me.id).map(({ id }) => id));
  });

  it('takes the dead as of their death, however long ago', () => {
    const later = { ...END, time: END.time + 24 * HOUR };
    expect(explain(later, dead)).toEqual(explain(END, dead));
  });
});

describe('who someone is', () => {
  const start = createGame(1, { contestants: 4 });
  const [me, other] = peopleIn(start) as [Person, Person];
  const nameOfOther = `${other.name.given} ${other.name.family} #${other.id}`;
  const cause = { type: 'experience', kind: 'robbed', who: other.id } as const;
  const wronged = { kind: 'wronged', cause, gained: 2 * HOUR, until: null, percent: 50 } as const;
  const mind: Mind = {
    ...me.mind,
    base: 'protector',
    traits: { empathy: 62, aggression: 40, determinism: 70, temptation: 20 },
    modifiers: [fromPast('nurse', 'job'), wronged],
    goal: { kind: 'protect', target: other.id },
    past: { ...me.mind.past, job: 'nurse' },
  };
  const gained = { time: 2 * HOUR, at: me.position, who: me.id, type: 'gained-modifier', with: [other.id], reasons: [], modifier: 'wronged', cause } as const;
  const state = patchContestant({ ...start, history: [gained, { ...gained, who: other.id }] }, me.id, { mind });

  it('has the base, what the modifiers make of it and why, the goal and the history', () => {
    expect(describePerson(state, me.id).slice(1)).toEqual([
      '  base: protector',
      '  traits: empathy 62 -> 77, aggression 40 -> 43, determinism 70, temptation 20',
      '  honesty 78 -> 87',
      '  modifiers:',
      '    nurse: empathy +20 (job: nurse)',
      `    wronged: empathy -5, aggression +3 (robbed ${nameOfOther}, ${timeLabel(2 * HOUR)})`,
      `  goal: protect ${nameOfOther}; value: ${mind.value}; outlook: ${mind.outlook}`,
      '  history:',
      `    ${timeLabel(2 * HOUR)} gained-modifier: ${nameOfOther}, wronged, robbed ${nameOfOther}`,
    ]);
  });

  it('comes first when they are explained', () => {
    const lines = describePerson(state, me.id);
    expect(explainText(state, explain(state, state.contestants[me.id] as Person)).slice(0, lines.length)).toEqual(lines);
  });

  it('is told of everyone but the player', () => {
    const lines = describePeople(state, 'all');
    for (const { id } of peopleIn(state)) expect(lines).toContain(describePerson(state, id)[0]);
    expect(lines.join('\n')).not.toContain('(player), ');
  });

  it('is an error for the player', () => {
    expect(() => describePeople(state, String(state.playerId))).toThrow('has no mind');
  });
});

describe('finding a person', () => {
  const { name, id } = peopleIn(END)[0] as Person;
  const fullName = `${name.given} ${name.family}`;

  it.each([String(id), fullName, fullName.toUpperCase()])('takes %s', (asked) => {
    expect(findPerson(END, asked)).toMatchObject({ ok: true, person: { id } });
  });

  it.each(['Nobody Atall', '999'])('names everyone when %s fits nobody', (asked) => {
    const error = expect.stringMatching(new RegExp(`fits nobody.*${fullName} #${id}`));
    expect(findPerson(END, asked)).toEqual({ ok: false, error });
  });

  it('names those whom it fits when there are several', () => {
    const found = findPerson(END, 'a');
    expect(found).toMatchObject({ ok: false, error: expect.stringContaining('several people') });
  });

  it('has nothing to say about the player', () => {
    expect(findPerson(END, String(END.playerId))).toMatchObject({ ok: false, error: expect.stringContaining('no mind') });
  });
});
