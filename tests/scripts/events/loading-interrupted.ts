import { createAmmunition } from '../../../src/sim/ammunition.ts';
import { createItem } from '../../../src/sim/items.ts';
import { hunterArrives } from './hunter-arriving.ts';

/** The player has an empty pistol and rounds for it, and someone who is after them arrives before it is loaded. */
export default hunterArrives('Loading, and interrupted', 1 / 60, () => ({ items: [{ ...createItem('pistol'), shots: 0 }, createAmmunition(6)] }), { type: 'load-gun', gun: 'pistol' });

export const actions = 'load-gun:pistol';
