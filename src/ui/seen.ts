import { spotKey, walkView, type GameState } from '../sim/index.ts';
import { buildingFor } from './crawl/art.ts';

/** Which tiles of a large place the player has laid eyes on, for the plan of it. */

/** How far one sees well enough to draw it on the plan. */
const REACH = 7;

export function lookAround(seen: ReadonlySet<string>, state: GameState): ReadonlySet<string> {
  const view = walkView(state);
  if (!view) return seen;
  const here = buildingFor(view.floorPlan).visibleFrom(view.stance, REACH).map(spotKey);
  return here.every((spot) => seen.has(spot)) ? seen : new Set([...seen, ...here]);
}
