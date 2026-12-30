import { describe, expect, it } from 'vitest';
import { reportPlaytest } from '../../scripts/playtest-report.ts';
import { tellStory } from '../../scripts/story.ts';
import { talkingPolicy, type Policy } from '../../scripts/player.ts';
import { testRun, type TestRun } from '../../scripts/test-run.ts';
import { playReplay, type PlayedStep } from '../../src/sim/index.ts';

const BUILD = { commit: 'abc1234', isDirty: false };
/** With seed 4 they go on talking. */
const SEED = 4;
const MEETING = { scenario: 'meet-friendly', contestants: 2 } as const;
/** Throws inside `step`, but can be written down. */
const BROKEN = { toJSON: () => 'broken', get type(): never { throw new TypeError('oops'); } };
const REJECTED: Policy = () => ({ type: 'take', item: 99 });

/** Does as another player at first, then something else. */
function after(count: number, then: Policy): Policy {
  let turn = 0;
  return (...args) => (turn++ < count ? talkingPolicy : then)(...args);
}

function storyOf({ replay }: TestRun, from = 0, to = replay.actions.length): string[] {
  const steps: PlayedStep[] = [];
  playReplay(replay, to, (played) => steps.push(played));
  return tellStory(replay, steps, from);
}

describe('a run that fails', () => {
  const run = testRun(BUILD, SEED, { ...MEETING, policy: after(1, REJECTED) });

  it('keeps the actions before the one that was rejected', () => {
    expect(run.replay.actions).toHaveLength(1);
    expect(playReplay(run.replay).divergence).toBeNull();
  });

  it('is flagged with the action and the reason', () => {
    expect(run.ending).toBe('CRASHED');
    expect(run.replay.flags).toMatchObject([{ at: 1, name: 'crash-1' }]);
    expect(run.replay.flags[0]?.comment).toContain('{"type":"take","item":99} was rejected');
  });

  it('is flagged with an error that was thrown', () => {
    const broken = testRun(BUILD, SEED, { ...MEETING, policy: () => BROKEN });
    expect(broken.replay.actions).toEqual([]);
    expect(broken.replay.flags[0]?.comment).toMatch(/"broken" crashed: TypeError: oops.*\/src\/sim\//);
  });

  it('tells of a crash in the first action', () => {
    expect(storyOf(testRun(BUILD, SEED, { ...MEETING, policy: REJECTED })).join('\n')).toContain('FLAG crash-1 at action 0');
  });
});

describe('the story', () => {
  const run = testRun(BUILD, SEED, { ...MEETING, policy: after(3, REJECTED) });

  it('starts with what the player sees', () => {
    expect(storyOf(run)[0]).toMatch(/^START ./);
  });

  it('has the words of both', () => {
    const lines = storyOf(run).join('\n');
    expect(lines).toContain('You: ');
    expect(lines).toMatch(/: ".+"/);
  });

  it('tells only the actions asked for', () => {
    const lines = storyOf(run, 2, 2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^2\. D1 /);
  });

  it('folds a walk into one line, and says how a run ends', () => {
    const lines = storyOf(testRun(BUILD, 3, { contestants: 1 }));
    expect(lines.some((line) => /^\d+-\d+\. D\d \d\d:\d\d walk x\d+ to /.test(line))).toBe(true);
    expect(lines.at(-1)).toMatch(/^END /);
  });
});

describe('the summary', () => {
  const run = testRun(BUILD, SEED, { ...MEETING, policy: REJECTED });

  it('gives the command that tells of a flag', () => {
    const summary = reportPlaytest(BUILD, [{ ...run, style: 'random', file: 'replays/x.json' }], []);
    expect(summary).toContain('npm run replay -- replays/x.json --story --from 0 --to 0');
  });

  it('stays short whatever the number of runs', () => {
    const kinds = ['crash', 'quiet', 'repeat', 'sudden', 'stuck'] as const;
    const findings = kinds.map((kind) => ({ kind, name: `${kind}-1`, from: 1, at: 1, weight: 1, comment: '' }));
    const runs = Array.from({ length: 200 }, (_, i) => ({ ...run, findings, style: 'random', file: `${i}.json` }));
    expect(reportPlaytest(BUILD, runs, ['a', 'b', 'c']).split('\n').length).toBeLessThanOrEqual(82);
  });
});
