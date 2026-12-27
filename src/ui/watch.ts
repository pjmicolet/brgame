import { openCrashScreen, type AfterCrash } from './crashScreen.ts';
import { closing, FREEZE_MS, isCrash, isForeign, problemFrom, type Problem } from './problems.ts';
import { chooseAfterCrash } from './startup.ts';

/** What became of a problem that was handed over to be recorded. */
export interface Aftermath {
  runId: string;
  seed: number;
  isRecorded: boolean;
  canGoOn: boolean;
  saveFile: (() => void) | null;
}

/** Whoever keeps the recording. Returns null if there is none. */
export interface Witness {
  report(problem: Problem): Aftermath | null;
}

/**
 * Looks out for everything that a player would call a crash: errors, a lost graphics context,
 * freezes, and the page going away.
 */
export class Watch {
  /** Set once there is a run. */
  witness: Witness | null = null;
  /** Called when the game must not go on. */
  stop: () => void = () => {};
  private hasCrashed = false;
  private isLeaving = false;
  private reloadReason: string | null = null;

  constructor() {
    window.addEventListener('error', (event) => {
      const place = `${event.filename}:${event.lineno}:${event.colno}`;
      const problem = problemFrom('error', event.error, event.message);
      this.handle({ ...problem, stack: problem.stack ?? place });
    });
    window.addEventListener('unhandledrejection', ({ reason }) => this.handle(problemFrom('rejection', reason)));
    window.addEventListener('pagehide', () => {
      if (!this.isLeaving) this.handle(closing(this.reloadReason));
    });
    import.meta.hot?.on('vite:beforeFullReload', ({ triggeredBy, path }) => {
      this.reloadReason = triggeredBy?.split('/src/').at(-1) ?? path ?? 'something';
    });
  }

  /** Call once the game has its canvas. */
  watchCanvas(canvas: HTMLCanvasElement): void {
    for (const type of ['webglcontextlost', 'contextlost']) {
      canvas.addEventListener(type, () => {
        this.handle({ kind: 'graphics', message: 'The graphics context was lost', stack: null, during: null });
      });
    }
    // A hidden page gets no frames, which is not a freeze.
    let last: number | null = null;
    document.addEventListener('visibilitychange', () => (last = null));
    const tick = () => {
      const now = performance.now();
      const gap = last === null ? 0 : now - last;
      last = document.hidden ? null : now;
      if (gap > FREEZE_MS && !this.hasCrashed) {
        const message = `The game stood still for ${(gap / 1000).toFixed(1)} s`;
        this.handle({ kind: 'slow', message, stack: null, during: null });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private handle(problem: Problem): void {
    let aftermath: Aftermath | null = null;
    try {
      aftermath = this.witness?.report(problem) ?? null;
    } catch {
      // Recording a problem must not cause another.
    }
    if (!isCrash(problem) || isForeign(problem) || this.hasCrashed) return;
    this.hasCrashed = true;
    try {
      this.stop();
    } catch {
      // It has stopped by itself.
    }
    openCrashScreen({
      isRecorded: aftermath?.isRecorded ?? false,
      canGoOn: aftermath?.canGoOn ?? false,
      saveFile: aftermath?.saveFile ?? null,
      choose: (choice) => this.leave(choice, aftermath),
    });
  }

  /** Load the page again, since that is the only way to be sure that everything works. */
  private leave(choice: AfterCrash, aftermath: Aftermath | null): void {
    this.isLeaving = true;
    if (aftermath) chooseAfterCrash(choice, aftermath.runId, aftermath.seed);
    window.location.reload();
  }
}
