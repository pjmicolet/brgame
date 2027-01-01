import type { Action, GameState, SmallScene } from '../sim/index.ts';
import type { PlayedStep, Session } from './session.ts';

/**
 * How the workshop (`npm run workshop`, `src/workshop`) and the game in its frame talk to each other.
 * In development only: the build has no workshop, and the game in it never looks for one.
 */

/** The run in the frame, for playing on without the screen. */
export interface UnseenRun {
  readonly state: GameState;
  /** As the player's own actions, and recorded like them. Throws if it is not possible. */
  take(action: Action): void;
}

export interface GameHandle {
  readonly state: GameState;
  /** The screen shows how things are afterwards. Null, with nothing done, if the screen is in the middle of something. */
  playUnseen<T>(play: (run: UnseenRun) => T): T | null;
}

/** What the page around the frame leaves for the game in it. */
export interface WorkshopLink {
  seed: number;
  scene: SmallScene;
  ready: (game: GameHandle) => void;
}

declare global {
  interface Window {
    brgameWorkshop?: WorkshopLink;
  }
}

/** Null if the game is not in the workshop's frame. */
export function readWorkshopLink(): WorkshopLink | null {
  try {
    return window.parent === window ? null : (window.parent.brgameWorkshop ?? null);
  } catch {
    // A page from elsewhere is around this one.
    return null;
  }
}

/** What the link needs of the screen. */
interface Screen {
  /** Straight into the scene, without the story of how a run begins. */
  start: (link: WorkshopLink) => void;
  session: () => Session;
  isBusy: () => boolean;
  /** Take in a step that is not shown. */
  follow: (step: PlayedStep) => void;
  /** Show the last step, after those that were followed. */
  showAfter: (step: PlayedStep) => void;
}

export function linkWorkshop(link: WorkshopLink, screen: Screen): void {
  screen.start(link);
  link.ready({
    get state() {
      return screen.session().state;
    },
    playUnseen: (play) => playUnseen(screen, play),
  });
}

function playUnseen<T>(screen: Screen, play: (run: UnseenRun) => T): T | null {
  if (screen.isBusy()) return null;
  const session = screen.session();
  const taken: PlayedStep[] = [];
  const take = (action: Action): void => {
    const before = session.state;
    const result = session.act(action);
    if (!result.ok) throw new Error(result.reason);
    const last = taken.at(-1);
    if (last) screen.follow(last);
    taken.push({ action, before, result });
  };
  try {
    return play({
      get state() {
        return session.state;
      },
      take,
    });
  } finally {
    const last = taken.at(-1);
    if (last) screen.showAfter(last);
  }
}
