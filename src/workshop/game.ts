import { describePerson } from '../../scripts/describe-person.ts';
import { waitHours } from '../../scripts/event-wait.ts';
import { createGame, type GameState, type SmallScene } from '../sim/index.ts';
import type { GameHandle } from '../ui/workshopLink.ts';
import { make } from './dom.ts';

/** The game in the frame, and what is told about its people. */

/** How often to look whether anything happened. */
const LOOK_MS = 400;

export class Game {
  private readonly frame: HTMLIFrameElement;
  private readonly told: HTMLElement;
  private handle: GameHandle | null = null;
  private shown: GameState | null = null;

  constructor(frame: HTMLIFrameElement, told: HTMLElement) {
    this.frame = frame;
    this.told = told;
    setInterval(() => this.look(), LOOK_MS);
  }

  /** Start anew. Throws, with nothing changed, if the scene cannot be set up with this seed. */
  run(seed: number, scene: SmallScene): void {
    createGame(seed, { scene });
    forgetRecordings();
    this.handle = null;
    this.shown = null;
    this.told.replaceChildren();
    window.brgameWorkshop = {
      seed,
      scene,
      ready: (handle) => {
        this.handle = handle;
        this.look();
        this.focus();
      },
    };
    this.frame.src = `/?seed=${seed}`;
  }

  /** Let the player rest for so long. Returns how it went, in words. */
  pass(hours: number): string {
    if (!this.handle) return 'Press Run first.';
    const told = this.handle.playUnseen((run) => waitHours(run, hours, (action) => run.take(action)));
    this.look();
    this.focus();
    return told ?? 'The game is in the middle of something. Try again.';
  }

  private focus(): void {
    this.frame.focus();
    this.frame.contentWindow?.focus();
  }

  private look(): void {
    const state = this.handle?.state;
    if (!state || state === this.shown) return;
    this.shown = state;
    const people = state.contestants.filter(({ mind }) => mind !== null);
    this.told.replaceChildren(...people.map(({ id }) => make('pre', {}, [describePerson(state, id).join('\n')])));
  }
}

/** Each run leaves one in the browser, which would fill up in time. Nobody goes on with these. */
function forgetRecordings(): void {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) as string);
  for (const key of keys.filter((name) => name.startsWith('brgame.replay.'))) {
    if (localStorage.getItem(key)?.includes('"scene":')) localStorage.removeItem(key);
  }
}
