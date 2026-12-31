import { boatView, companionsView, type Action, type BoatCompanion, type BoatView, type GameState } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf, isConfirmKey, letterOf } from './controls.ts';
import { UI } from './style.ts';
import { shortNameOf } from './text.ts';

/** The boat at the quay: what it has, who comes, and whether to leave. */

export const BOAT_KEY = 'U';

export interface BoatMenu {
  type: 'boat';
  /** The companions who are to come. */
  chosen: readonly number[];
  /** Index into the rows that can be chosen: of the list, or of the question. */
  choice: number;
  /** Asking whether to leave with a live collar. */
  isAsking: boolean;
}

export type BoatStep =
  | { type: 'show'; menu: BoatMenu }
  | { type: 'close' }
  | { type: 'leave'; action: Extract<Action, { type: 'leave-by-boat' }> }
  | null;

type Row = { type: 'mate'; id: number } | { type: 'leave' } | { type: 'back' };

export const BOAT_HINTS = 'Up, down: choose   Enter: pick   Esc: back';
export const LIVE_COLLAR_WARNING = ['Your collar is still live.', 'If you leave, it will go off.', 'Leave?'] as const;
const ANSWERS = ['No', 'Yes'] as const;

const WHY_NOT: Readonly<Record<Extract<BoatCompanion, { canCome: false }>['whyNot'], string>> = {
  far: 'too far away',
  asleep: 'asleep',
  'live-collar': "won't come: live collar",
};

const canLeave = ({ hasFuel, hasBattery }: BoatView): boolean => hasFuel && hasBattery;

/** What can be chosen in the list, from the top. */
function rowsOf(view: BoatView): Row[] {
  const mates = view.companions.flatMap(({ id, canCome }): Row[] => (canCome ? [{ type: 'mate', id }] : []));
  return [...mates, ...(canLeave(view) ? [{ type: 'leave' } as const] : []), { type: 'back' }];
}

/** Everyone who can come is ticked at first, as far as there are seats. */
export function startBoat(view: BoatView): BoatMenu {
  const chosen = view.companions.filter(({ canCome }) => canCome).slice(0, view.seats - 1).map(({ id }) => id);
  return { type: 'boat', chosen, choice: 0, isAsking: false };
}

const show = (menu: BoatMenu): BoatStep => ({ type: 'show', menu });

const leave = ({ chosen }: BoatMenu): BoatStep => ({ type: 'leave', action: { type: 'leave-by-boat', with: chosen } });

/** Take a row, by Enter or by a click. */
export function boatPick(view: BoatView, menu: BoatMenu, choice: number): BoatStep {
  if (menu.isAsking) {
    if (ANSWERS[choice] === 'Yes') return leave(menu);
    return show({ ...menu, isAsking: false, choice: rowsOf(view).findIndex(({ type }) => type === 'leave') });
  }
  const row = rowsOf(view)[choice];
  if (!row) return null;
  if (row.type === 'back') return { type: 'close' };
  if (row.type === 'leave') return view.isFatal ? show({ ...menu, isAsking: true, choice: 0 }) : leave(menu);
  if (menu.chosen.includes(row.id)) return show({ ...menu, choice, chosen: menu.chosen.filter((id) => id !== row.id) });
  const isFull = menu.chosen.length + 1 >= view.seats;
  return show({ ...menu, choice, chosen: isFull ? menu.chosen : [...menu.chosen, row.id] });
}

/** `waitFor` is how long the screen still ignores Enter. */
export function boatKey(view: BoatView, menu: BoatMenu, event: KeyPress, waitFor = 0): BoatStep {
  const { code, repeat } = event;
  if (letterOf(event) === BOAT_KEY) return repeat ? null : { type: 'close' };
  if (code === 'Escape') return menu.isAsking ? boatPick(view, menu, 0) : { type: 'close' };
  const direction = directionOf(code);
  if (direction) {
    const count = menu.isAsking ? ANSWERS.length : rowsOf(view).length;
    const by = direction === 'north' || direction === 'west' ? count - 1 : 1;
    return show({ ...menu, choice: (menu.choice + by) % count });
  }
  return isConfirmKey(code) && !repeat && waitFor <= 0 ? boatPick(view, menu, menu.choice) : null;
}

/** A `DialogLine`, named here so that the words can be tested without a screen. */
export interface BoatLine {
  text: string;
  colour: string;
  option?: { index: number; isChosen: boolean };
}

/** The lines of the dialog. Kept apart from the drawing, so that they can be tested without a screen. */
export function boatLines(state: GameState, menu: BoatMenu): BoatLine[] {
  const view = boatView(state);
  if (!view) return [];
  const option = (index: number, text: string): BoatLine => ({
    text,
    colour: index === menu.choice ? UI.white : UI.grey,
    option: { index, isChosen: index === menu.choice },
  });
  if (menu.isAsking) {
    const [first, ...rest] = LIVE_COLLAR_WARNING;
    return [{ text: first, colour: UI.red }, ...rest.map((text) => ({ text, colour: UI.white })), ...ANSWERS.map((text, i) => option(i, text))];
  }
  const rows = rowsOf(view);
  const at = (type: Row['type'], id?: number) => rows.findIndex((row) => row.type === type && (row.type !== 'mate' || row.id === id));
  const part = (name: string, has: boolean): BoatLine =>
    has ? { text: `${name}: in your bag`, colour: UI.white } : { text: `${name}: missing`, colour: UI.red };
  const mates = view.companions.map((mate): BoatLine => {
    const one = companionsView(state).find(({ id }) => id === mate.id);
    const name = one ? shortNameOf(one) : 'Someone';
    if (!mate.canCome) return { text: `${name}: ${WHY_NOT[mate.whyNot]}`, colour: UI.grey };
    return option(at('mate', mate.id), `[${menu.chosen.includes(mate.id) ? 'x' : ' '}] ${name}`);
  });
  const seats: BoatLine[] = mates.length > 0 ? [{ text: `Seats: ${menu.chosen.length + 1} of ${view.seats}`, colour: UI.amber }] : [];
  return [
    { text: 'The boat', colour: UI.amber },
    part('Fuel', view.hasFuel),
    part('Battery', view.hasBattery),
    ...mates,
    ...seats,
    canLeave(view) ? option(at('leave'), 'Leave') : { text: 'Leave', colour: UI.empty },
    option(at('back'), 'Back'),
    { text: BOAT_HINTS, colour: UI.grey },
  ];
}
