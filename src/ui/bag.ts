import {
  actionCost,
  ammunitionView,
  CONFIG,
  type Action,
  type Contestant,
  type GameState,
  type MedicineType,
} from '../sim/index.ts';
import { formatDuration, itemLabel } from './text.ts';

/** What the bag offers to do: using medicine and loading a gun. */

/** The kinds of medicine carried, in the order the bag lists them. */
export const medicinesIn = ({ items }: Contestant): MedicineType[] =>
  (Object.keys(CONFIG.medicine) as MedicineType[]).filter((medicine) => items.some(({ type }) => type === medicine));

export interface BagEntry {
  action: Extract<Action, { type: 'use-medicine' | 'load-gun' }>;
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
  return isHurt ? [...medicines, ...guns] : [...guns, ...medicines];
}
