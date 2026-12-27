import type { Action, Build, Flag, GameOptions, GameState, Replay, StepResult } from '../sim/index.ts';
import type { MapNotes } from './notes.ts';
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
    const session = new Session(build, old.seed, old.options, recorder, ui.id);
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
    session.ui = ui;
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
    const result = this.run.act(action);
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
    const { length } = this.run.replay.actions;
    // During a fade the action has been taken, but the screen still shows how things were.
    const at = shown === this.run.state ? length : Math.max(0, length - 1);
    const name = `flag-${this.flags.length + 1}`;
    this.flags = [...this.flags, { at, name, comment }];
    this.ui = { ...this.ui, flags: [...this.ui.flags, { name, ...view }] };
    this.save();
    return name;
  }

  save(): void {
    const { time, outcome } = this.run.state;
    this.ui = { ...this.ui, savedAt: Date.now(), time, isOpen: outcome === null };
    this.recorder.save(this.replay);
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
