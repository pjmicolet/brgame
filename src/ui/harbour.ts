import {
  actionCost,
  boatView,
  harbourView,
  type Action,
  type Contestant,
  type GameState,
  type HarbourRoomKind,
  type HarbourView,
} from '../sim/index.ts';
import { BOAT_KEY } from './boat.ts';
import { formatDuration } from './text.ts';

/** What the player can see of the soldiers of the harbour, and the keys for them and the boat. */

export const WATCH_KEY = 'F';
export const ATTACK_KEY = 'K';

type Soldier = HarbourView['soldiers'][number];

const soldiersHere = (view: HarbourView, player: Contestant): Soldier[] =>
  view.soldiers.filter(({ room }) => room === player.location?.room);

/** A hurt one first. */
function targetOf(view: HarbourView, player: Contestant): Soldier | null {
  const here = soldiersHere(view, player);
  return here.find(({ isHurt }) => isHurt) ?? here[0] ?? null;
}

/** How many soldiers are seen in each room that has any. */
export function soldierMarks(state: GameState): { roomKind: HarbourRoomKind; count: number }[] {
  const soldiers = harbourView(state)?.soldiers ?? [];
  const kinds = [...new Set(soldiers.map(({ roomKind }) => roomKind))];
  return kinds.map((roomKind) => ({ roomKind, count: soldiers.filter((one) => one.roomKind === roomKind).length }));
}

export interface HarbourLine {
  text: string;
  tone: 'alarm' | 'plain';
}

/** What is written over the picture in the harbour. Key hints in it can be clicked. */
export function harbourLines(state: GameState, player: Contestant): HarbourLine[] {
  const view = harbourView(state);
  if (!view) return [];
  const plain = (text: string): HarbourLine => ({ text, tone: 'plain' });
  const here = soldiersHere(view, player).length;
  return [
    ...(view.isAlarm ? [{ text: 'ALARM!', tone: 'alarm' } as const] : []),
    ...(here > 0 ? [plain(`${here} soldier${here === 1 ? '' : 's'} here`), plain(`${ATTACK_KEY}: attack one`)] : []),
    ...(view.canWatch ? [plain(`${WATCH_KEY}: watch ${watchTime(player)}`)] : []),
    ...(boatView(state) ? [plain(`${BOAT_KEY}: the boat`)] : []),
  ];
}

const watchTime = (player: Contestant): string => formatDuration(actionCost(player, { type: 'watch-soldiers' }));

/** The action of a key in the harbour, or null if it is none of these. */
export function harbourAction(state: GameState, player: Contestant, key: string): Action | null {
  const view = harbourView(state);
  if (!view) return null;
  if (key === WATCH_KEY && view.canWatch) return { type: 'watch-soldiers' };
  const target = key === ATTACK_KEY ? targetOf(view, player) : null;
  return target && { type: 'attack-soldier', soldier: target.id };
}

/** For the help: the keys that do something just now. */
export function harbourHelp(state: GameState, player: Contestant): (readonly [keys: string, use: string, time: string])[] {
  const view = harbourView(state);
  if (!view) return [];
  const target = targetOf(view, player);
  return [
    ...(view.canWatch ? ([[WATCH_KEY, 'Watch the soldiers', watchTime(player)]] as const) : []),
    ...(target ? ([[ATTACK_KEY, 'Attack a soldier', `${actionCost(player, { type: 'attack-soldier', soldier: target.id })} s`]] as const) : []),
    ...(boatView(state) ? ([[BOAT_KEY, 'The boat', '']] as const) : []),
  ];
}
