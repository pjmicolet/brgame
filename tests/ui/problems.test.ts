import { describe, expect, it, vi } from 'vitest';
import { parseReplay, playReplay, type Build, type Replay } from '../../src/sim/index.ts';
import {
  addProblem,
  closing,
  isForeign,
  MOST_OF_A_FAMILY,
  NO_VIEW,
  problemFrom,
  settleClosing,
  type Arrival,
  type Marks,
  type Problem,
} from '../../src/ui/problems.ts';
import { Recorder } from '../../src/ui/recorder.ts';
import { newRunUi } from '../../src/ui/runUi.ts';
import { Session } from '../../src/ui/session.ts';

const BUILD: Build = { commit: 'a'.repeat(40), isDirty: false };

function start() {
  const sent: { replay: Replay; isUrgent: boolean }[] = [];
  const send = async (json: string, isUrgent: boolean) => {
    const parsed = parseReplay(json);
    if (parsed.ok) sent.push({ replay: parsed.replay, isUrgent });
  };
  const recorder = new Recorder(null, send);
  const session = new Session(BUILD, 3, { contestants: 2 }, recorder, '00000001-0000');
  const report = (problem: Problem) => session.report(problem, session.state, NO_VIEW);
  return { sent, session, report };
}

const crash = (message = 'broken') => problemFrom('error', new TypeError(message));

describe('a problem', () => {
  it('becomes a flag at that moment, saved at once, with the details beside it', () => {
    const { sent, session, report } = start();
    session.act({ type: 'rest' });
    report(crash());
    const last = sent.at(-1);
    expect(last?.isUrgent).toBe(true);
    expect(last?.replay.flags).toMatchObject([{ at: 1, name: 'crash-1' }]);
    expect(last?.replay.flags[0]?.comment).toMatch(/^TypeError: broken \[.*problems\.test\.ts:\d+:\d+\)?\]$/);
    expect(session.replay.ui).toMatchObject({
      flags: [{ name: 'crash-1', problem: { kind: 'error', count: 1, stack: expect.stringContaining('problems.test') } }],
    });
    expect(session.flag(session.state, '', NO_VIEW)).toBe('flag-1');
    expect(playReplay(last?.replay as Replay).divergence).toBeNull();
  });

  it('names an action that never finished, which leaves the run as it was', () => {
    const { session, report } = start();
    session.act({ type: 'rest' });
    const before = session.state;
    // Breaks the rules in the middle of a step.
    let isBroken = true;
    const action = {
      type: 'sleep',
      get hours() {
        if (isBroken) throw new Error('mid-step');
        return 8;
      },
    } as const;
    expect(() => session.act(action)).toThrow('mid-step');
    isBroken = false;
    expect(session.state).toBe(before);
    expect(session.replay.actions).toHaveLength(1);
    report({ ...crash(), stack: null });
    expect(session.replay.ui).toMatchObject({ flags: [{ problem: { during: { number: 2 } } }] });
  });

  it('is counted rather than repeated, and only saved now and then', () => {
    const { sent, session, report } = start();
    const problem = crash();
    for (let i = 0; i < 100; i++) report(problem);
    expect(session.replay.flags).toHaveLength(1);
    expect(session.replay.flags[0]?.comment).toMatch(/\(100 times\)$/);
    expect(sent.length).toBeLessThan(10);
    session.act({ type: 'rest' });
    report(problem);
    expect(session.replay.flags.map(({ name, at }) => [name, at])).toEqual([['crash-1', 0], ['crash-2', 1]]);
  });

  it('cannot fill the file, nor push out other kinds', () => {
    let marks: Marks = { flags: [], ui: newRunUi('00000001-0000', 1) };
    for (let at = 0; at < 100; at++) {
      const problem: Problem = { kind: 'error', message: 'x'.repeat(9999), stack: 'y'.repeat(99999), during: null };
      marks = addProblem(marks, problem, at, NO_VIEW, at)?.marks ?? marks;
    }
    expect(marks.flags).toHaveLength(MOST_OF_A_FAMILY);
    expect(JSON.stringify(marks).length).toBeLessThan(120_000);
    expect(addProblem(marks, closing(null), 5, NO_VIEW, 5)?.marks.flags.at(-1)?.name).toBe('closed-1');
  });

  it('is not worth a recording by itself unless it is a crash', () => {
    const { sent, report } = start();
    report(closing(null));
    report({ kind: 'slow', message: 'The game stood still for 3.0 s', stack: null, during: null });
    expect(sent).toEqual([]);
    report(crash());
    expect(sent).toHaveLength(1);
  });

  it('of the browser or its extensions does not count as the game breaking', () => {
    const from = (place: string): Problem => ({ ...crash(), stack: `Error: x\n    at f (${place}:1:2)\n    at g (http://localhost/src/a.ts:3:4)` });
    expect(isForeign(from('chrome-extension://abc/x.js'))).toBe(true);
    expect(isForeign(from('http://localhost:5173/@vite/client'))).toBe(true);
    expect(isForeign(from('http://localhost:5173/src/ui/hud.ts'))).toBe(false);
    expect(isForeign(crash())).toBe(false);
  });

  it('can be a step that took too long', () => {
    const { session, report } = start();
    const clock = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(3000);
    session.act({ type: 'rest' });
    clock.mockRestore();
    report({ kind: 'slow', message: 'The game stood still for 3.2 s', stack: null, during: null });
    expect(session.replay.flags).toMatchObject([
      { name: 'slow-1', comment: 'The game stood still for 3.2 s, 3.0 s of it to work out what happened during action 1, {"type":"rest"}' },
    ]);
  });
});

describe('a page that went away', () => {
  const arrival: Arrival = { isReload: true, wasDiscarded: false, isAfterCrash: false, attempt: null };
  const marks = (ui: object = {}): Marks => ({ flags: [], ui: { ...newRunUi('00000001-0000', 100), ...ui } });
  const comments = ({ flags }: Marks) => flags.map(({ comment }) => comment);

  it('normally says so, and the next page finds out whether it was a reload', () => {
    const closed = addProblem(marks(), closing(null), 0, NO_VIEW, 100)?.marks as Marks;
    expect(comments(settleClosing(closed, 0, arrival, 200))).toEqual(['The page was reloaded']);
    expect(comments(settleClosing(closed, 0, { ...arrival, isReload: false }, 200))).toEqual([
      'The page was closed, reloaded or left',
    ]);
    const edited = addProblem(marks(), closing('sim/config.ts'), 0, NO_VIEW, 100)?.marks as Marks;
    expect(comments(settleClosing(edited, 0, arrival, 200))[0]).toMatch(/dev server.*sim\/config\.ts/);
  });

  it('without a word is recorded once, with the action it was stuck in', () => {
    const attempt = { action: { type: 'rest' }, number: 1 } as const;
    const settled = settleClosing(marks(), 0, { ...arrival, attempt }, 200);
    expect(comments(settled)).toEqual([expect.stringMatching(/without closing.*during action 1/)]);
    expect(settleClosing(settled, 0, arrival, 300)).toEqual(settled);
    expect(comments(settleClosing(marks(), 0, { ...arrival, wasDiscarded: true }, 200))[0]).toMatch(/memory/);
  });

  it('is not guessed at after a crash, or in recordings from before this was watched', () => {
    expect(comments(settleClosing(marks(), 0, { ...arrival, isAfterCrash: true }, 200))).toEqual([]);
    expect(comments(settleClosing(marks({ isWatched: false }), 0, arrival, 200))).toEqual([]);
  });
});
