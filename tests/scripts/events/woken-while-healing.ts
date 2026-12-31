import { hunterArrives } from './hunter-arriving.ts';

/** The player is hurt and sleeps, until someone who is after them arrives. */
export default hunterArrives('Woken from a healing sleep', 3, ({ maxHealth }) => ({ health: Math.round(maxHealth / 2) }), { type: 'sleep', hours: 8 });

export const actions = 'sleep:8';
