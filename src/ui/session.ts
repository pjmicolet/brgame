import type { Action, Build, Flag, GameOptions, GameState, Replay, StepResult } from '../sim/index.ts';
import type { MapNotes } from './notes.ts';
import { addProblem, FREEZE_MS, isCrash, type Attempt, type Problem } from './problems.ts';
import type { Recorder } from './recorder.ts';
import { Run } from './run.ts';
import { newRunUi, playerNotes, readRunUi, type FlagView, type RunUi } from './runUi.ts';

export type Stepped = Extract<StepResult, { ok: true }>;

/** One action played back, with the state it was taken in. */
export interface PlayedStep {
  action: Action;
  before: GameState;
  result: Stepped;
}

export type Resumed =
  | { ok: true; session: Session }
  /** `matched` is the number of actions that still came out the same. */
  | { ok: false; matched: number };

/** A run together with its recording, which is saved after everything the player does. */
export class Session {
  private readonly run: Run;
  private readonly recorder: Recorder;
  private flags: readonly Flag[] = [];
  private ui: RunUi;
  /** The action being worked out. Still there afterwards only if that failed. */
  private attempt: Attempt | null = null;
  /** The action that took longest since the last problem. */
  private slowest: (Attempt & { ms: number }) | null = null;

  constructor(build: Build, seed: number, options: GameOptions, recorder: Recorder, id: string) {
    this.run = new Run(build, seed, options);
    this.recorder = recorder;
    this.ui = newRunUi(id, Date.now());
  }

  /**
   * Play a recording again to go on with it, one action at a time so that the screen can keep up.
   * The recording itself is left alone. If everything matches, the new one says that it was made
   * with the current build: every state in it has just been checked against that.
   */
  static *resume(build: Build, old: Replay, recorder: Recorder): Generator<PlayedStep, Resumed> {
    const ui = readRunUi(old.ui);
    if (!ui) return { ok: false, matched: 0 };
    let session: Session;
    try {
      session = new Session(build, old.seed, old.options, recorder, ui.id);
    } catch {
      // Such as more contestants than there is now room for.
      return { ok: false, matched: 0 };
    }
    const { run } = session;
    const expected = new Map(old.fingerprints.map(({ at, value }) => [at, value]));
    const isMatch = (at: number) =>
      !expected.has(at) || expected.get(at) === run.replay.fingerprints.at(-1)?.value;
    if (!isMatch(0)) return { ok: false, matched: 0 };
    for (const [i, action] of old.actions.entries()) {
      const before = run.state;
      const result = tryAction(run, action);
      if (!result?.ok || !isMatch(i + 1)) return { ok: false, matched: i };
      yield { action, before, result };
    }
    session.flags = old.flags;
    session.ui = { ...ui, isWatched: true };
    return { ok: true, session };
  }

  get state(): GameState {
    return this.run.state;
  }

  /** The whole recording as it is now. */
  get replay(): Replay {
    return { ...this.run.replay, flags: this.flags, ui: this.ui };
  }

  get startedAt(): number {
    return this.ui.startedAt;
  }

  /** Notes that the player wrote themselves. The others follow from playing the run. */
  get notes(): MapNotes {
    return this.ui.notes.at(-1)?.notes ?? [];
  }

  act(action: Action): StepResult {
    const attempt = { action, number: this.run.replay.actions.length + 1 };
    this.attempt = attempt;
    this.recorder.setAttempt(this.id, attempt);
    const start = performance.now();
    const result = this.run.act(action);
    const ms = performance.now() - start;
    if (ms > (this.slowest?.ms ?? 0)) this.slowest = { ...attempt, ms };
    this.attempt = null;
    this.recorder.setAttempt(this.id, null);
    if (result.ok) this.save();
    return result;
  }

  /** Call when the player changed their notes. */
  keepNotes(notes: MapNotes): void {
    const at = this.run.replay.actions.length;
    this.ui = { ...this.ui, notes: [...this.ui.notes, { at, notes: playerNotes(notes) }] };
    this.save();
  }

  /** Mark the moment that `shown` is the state of. Returns the name of the flag. */
  flag(shown: GameState, comment: string, view: Omit<FlagView, 'name'>): string {
    const at = this.momentOf(shown);
    const name = `flag-${this.flags.filter((flag) => flag.name.startsWith('flag-')).length + 1}`;
    this.flags = [...this.flags, { at, name, comment }];
    this.ui = { ...this.ui, flags: [...this.ui.flags, { name, ...view }] };
    this.save();
    return name;
  }

  /** Keep something that went wrong, and save at once. */
  report(problem: Problem, shown: GameState, view: Omit<FlagView, 'name'>): void {
    // Without anything to go with it, only a crash is worth a recording.
    const isEmpty = this.run.replay.actions.length + this.flags.length + this.ui.notes.length === 0;
    if (isEmpty && !isCrash(problem)) return;
    if (problem.kind === 'closed' && !this.isOpen) return;
    const now = Date.now();
    const full = { ...problem, ...this.explain(problem) };
    const added = addProblem({ flags: this.flags, ui: this.ui }, full, this.momentOf(shown), view, now);
    if (!added) return;
    this.flags = added.marks.flags;
    this.ui = added.marks.ui;
    // Something that goes wrong all the time would otherwise save all the time.
    const isNews = problem.kind === 'closed' || Number.isInteger(Math.log2(added.count));
    if (isNews) this.save(now, true);
  }

  /** What the game was working out, which may be the cause. */
  private explain({ kind, message, during }: Problem): Pick<Problem, 'message' | 'during'> {
    const { slowest, attempt } = this;
    if (kind !== 'slow') return { message, during: attempt ?? during };
    this.slowest = null;
    if (!slowest || slowest.ms < FREEZE_MS / 2) return { message, during };
    const { action, number, ms } = slowest;
    return { message: `${message}, ${(ms / 1000).toFixed(1)} s of it to work out what happened`, during: { action, number } };
  }

  get id(): string {
    return this.ui.id;
  }

  /** Whether the run can still go on. */
  get isOpen(): boolean {
    return this.run.state.outcome === null;
  }

  /**
   * Whether to offer to go on with it later. Never for a scenario: its address starts it afresh. So
   * those count as closed from the start, and are the first to go when the browser is out of room.
   */
  get canResume(): boolean {
    return this.isOpen && this.run.replay.options.scenario === undefined;
  }

  save(now = Date.now(), isUrgent = false): void {
    const { time } = this.run.state;
    this.ui = { ...this.ui, savedAt: now, time, isOpen: this.canResume };
    this.recorder.save(this.replay, isUrgent);
  }

  /** During a fade the action has been taken, but the screen still shows how things were. */
  private momentOf(shown: GameState): number {
    const { length } = this.run.replay.actions;
    return shown === this.run.state ? length : Math.max(0, length - 1);
  }
}

/** An old recording may hold actions that the game no longer knows, or that now break it. */
function tryAction(run: Run, action: Action): StepResult | null {
  try {
    return run.act(action);
  } catch {
    return null;
  }
}
