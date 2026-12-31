import {
  actionCost,
  ammunitionView,
  collarView,
  CONFIG,
  type Action,
  type Contestant,
  type GameState,
  type MedicineType,
} from '../sim/index.ts';
import { formatDuration, itemLabel } from './text.ts';

/** What the bag offers to do: using medicine, loading a gun and opening a collar. */

/** The kinds of medicine carried, in the order the bag lists them. */
export const medicinesIn = ({ items }: Contestant): MedicineType[] =>
  (Object.keys(CONFIG.medicine) as MedicineType[]).filter((medicine) => items.some(({ type }) => type === medicine));

export const KEY_LABEL = 'Narrow steel key: open a collar';

/** What is carried and only listed, as nothing is done with it from here. */
export const plainItems = ({ items }: Contestant) =>
  items.filter(({ type }) => type !== 'collar-tool' && !Object.hasOwn(CONFIG.medicine, type));

export interface BagEntry {
  /** Null opens the screen for the collars, which has its own action. */
  action: Extract<Action, { type: 'use-medicine' | 'load-gun' }> | null;
  label: string;
  /** Medicine is only any good to someone who is hurt. */
  isUsable: boolean;
}

/** What can be done with what is in the bag. Medicine comes first for someone who is hurt, and loading for anyone else. */
export function bagEntries(state: GameState): BagEntry[] {
  const player = state.contestants[state.playerId] as Contestant;
  const { health, maxHealth, items } = player;
  const isHurt = health < maxHealth;
  const takes = (action: Action) => formatDuration(actionCost(player, action));
  const medicines = medicinesIn(player).map((medicine): BagEntry => {
    const action = { type: 'use-medicine', medicine } as const;
    const count = items.filter(({ type }) => type === medicine).length;
    const name = `${itemLabel(medicine)}${count > 1 ? ` x${count}` : ''}`;
    return { action, label: `${name}: heals ${CONFIG.medicine[medicine].healing}, ${takes(action)}`, isUsable: isHurt };
  });
  const guns = ammunitionView(state).loadable.map(({ gun, shots, capacity }): BagEntry => {
    const action = { type: 'load-gun', gun } as const;
    return { action, label: `Load ${itemLabel(gun).toLowerCase()} (${shots} of ${capacity}): ${takes(action)}`, isUsable: true };
  });
  const { hasTool, collars } = collarView(state);
  const key: BagEntry[] = hasTool ? [{ action: null, label: KEY_LABEL, isUsable: collars.some(({ canTry }) => canTry) }] : [];
  return isHurt ? [...medicines, ...guns, ...key] : [...guns, ...key, ...medicines];
}
